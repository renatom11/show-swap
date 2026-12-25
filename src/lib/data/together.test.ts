import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Intent, Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";
import {
  MAX_TOGETHER, MAX_WAITING_TABLE, addCardsToCase, answerTogether, askAtTable, cancelReservation, confirmReservation, createShow, createWant, declineReservation, getCase, getCaseEntry, getMyOpenReservation, getOverlap,
  getRegistration, listForVendor, listNotifications, pendingCountForVendor, registerForShow, requestReservation, requestTogether, roomToAsk, saveImport, setStatus, todayIso,
} from "./index";

let ines: User, sam: User, vault: User, show: Show;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
function inCase(name: string, intent: Intent = "for_sale", who = vault): number {
  const id = saveImport(who.id, "collectr", [imported({ name, intent, dedupe_key: `${name}-${Math.random()}` })]).cardIds[0], reg = getRegistration(who.id, show.id)!.id;
  addCardsToCase(who.id, show.id, [id], "on_floor");
  return getCase(reg).find((e) => e.id === id)!.show_card_id;
}
const status = (id: number) => (getDb().prepare("SELECT status FROM reservations WHERE id = ?").get(id) as { status: string }).status;
const told = (who: User) => listNotifications(who.id).filter((n) => n.kind === "hold").map((n) => n.text);
const NAMES = ["Gengar", "Gardevoir", "Umbreon", "Lugia", "Mew"];

beforeEach(() => {
  freshDb();
  [ines, sam, vault] = ["Ines", "Sam", "Vintage Vault"].map(makeUser);
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(vault.id, show.id, "A12");
});

describe("several cards in one request", () => {
  it("is one request at the vendor and one answer that names yes and no, and then each card is a hold of its own", () => {
    const cards = NAMES.map((n) => inCase(n)), asked = requestTogether(ines.id, cards);
    expect(asked).toHaveLength(5);
    expect(new Set(asked.map((r) => r.asked_with))).toEqual(new Set([asked[0].id]));
    expect(pendingCountForVendor(vault.id)).toBe(1);
    expect(told(vault)).toEqual([]);
    expect(answerTogether(vault.id, asked.map((r) => r.id), asked.slice(0, 3).map((r) => r.id))).toEqual({ held: 3, not: 2 });
    expect(asked.map((r) => status(r.id))).toEqual(["confirmed", "confirmed", "confirmed", "declined", "declined"]);
    expect(cards.map((c) => getCaseEntry(c)!.status)).toEqual(["reserved", "reserved", "reserved", "available", "available"]);
    expect(told(ines)).toEqual([expect.stringMatching(/^Vintage Vault is holding Gengar, Gardevoir and Umbreon for you: .*A12.*\. They can’t hold Lugia and Mew\.$/)]);
    // Sold to somebody else: that card tells its own story, and the first alert no longer promises it.
    setStatus(vault.id, cards[0], "sold", undefined, false, undefined, false, true);
    expect(told(ines)).toEqual(expect.arrayContaining([expect.stringMatching(/was holding Gengar .* has been sold/), expect.stringMatching(/is holding Gardevoir and Umbreon for you/)]));
    expect(told(ines)).toHaveLength(2);
    setStatus(vault.id, cards[0], "available");
    expect(status(asked[0].id)).toBe("confirmed");
    expect(status(asked[1].id)).toBe("confirmed");
    // Taking one back is no news, and leaves the others.
    cancelReservation(ines.id, asked[1].id);
    expect(told(ines).join(" ")).not.toContain("Gardevoir");
    expect(status(asked[2].id)).toBe("confirmed");
  });
  it("says one no to all of them, and one yes to all", () => {
    const no = requestTogether(ines.id, [inCase("Gengar"), inCase("Mew")]), yes = requestTogether(sam.id, [inCase("Lugia"), inCase("Umbreon")]), ids = (rows: { id: number }[]) => rows.map((r) => r.id);
    answerTogether(vault.id, ids(no), []);
    answerTogether(vault.id, ids(yes), ids(yes));
    expect(told(ines)).toEqual([expect.stringMatching(/^Vintage Vault can’t hold Gengar and Mew for you/)]);
    expect(told(sam)).toEqual([expect.stringMatching(/is holding Lugia and Umbreon for you: [^.]*A12[^.]*\.$/)]);
  });
  it("counts once towards the most that may wait, and has at most ten cards", () => {
    const all = Array.from({ length: MAX_TOGETHER + 1 }, (_, i) => inCase(`Card ${i}`));
    expect(() => requestTogether(ines.id, all)).toThrow("at most 10 cards");
    requestTogether(ines.id, all.slice(0, MAX_TOGETHER));
    for (let i = 1; i < MAX_WAITING_TABLE; i++) requestReservation(ines.id, inCase(`More ${i}`));
    expect(() => requestReservation(ines.id, inCase("One too many"))).toThrow("5 requests from you");
    const two = [inCase("X"), inCase("Y")];
    expect(() => requestTogether(ines.id, two)).toThrow("5 requests from you");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE show_card_id IN (?, ?)").get(...two)).toEqual({ n: 0 });
  });
  it("counts each card towards the most at one show, as Holds does, and sends nothing of a request that is too long", () => {
    const at = (who: User) => { const v = getRegistration(who.id, show.id)!; return { show_id: show.id, reg: v.id, vendor: who.name, booth: v.booth }; };
    registerForShow(sam.id, show.id, "B07");
    requestTogether(ines.id, Array.from({ length: 10 }, (_, i) => inCase(`Card ${i}`)));
    requestTogether(ines.id, Array.from({ length: 4 }, (_, i) => inCase(`Sam ${i}`, "for_sale", sam)));
    expect(roomToAsk(ines.id, at(sam))).toMatchObject({ left: 1, why: "You have asked for 14 cards at this show that nobody has answered yet, and 15 is the most. You can ask for 1 more" });
    const two = [inCase("X", "for_sale", sam), inCase("Y", "for_sale", sam)], waiting = () => (getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE requester_id = ? AND status = 'pending'").get(ines.id) as { n: number }).n;
    expect(() => requestTogether(ines.id, two)).toThrow(/^Not sent\. You have asked for 14 cards .* You can ask for 1 more\. Untick 1$/);
    expect(waiting()).toBe(14);
    expect(requestTogether(ines.id, two.slice(0, 1))).toHaveLength(1);
    expect(() => requestReservation(ines.id, two[1])).toThrow("You have asked for 15 cards at this show that nobody has answered yet, and that is the most. Go to booth B07 and ask there");
    expect([waiting(), roomToAsk(ines.id, at(vault)).left]).toEqual([15, 0]);
  });
  it("leaves out what went meanwhile, never asks twice for a card, and is for one table", () => {
    const [a, b, c] = ["A", "B", "C"].map((n) => inCase(n)), first = requestReservation(ines.id, a, "Please");
    setStatus(vault.id, b, "sold");
    const out = requestTogether(ines.id, [a, b, c]);
    expect(out.map((r) => [r.show_card_id, r.asked_with])).toEqual([[c, 0]]);
    expect(getMyOpenReservation(ines.id, a)).toMatchObject({ id: first.id, note: "Please", asked_with: 0 });
    registerForShow(sam.id, show.id, "B07");
    const [d, there] = [inCase("D"), inCase("E", "for_sale", sam)];
    expect(() => requestTogether(ines.id, [d, there])).toThrow("one table");
    expect(getMyOpenReservation(ines.id, d)).toBeNull();
  });
  it("is answered by its vendor alone, and leaves what was taken back meanwhile", () => {
    const asked = requestTogether(ines.id, [inCase("Gengar"), inCase("Mew")]), ids = asked.map((r) => r.id);
    for (const other of [ines, sam]) expect(() => answerTogether(other.id, ids, ids)).toThrow("not there any more");
    cancelReservation(ines.id, ids[0]);
    expect(answerTogether(vault.id, ids, ids)).toEqual({ held: 1, not: 0 });
    expect(status(ids[0])).toBe("cancelled");
    expect(() => answerTogether(vault.id, ids, ids)).toThrow("not there any more");
  });
  it("leaves a hold for one card as it was", () => {
    const [a, b] = [requestReservation(ines.id, inCase("Gengar")), requestReservation(ines.id, inCase("Mew"))];
    expect([a.asked_with, b.asked_with, pendingCountForVendor(vault.id)]).toEqual([0, 0, 2]);
    confirmReservation(vault.id, a.id);
    declineReservation(vault.id, b.id);
    expect(told(ines)).toHaveLength(2);
    expect(listForVendor(vault.id, { status: "pending" })).toEqual([]);
  });
});

describe("asking from the page “Show them”", () => {
  const reg = () => getRegistration(vault.id, show.id)!.id;
  it("has every wanted card of the table, up to ten, and asks for none that is not on their list", () => {
    const wanted = Array.from({ length: 9 }, (_, i) => inCase(`Gengar ${i}`)), other = inCase("Pidgey"), pc = inCase("Gengar mine", "pc");
    createWant(ines.id, { query: "gengar" });
    const here = getOverlap(ines.id, reg())!.here;
    expect(here).toHaveLength(10);
    expect(here.filter((c) => !c.hold).map((c) => c.show_card_id)).toEqual([pc]);
    expect(askAtTable(ines.id, reg(), [...wanted.slice(0, 3), other, pc])).toBe(3);
    expect([other, pc].map((c) => getMyOpenReservation(ines.id, c))).toEqual([null, null]);
    expect(getOverlap(ines.id, reg())!.here.filter((c) => c.reason === "asked").every((c) => !c.hold)).toBe(true);
    expect(() => askAtTable(ines.id, reg(), [other])).toThrow("Tick a card");
  });
  it("lists all of them to pick from, the cheap ones too, and any ten can be asked for", () => {
    const all = Array.from({ length: 19 }, (_, i) => inCase(`Gengar ${i}`));
    createWant(ines.id, { query: "gengar" });
    expect(getOverlap(ines.id, reg())).toMatchObject({ more: 9, free: true });
    const pick = getOverlap(ines.id, reg(), undefined, true)!;
    expect([pick.here.length, pick.more]).toEqual([19, 0]);
    // The ones that stood last: ten, and never eleven.
    const last = pick.here.slice(-11).map((c) => c.show_card_id!);
    expect(() => askAtTable(ines.id, reg(), last)).toThrow("at most 10 cards");
    expect(askAtTable(ines.id, reg(), last.slice(1))).toBe(10);
    // What was asked for stands first now. The others can still be asked for.
    expect(getOverlap(ines.id, reg())!.here.every((c) => !c.hold)).toBe(true);
    expect(getOverlap(ines.id, reg())!.free).toBe(true);
    expect(all).toHaveLength(19);
  });
  it("can be done before the doors open, when no list can be shown yet", () => {
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ?").run(day(3), day(4));
    const ids = [inCase("Gengar"), inCase("Gengar ex")];
    createWant(ines.id, { query: "gengar" });
    expect(getOverlap(ines.id, reg())!.closed).not.toBeNull();
    expect(askAtTable(ines.id, reg(), ids)).toBe(2);
  });
});

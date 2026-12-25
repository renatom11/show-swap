import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import * as D from "@/lib/data";
import { reservationState } from "@/app/reservations/_lib/state";
import { freshDb, makeUser } from "./testkit";

// Jay asked Vault to hold a card for a show weeks away. What Jay hears, and what nobody hears.
let vault: User, corner: User, jay: User, mia: User, show: Show;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = () => `${MONTHS[Number(show.starts_on.slice(5, 7)) - 1]} ${Number(show.starts_on.slice(8))}`;
const put = (who: User, name = "Charizard", more: object = {}) => {
  const c = D.createCard(who.id, { name, set_name: "Base", card_number: "4/102", category: "Pokemon", intent: "for_sale", ...more } as never);
  D.addCardsToCase(who.id, show.id, [c.id]);
  return D.getCase(D.getRegistration(who.id, show.id)!.id).find((e) => e.id === c.id)!.show_card_id;
};
const texts = (u: User) => D.listNotifications(u.id).filter((n) => n.kind !== "want").map((n) => n.text);
const lines = (u: User) => D.newsOf(u.id).holds.map((h) => h.text);
const ask = (u: User, card: number) => D.requestReservation(u.id, card).id;
const held = (u: User, card: number) => { const r = ask(u, card); D.confirmReservation(vault.id, r); return r; };
const status = (r: number) => D.getReservation(r)?.status;

beforeEach(() => {
  freshDb();
  vault = makeUser("Vault"); corner = makeUser("Corner"); jay = makeUser("Jay"); mia = makeUser("Mia");
  show = D.createShow(vault.id, { name: "Great Lakes", starts_on: day(24), ends_on: day(25), timezone: "UTC" });
  D.registerForShow(vault.id, show.id, "A04"); D.registerForShow(corner.id, show.id, "B1");
});

describe("“That wasn’t me”", () => {
  it("counts for nobody, the vendor reads it, and it can be put right", () => {
    const card = put(vault), r = held(jay, card);
    D.completeReservation(vault.id, r, "sold");
    expect(D.dealCards(jay.id)).toHaveLength(1);
    expect(() => D.notMyHold(vault.id, r)).toThrow(/Only the person/);
    D.notMyHold(jay.id, r); D.notMyHold(jay.id, r);
    const now = D.getReservation(r)!;
    expect(now).toMatchObject({ status: "cancelled", outcome: "", not_me: "sold", show_card_status: "sold" });
    expect(reservationState(now, "vendor").detail).toBe("Jay says it wasn’t them.");
    expect(reservationState(now, "requester").detail).toBe("You said that it wasn’t you who came. This counts for nobody.");
    expect(D.dealCards(jay.id)).toEqual([]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE status = 'completed'").get()).toEqual({ n: 0 });
    // The card stays sold: only who took it is not known.
    expect(D.handoverDesk(vault.id, card)).toMatchObject({ known: null });
    D.notMyHold(jay.id, r, true);
    expect(D.getReservation(r)).toMatchObject({ status: "completed", outcome: "sold", not_me: "" });
    expect(D.dealCards(jay.id)).toHaveLength(1);
  });
  it("is for a visit the vendor has closed, and not for a card they have taken into their cards", () => {
    const card = put(vault), r = held(jay, card);
    expect(() => D.notMyHold(jay.id, r)).toThrow(/Nobody has said/);
    D.completeReservation(vault.id, r, "sold");
    D.claimDeal(jay.id, `r:${r}`);
    expect(() => D.notMyHold(jay.id, r)).toThrow(/added this card/);
  });
});

describe("whoever asked for a hold", () => {
  it("hears a yes with the day and the booth, on the start page, on the page of the show and in Alerts", () => {
    held(jay, put(vault));
    const said = `Vault is holding Charizard for you: Great Lakes, ${when()}, booth A04.`;
    expect(texts(jay)).toEqual([said]);
    expect(D.newsOf(jay.id)).toMatchObject({ alerts: 1, waits: true, holds: [{ text: said }] });
    expect(texts(mia)).toEqual([]);
  });
  it("hears a no, and an end to a hold", () => {
    const card = put(vault);
    D.declineReservation(vault.id, ask(jay, card));
    expect(lines(jay)).toEqual([`Vault can’t hold Charizard for you: Great Lakes, ${when()}, booth A04.`]);
    D.declineReservation(vault.id, held(jay, card));
    expect(lines(jay)[0]).toBe("Vault was holding Charizard for you at Great Lakes. They have let it go, so your hold has ended.");
  });
  it("one alert for one hold, which says how it is now, and is new again when that changes", () => {
    const card = put(vault), r = held(jay, card);
    D.markNotificationsRead(jay.id);
    expect(lines(jay)).toEqual([]);
    D.declineReservation(vault.id, r);
    expect(texts(jay)).toHaveLength(1);
    expect(lines(jay)).toHaveLength(1);
  });
  it("hears that it went to somebody else, never to whom, and what else there is", () => {
    const card = put(vault), r = held(jay, card), asked = ask(mia, card);
    put(corner); put(corner, "Charizard", { condition: "LP" }); put(corner, "Blastoise", { card_number: "2/102" });
    D.setStatus(vault.id, card, "sold", undefined, false, undefined, false, true);
    expect([status(r), status(asked)]).toEqual(["declined", "declined"]);
    expect(lines(jay)).toEqual(["Vault was holding Charizard for you at Great Lakes. It has been sold, so your hold has ended. 2 other copies here."]);
    expect(lines(mia)).toEqual(["You asked Vault to hold Charizard at Great Lakes. It has been sold, so nobody is holding it for you. 2 other copies here."]);
  });
  it("hears nothing when they are the one who took it, and the others do", () => {
    const card = put(vault), r = held(jay, card);
    ask(mia, card);
    D.completeReservation(vault.id, r, "sold");
    expect(texts(jay)).toEqual([]);
    expect(lines(mia)[0]).toBe("You asked Vault to hold Charizard at Great Lakes. It has been sold, so nobody is holding it for you.");
    // Not who has it now.
    expect(texts(mia).join()).not.toContain("Jay");
  });
  it("hears nothing about what they ended themselves", () => {
    D.cancelReservation(jay.id, held(jay, put(vault)));
    expect(texts(jay)).toEqual([]);
  });
  it.each(["out", "left"])("hears that the card or the table is gone (%s), also when nobody had answered", (how) => {
    const card = put(vault);
    held(jay, card); ask(mia, card);
    if (how === "out") D.removeFromCase(vault.id, card); else D.leaveShow(vault.id, show.id);
    expect(lines(jay)).toEqual([expect.stringMatching(/^Vault was holding Charizard for you at Great Lakes\. .* so your hold has ended\.$/)]);
    expect(lines(mia)).toEqual([expect.stringMatching(/^You asked Vault to hold Charizard at Great Lakes\. .* so nobody is holding it for you\.$/)]);
  });
  it("hears that it stays at home, and that it comes after all", () => {
    const card = put(vault), r = held(jay, card), asked = ask(mia, card);
    D.setLocation(vault.id, card, "off_site");
    expect(lines(jay)[0]).toMatch(/^Vault is leaving Charizard at home, not bringing it to Great Lakes\. You had it on hold/);
    expect(lines(mia)).toEqual([expect.stringMatching(/You asked them to hold it/)]);
    D.bulkUpdateCase(vault.id, [card], { location: "on_floor" });
    expect(lines(jay)[0]).toBe("Vault is bringing Charizard to Great Lakes after all. It is still held for you.");
    expect([status(r), status(asked)]).toEqual(["confirmed", "pending"]);
  });
  it("is not told about a show that is over, or by somebody they are apart from", () => {
    const r = held(jay, put(vault)), other = held(mia, put(vault, "Mew"));
    D.markNotificationsRead(jay.id);
    D.blockPerson(vault.id, mia.id);
    expect([status(other), texts(mia)]).toEqual(["declined", []]);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-3), day(-2), show.id);
    D.declineReservation(vault.id, r);
    expect(lines(jay)).toEqual([]);
  });
});

describe("Who took it?", () => {
  const cardId = (entry: number) => D.getCaseEntry(entry)!.id;
  const tick = (entry: number, held?: true | "other", clock = 1) => ({ cardId: cardId(entry), do: "sold" as const, device: "a", clock, ageMs: 0, held });
  it("the pack list, the camera: to whoever had it, or to somebody else, once however often it is sent", () => {
    const a = put(vault), b = put(vault, "Mew"), mine = held(jay, a), gone = held(jay, b);
    const both = [tick(a, true), tick(b, "other", 2)];
    for (let i = 0; i < 2; i++) expect(D.applyPackTicks(vault.id, show.id, both).map((r) => r.outcome)).toEqual(["saved", "saved"]);
    // The same said on a second phone changes nothing.
    expect(D.applyPackTicks(vault.id, show.id, [{ ...tick(a, true, 9), device: "b" }])[0].outcome).toBe("saved");
    expect(D.getReservation(mine)).toMatchObject({ status: "completed", outcome: "sold" });
    expect(status(gone)).toBe("declined");
    expect(lines(jay)).toEqual(["Vault was holding Mew for you at Great Lakes. It has been sold, so your hold has ended."]);
  });
  it.each(["holder", "other"] as const)("several at once: %s", (to) => {
    const a = put(vault), b = put(vault, "Mew"), c = put(vault, "Abra"), first = held(jay, a), second = held(mia, b);
    D.bulkUpdateCase(vault.id, [a, b, c], { status: "sold", to });
    expect([a, b, c].map((x) => D.getCaseEntry(x)!.status)).toEqual(["sold", "sold", "sold"]);
    expect([status(first), status(second)]).toEqual(to === "holder" ? ["completed", "completed"] : ["declined", "declined"]);
    expect([lines(jay).length, lines(mia).length]).toEqual(to === "holder" ? [0, 0] : [1, 1]);
  });
  it("the page of the card knows how the last hold ended, and not one they took back or got", () => {
    const card = put(vault), r = ask(jay, card);
    expect(D.myEndedHold(jay.id, card)).toBeNull();
    D.declineReservation(vault.id, r);
    expect(D.myEndedHold(jay.id, card)).toMatchObject({ id: r, was: "" });
    expect(D.myEndedHold(mia.id, card)).toBeNull();
    D.cancelReservation(jay.id, ask(jay, card));
    expect(D.myEndedHold(jay.id, card)).toBeNull();
    D.completeReservation(vault.id, held(jay, card), "sold");
    expect(D.myEndedHold(jay.id, card)).toBeNull();
  });
});

describe("Undo of a sale", () => {
  it("brings back the hold and the question, and corrects the news", () => {
    const card = put(vault), r = held(jay, card), asked = ask(mia, card);
    D.setStatus(vault.id, card, "sold", undefined, false, undefined, false, true);
    D.setStatus(vault.id, card, "available");
    expect([status(r), status(asked), D.getCaseEntry(card)!.status]).toEqual(["confirmed", "pending", "reserved"]);
    expect(texts(jay)).toEqual([`Vault is holding Charizard for you after all: Great Lakes, ${when()}, booth A04.`]);
    expect(texts(mia)[0]).toMatch(/^Charizard is not gone after all\. Vault has your question about it again/);
    // The next tap is not an Undo: it lets the hold go.
    D.setStatus(vault.id, card, "available");
    expect([status(r), status(asked)]).toEqual(["declined", "pending"]);
  });
  it("also when they were marked as the one who took it", () => {
    const card = put(vault), r = held(jay, card);
    D.completeReservation(vault.id, r, "sold");
    D.setStatus(vault.id, card, "available");
    expect(D.getReservation(r)).toMatchObject({ status: "confirmed", outcome: "", show_card_status: "reserved" });
    expect(D.dealCards(jay.id)).toEqual([]);
  });
  it("of several copies: the one whose copy ran out has it again", () => {
    const card = put(vault, "Charizard", { quantity: 2 }), first = held(jay, card), second = held(mia, card);
    const gone = D.setStatus(vault.id, card, "sold", undefined, false, 2, false, true).id;
    expect([status(first), status(second)]).toEqual(["confirmed", "declined"]);
    expect(lines(mia)[0]).toMatch(/It has been sold, so your hold has ended/);
    D.setStatus(vault.id, gone, "available");
    expect([status(first), status(second)]).toEqual(["confirmed", "confirmed"]);
  });
  it("not over a new request, and not a hold the vendor had let go before", () => {
    const card = put(vault), old = held(mia, card);
    D.declineReservation(vault.id, old);
    const r = held(jay, card);
    D.setStatus(vault.id, card, "sold", undefined, false, undefined, false, true);
    D.setStatus(vault.id, card, "available");
    expect([status(old), status(r)]).toEqual(["declined", "confirmed"]);
  });
});

describe("the news a phone asks for", () => {
  it("costs nothing while nothing has changed, and comes once when something has", () => {
    const card = put(vault), r = ask(jay, card), v = D.newsOf(jay.id).v;
    const db = getDb(), real = db.prepare; let n = 0;
    db.prepare = ((sql: string) => { n++; return real.call(db, sql); }) as typeof db.prepare;
    try { expect(D.newsSince(jay.id, v)).toBeNull(); expect(n).toBe(0); } finally { db.prepare = real; }
    D.confirmReservation(vault.id, r);
    expect(D.newsSince(mia.id, D.newsOf(mia.id).v)).toBeNull();
    const news = D.newsSince(jay.id, v)!;
    expect(news.holds).toHaveLength(1);
    expect(D.newsSince(jay.id, news.v)).toBeNull();
  });
  it("tells who wrote, and that it was read", () => {
    const { id } = D.getOrCreateThread(jay.id, vault.id, { showId: show.id });
    D.sendMessage(jay.id, id, "Hi");
    D.sendMessage(vault.id, id, "Hello");
    expect(D.newsOf(jay.id)).toMatchObject({ unread: 1, waits: true, wrote: { who: "Vault", thread: id } });
    const v = D.newsOf(jay.id).v;
    D.getThread(jay.id, id);
    expect(D.newsSince(jay.id, v)).toMatchObject({ unread: 0, wrote: null });
  });
  it("an answer waits in Alerts until it is opened or put away, and not for a show that is over", () => {
    const r = ask(jay, put(vault)); D.confirmReservation(vault.id, r);
    const [n] = D.listNotifications(jay.id).filter((x) => x.kind === "hold");
    expect([D.holdWaits(n), D.holdWaits({ ...n, dedupe_key: "want:1" }), D.holdWaits({ ...n, dedupe_key: null }), D.holdWaits(n, Date.now() + 90 * 86_400_000)]).toEqual([true, false, false, false]);
    expect(D.newsOf(jay.id).holds.map((h) => h.id)).toEqual([n.id]);
  });
  it("nobody asks who waits for nobody", () => {
    expect(D.newsOf(mia.id)).toMatchObject({ waits: false, holds: [], alerts: 0, unread: 0 });
  });
});

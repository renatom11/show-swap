import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { CLEAN, blank, isLooked, type Look } from "@/lib/best/look";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, bestRound, bulkUpdateCase, copiesFound, copiesOf, copyCount, createShow, getCase, getCaseEntry, getRegistration, getWalk, lastLook, leaveShow, listNotifications, myLooks,
  registerForShow, requestReservation, saveImport, saveLooks, saveShowMap, setWalkHere, walkOverview,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit";
let fan: User, show: Show;
const UMBREON = { name: "Umbreon VMAX", set_name: "Evolving Skies", card_number: "215/203", year: 2021, variant: "Alternate Art", condition: "NM" };
type Over = Partial<Parameters<typeof imported>[0]>;
function vendor(name: string, booth: string, ...cards: Over[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  const { cardIds } = saveImport(user.id, "generic", cards.map((c, i) => imported({ ...UMBREON, ...c, dedupe_key: `${name}${i}` })));
  addCardsToCase(user.id, show.id, cardIds, "on_floor");
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  const reg = getRegistration(user.id, show.id)!;
  return { user, reg: reg.id, ids: getCase(reg.id).map((e) => e.show_card_id).sort((a, b) => a - b) };
}
const look = (over: Partial<Look> = {}): Look => ({ ...blank("k", "V", "A1"), at: Date.now(), front: CLEAN, back: CLEAN, ...over });
const entry = (id: number) => getCaseEntry(id)!;
const round = (id: number, who: number | null = fan.id) => bestRound(who, show, entry(id), { title: "", line: "" })!;
const rows = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n;

beforeEach(() => {
  freshDb();
  const org = makeUser("Org");
  fan = makeUser("Fan");
  const today = showToday(ZONE);
  show = createShow(org.id, { name: "Big Show", starts_on: today, ends_on: today, timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(org.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
});

describe("which copies", () => {
  it("are the same printing, raw with raw, and never one's own or one that is not for sale", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", { variant: "Alt Art" }), slab = vendor("C", "D1", { grader: "PSA", grade: "10" });
    const jp = vendor("D", "E1", { variant: "Alternate Art Japanese" }), pc = vendor("E", "E2", {});
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE owner_id = ?").run(pc.user.id);
    const r = round(a.ids[0]);
    expect(r.copies.map((c) => c.id)).toEqual([a.ids[0], b.ids[0]]);
    expect(r.otherKind).toEqual({ id: slab.ids[0], count: 1 });
    expect([...r.others, ...r.copies].filter((c) => c.id === jp.ids[0] && r.copies.some((x) => x.id === c.id))).toEqual([]);
    expect(copyCount(entry(a.ids[0]), fan.id)).toMatchObject({ copies: [{ quantity: 1 }, { quantity: 1 }], looked: 0, total: 2 });
    // One is their own: nothing to compare.
    expect(copyCount(entry(a.ids[0]), b.user.id)).toBeNull();
    expect(copyCount(entry(slab.ids[0]), fan.id)).toBeNull();
    expect(copiesFound([entry(a.ids[0]), entry(b.ids[0]), entry(slab.ids[0])], null)?.total).toBe(2);
  });
  it("lists every copy for the notes on the phone: slabs and sold ones too, not their own, none that is not for sale", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", { condition: "LP" }), slab = vendor("C", "D4", { condition: "", grader: "PSA", grade: "9" }), pc = vendor("D", "E4", {});
    vendor("E", "F1", { variant: "Japanese" });
    bulkUpdateCase(b.user.id, b.ids, { status: "sold" });
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE owner_id = ?").run(pc.user.id);
    const ids = (who: number | null) => copiesOf(entry(a.ids[0]), who).map((e) => e.show_card_id).sort((x, y) => x - y);
    expect(ids(null)).toEqual([a.ids[0], b.ids[0], slab.ids[0]]);
    expect(ids(b.user.id)).toEqual([a.ids[0], slab.ids[0]]);
    // The count is the same when it is handed the list.
    expect(copyCount(entry(a.ids[0]), fan.id, copiesOf(entry(a.ids[0]), fan.id))).toEqual(copyCount(entry(a.ids[0]), fan.id));
  });
  it("stops offering a round when the others have sold", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", {});
    bulkUpdateCase(b.user.id, b.ids, { status: "sold" });
    expect(copyCount(entry(a.ids[0]), fan.id)).toBeNull();
    // Unless one was looked at: then there is something to read.
    saveLooks(fan.id, show.id, { [b.ids[0]]: look() });
    expect(copyCount(entry(a.ids[0]), fan.id)).toMatchObject({ looked: 1, total: 2 });
  });
});

describe("remarks", () => {
  it("are one row for a person and a show, and nobody else's", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", {});
    const before = rows();
    saveLooks(fan.id, show.id, { [a.ids[0]]: look({ note: "He said 400" }) });
    expect(rows() - before).toBeLessThanOrEqual(2);
    const sent = { [b.ids[0]]: look() };
    saveLooks(fan.id, show.id, sent);
    // The same again, from a double tap or a phone that got no answer.
    const then = rows();
    saveLooks(fan.id, show.id, sent);
    expect(rows()).toBe(then);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM copy_looks").get()).toEqual({ n: 1 });
    expect(Object.keys(myLooks(fan.id, show.id))).toHaveLength(2);
    expect(lastLook(fan.id, show.id)).toMatchObject({ count: 2 });
    for (const other of [a.user, b.user]) {
      expect(myLooks(other.id, show.id)).toEqual({});
      expect(listNotifications(other.id)).toEqual([]);
      expect(JSON.stringify(bestRound(other.id, show, entry(a.ids[0]), { title: "", line: "" }))).not.toContain("400");
    }
    // Nothing about a remark is in what is made for the person's own page either, except through myLooks.
    expect(JSON.stringify(round(a.ids[0], null))).not.toContain("400");
  });
  it("are only taken for cards of this show, and the newest counts", () => {
    const a = vendor("A", "A1", {}), at = Date.now();
    saveLooks(fan.id, show.id, { 999: look(), [a.ids[0]]: look({ at, note: "new" }) });
    expect(Object.keys(myLooks(fan.id, show.id))).toEqual([String(a.ids[0])]);
    saveLooks(fan.id, show.id, { [a.ids[0]]: look({ at: at - 5000, note: "late" }) });
    expect(myLooks(fan.id, show.id)[a.ids[0]].note).toBe("new");
    saveLooks(fan.id, show.id, { [a.ids[0]]: look({ at: at + 1, front: null, back: null, off: 1 }) });
    expect(isLooked(myLooks(fan.id, show.id)[a.ids[0]])).toBe(false);
    for (const bad of [null, "x", [], { [a.ids[0]]: 5 }]) expect(() => saveLooks(fan.id, show.id, bad)).not.toThrow();
    expect(() => saveLooks(fan.id, 12345, {})).toThrow("Show not found");
  });
  it("say at once when a copy was sold or held in between, and outlive the card", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", {}), c = vendor("C", "D1", {});
    saveLooks(fan.id, show.id, { [a.ids[0]]: look(), [b.ids[0]]: look() });
    bulkUpdateCase(a.user.id, a.ids, { status: "sold" });
    requestReservation(fan.id, b.ids[0]);
    const r = round(c.ids[0]);
    expect(r.copies.find((x) => x.id === a.ids[0])?.status).toBe("sold");
    expect(r.copies.find((x) => x.id === b.ids[0])?.hold).toBe("asked");
    expect(round(c.ids[0], c.user.id)?.copies.find((x) => x.id === b.ids[0])?.hold).toBe("");
    leaveShow(a.user.id, show.id);
    saveLooks(fan.id, show.id, { [a.ids[0]]: look({ at: Date.now() + 10, note: "still mine" }) });
    expect(myLooks(fan.id, show.id)[a.ids[0]].note).toBe("still mine");
  });
});

describe("with the walk", () => {
  it("does not start one", () => {
    const a = vendor("A", "A1", {});
    saveLooks(fan.id, show.id, { [a.ids[0]]: look() });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM walks").get()).toEqual({ n: 0 });
  });
  it("sees to a card that was only to be looked at, and goes on from that booth", () => {
    const a = vendor("A", "A1", {}), b = vendor("B", "C5", {});
    addToWalk(fan.id, a.ids[0]);
    addToWalk(fan.id, b.ids[0]);
    setWalkHere(fan.id, show.id, "F9");
    saveLooks(fan.id, show.id, { [a.ids[0]]: look() });
    const walk = getWalk(fan.id, show.id);
    expect(walk.here).toBe("A1");
    expect(walk.stops.map((s) => s.booth)).toEqual(["C5"]);
    expect(round(a.ids[0]).here).toBe("A1");
  });
  it("leaves a hold on it: that is still to be picked up", () => {
    const a = vendor("A", "A1", {});
    setWalkHere(fan.id, show.id, "F9");
    requestReservation(fan.id, a.ids[0]);
    saveLooks(fan.id, show.id, { [a.ids[0]]: look() });
    expect(getWalk(fan.id, show.id).stops.map((s) => s.booth)).toEqual(["A1"]);
  });
  it("does not move somebody for a remark that arrives late", () => {
    const a = vendor("A", "A1", {});
    addToWalk(fan.id, a.ids[0]);
    setWalkHere(fan.id, show.id, "F9");
    saveLooks(fan.id, show.id, { [a.ids[0]]: look({ at: Date.now() - 40 * 60_000 }) });
    expect(getWalk(fan.id, show.id).here).toBe("F9");
    expect(walkOverview(fan.id, show.id).booths).toBe(0);
  });
});

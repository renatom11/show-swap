import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  MAX_WALK_STOPS, acceptTrade, addCardsToCase, addToWalk, bulkUpdateCase, cancelReservation, completeReservation, confirmReservation, createShow, createWant, declineReservation,
  dismissGone, finishStop, getCase, getRegistration, getWalk, leaveShow, proposeTrade, registerForShow, rememberWalk, removeFromCase, removeFromWalk,
  reopenStop, requestReservation, restartWalk, saveImport, saveShowMap, setWalkHere, setWantPaused, skipStop, walkOverview,
} from ".";
import { buyIt, unbuyIt, wantsMet } from "./bought";
import { getCaseEntries } from "./case";
import { freshDb, imported, makeUser } from "./testkit";
import { showToday } from "@/lib/format";

const ZONE = "America/Detroit";
let organizer: User, fan: User;
let show: Show;
/** Now, on the first day of a two-day show. */
const today = () => showToday(ZONE);
const plus = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function withMap(s: Show = show) {
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, s.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
}
type Item = string | [string, CardLocation] | [string, CardLocation, Partial<Parameters<typeof imported>[0]>];
/** A vendor with these cards in their case. Returns show card ids by card name. */
function vendor(name: string, booth: string, cards: Item[], s: Show = show) {
  const user = makeUser(name);
  registerForShow(user.id, s.id, booth);
  const id: Record<string, number> = {};
  for (const c of cards) {
    const [card, location, over] = typeof c === "string" ? [c, "on_floor" as const, {}] : [c[0], c[1], c[2] ?? {}];
    const { cardIds } = saveImport(user.id, "generic", [imported({ name: card, ...over })]);
    addCardsToCase(user.id, s.id, cardIds, location);
  }
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  const reg = getRegistration(user.id, s.id)!;
  for (const e of getCase(reg.id)) id[e.name] = e.show_card_id;
  return { user, id, at: reg.id };
}
const booths = (at?: string) => getWalk(fan.id, show.id, at).stops.map((s) => s.booth);
const sell = (v: { user: User }, id: number) => bulkUpdateCase(v.user.id, [id], { status: "sold" });

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: today(), ends_on: plus(1), timezone: ZONE });
});

describe("what is a stop", () => {
  it("gathers wants, holds, trades and saved cards, and says why", () => {
    withMap();
    const a = vendor("Vault", "A3", [["Lugia", "behind_case", { set_name: "Neo Genesis" }], "Pidgey"]);
    const b = vendor("Pulls", "C5", ["Magikarp"]);
    const c = vendor("Hoops", "E1", ["Cade Cunningham"]);
    const d = vendor("Slabs", "F9", ["Snorlax"]);
    createWant(fan.id, { query: "lugia" });
    confirmReservation(c.user.id, requestReservation(fan.id, c.id["Cade Cunningham"], "", "whenever").id);
    addToWalk(fan.id, d.id.Snorlax);
    const mine = saveImport(fan.id, "generic", [imported({ name: "Typhlosion", set_name: "Neo Genesis" })]).cardIds;
    acceptTrade(b.user.id, proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [b.id.Magikarp] }).id);

    const w = getWalk(fan.id, show.id);
    expect(w.stops.map((s) => s.booth).sort()).toEqual(["A3", "C5", "E1", "F9"]);
    expect(w.stops.map((s) => s.number)).toEqual([1, 2, 3, 4]);
    expect(w.stops.every((s) => s.path.length && s.directions.length)).toBe(true);
    const item = (booth: string) => w.stops.find((s) => s.booth === booth)!.items[0];
    expect(item("A3")).toMatchObject({ reason: "want", title: "Neo Genesis Lugia", ask: "Behind the case: ask for it. They would also trade for it. You want “lugia”." });
    expect(item("C5")).toMatchObject({ reason: "trade", title: "Trade agreed: bring your Typhlosion Neo Genesis", ask: "You get their Magikarp." });
    expect(item("E1")).toMatchObject({ reason: "held", eta: "whenever" });
    expect(item("F9")).toMatchObject({ reason: "saved" });
    expect(w.bring).toEqual([{ name: "Typhlosion Neo Genesis", vendor_name: "Pulls", booth: "C5", sure: true }]);
    void a;
    expect(walkOverview(fan.id, show.id)).toMatchObject({ booths: 4, cards: { [d.id.Snorlax]: "saved", [a.id.Lugia]: "listed" } });
    // Nobody else's walk.
    expect(getWalk(organizer.id, show.id).stops).toEqual([]);
  });
  it("leaves out what is not at the show, sold, paused, your own or somebody else's", () => {
    withMap();
    const a = vendor("Vault", "A3", [["Lugia", "off_site"], "Lugia V", "Mew"]);
    const w1 = createWant(fan.id, { query: "lugia" });
    expect(booths()).toEqual(["A3"]);
    sell(a, a.id["Lugia V"]);
    expect(booths()).toEqual([]);
    setWantPaused(fan.id, createWant(fan.id, { query: "mew" }).id, true);
    expect(booths()).toEqual([]);
    setWantPaused(fan.id, w1.id, true);
    requestReservation(fan.id, a.id.Lugia, "", "");
    expect(getWalk(fan.id, show.id)).toMatchObject({ stops: [], aside: [{ text: "Vault does not have it at the show. Message them to arrange a look." }] });
    createWant(a.user.id, { query: "mew" });
    expect(getWalk(a.user.id, show.id).stops).toEqual([]);
  });
  it("mentions a card held for someone else, but does not walk to it", () => {
    const a = vendor("Vault", "A3", ["Lugia", "Pidgeot"]);
    const other = makeUser("Other");
    createWant(fan.id, { query: "lugia" });
    confirmReservation(a.user.id, requestReservation(other.id, a.id.Lugia).id);
    expect(booths()).toEqual([]);
    addToWalk(fan.id, a.id.Pidgeot);
    const text = JSON.stringify(getWalk(fan.id, show.id));
    expect(text).toContain("Held for someone else right now");
    expect(text).not.toContain("Other");
  });
  it("brings an open trade up only at a booth they visit anyway", () => {
    const a = vendor("Vault", "A3", ["Lugia", "Pidgeot"]);
    const mine = saveImport(fan.id, "generic", [imported({ name: "Slowking" })]).cardIds;
    proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [a.id.Lugia] });
    expect(booths()).toEqual([]);
    addToWalk(fan.id, a.id.Pidgeot);
    const w = getWalk(fan.id, show.id);
    expect(w.stops[0].items.map((i) => i.reason)).toEqual(["offer", "saved"]);
    expect(w.bring).toMatchObject([{ name: "Slowking", sure: false }]);
    // The vendor's side of a trade is settled at their own table.
    expect(getWalk(a.user.id, show.id).stops).toEqual([]);
  });
  it("keeps a trade whose cards partly fell through, and says to talk", () => {
    const a = vendor("Vault", "A3", ["Lugia", "Pidgeot"]);
    const mine = saveImport(fan.id, "generic", [imported({ name: "Slowking" })]).cardIds;
    acceptTrade(a.user.id, proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [a.id.Lugia, a.id.Pidgeot] }).id);
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(a.id.Lugia);
    expect(getWalk(fan.id, show.id).stops[0].items[0].ask).toBe("You get their Pidgeot. Their Lugia has been sold. Talk it over before you hand anything over.");
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(a.id.Pidgeot);
    expect(booths()).toEqual([]);
  });
});

describe("times", () => {
  /** An instant on the show's first day, Detroit time. */
  const at = (h: number, m = 0, day = today()) => {
    const guess = new Date(`${day}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
    const local = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" }).format(guess);
    return new Date(guess.getTime() + ((h - Number(local) + 24) % 24) * 3_600_000).toISOString();
  };
  it("goes to a hold when they said they would", () => {
    withMap();
    const a = vendor("Vault", "A12", ["Lugia"]);
    const b = vendor("Pulls", "F1", ["Mew"]);
    const r = requestReservation(fan.id, a.id.Lugia, "", "Today around 2pm");
    addToWalk(fan.id, b.id.Mew);
    getDb().prepare("UPDATE reservations SET updated_at = ? WHERE id = ?").run(at(9), r.id);
    const morning = getWalk(fan.id, show.id, at(11));
    expect(morning.stops.map((s) => s.booth)).toEqual(["F1", "A12"]);
    expect(morning.stops[1].timing).toBe("You said “Today around 2pm”. You are 2 hours 45 minutes early.");
    const due = getWalk(fan.id, show.id, at(14, 12));
    expect(due.stops.map((s) => s.booth)).toEqual(["A12", "F1"]);
    expect(due.stops[0]).toMatchObject({ due: true, timing: "You said “Today around 2pm”. That is about now." });
    expect(getWalk(fan.id, show.id, at(16)).stops[0].timing).toBe("You said “Today around 2pm”. It is 4:00 PM now.");
  });
  it("keeps a hold for tomorrow off today's route", () => {
    const a = vendor("Vault", "A12", ["Lugia"]);
    createWant(fan.id, { query: "lugia" });
    const r = requestReservation(fan.id, a.id.Lugia, "", "Tomorrow morning");
    getDb().prepare("UPDATE reservations SET updated_at = ? WHERE id = ?").run(at(9), r.id);
    expect(getWalk(fan.id, show.id, at(11))).toMatchObject({ stops: [], aside: [{ text: "Vault, booth A12. You said “Tomorrow morning”." }] });
    expect(getWalk(fan.id, show.id, at(11, 0, plus(1))).stops[0]).toMatchObject({ booth: "A12", timing: null });
  });
  it("names a hold for another day, and takes it along today once they put it on this walk", () => {
    const a = vendor("Vault", "A12", ["Lugia"]);
    const r = requestReservation(fan.id, a.id.Lugia, "", "Tomorrow morning");
    getDb().prepare("UPDATE reservations SET updated_at = ? WHERE id = ?").run(at(9), r.id);
    expect(getWalk(fan.id, show.id, at(11)).aside).toMatchObject([{ hold: { card: a.id.Lugia, day: plus(1), at: "A12" } }]);
    // The button on the card says what the walk does.
    expect(walkOverview(fan.id, show.id, at(11))).toEqual({ booths: 0, cards: {} });
    addToWalk(fan.id, a.id.Lugia, at(11));
    expect(getWalk(fan.id, show.id, at(11))).toMatchObject({ aside: [], stops: [{ booth: "A12", timing: null, items: [{ reason: "asked", eta: "Tomorrow morning" }] }] });
    expect(walkOverview(fan.id, show.id, at(11))).toEqual({ booths: 1, cards: { [a.id.Lugia]: "saved" } });
    removeFromWalk(fan.id, a.id.Lugia);
    expect(getWalk(fan.id, show.id, at(11))).toMatchObject({ stops: [], aside: [{ hold: { day: plus(1) } }] });
  });
  it("shows their words when the time is anyone's guess", () => {
    const a = vendor("Vault", "A12", ["Lugia"]);
    requestReservation(fan.id, a.id.Lugia, "", "after lunch");
    expect(getWalk(fan.id, show.id).stops[0]).toMatchObject({ timing: null, items: [{ eta: "after lunch" }] });
  });
  it("starts a new day from the entrance, with yesterday's booths still done", () => {
    withMap();
    const a = vendor("Vault", "A12", ["Lugia"]);
    const b = vendor("Pulls", "F1", ["Mew"]);
    const c = vendor("Hoops", "F3", ["Cade"]);
    for (const id of [a.id.Lugia, b.id.Mew, c.id.Cade]) addToWalk(fan.id, id);
    skipStop(fan.id, show.id, b.at, at(11));
    const after = finishStop(fan.id, show.id, a.at, at(12));
    expect(after).toMatchObject({ here: "A12", stops: [{ booth: "F3" }, { booth: "F1", skipped: true }] });
    const next = getWalk(fan.id, show.id, at(10, 0, plus(1)));
    expect(next).toMatchObject({ here: "", start: { kind: "entrance" }, done: [{ booth: "A12" }], stops: [{ booth: "F1", skipped: false }, { booth: "F3" }] });
  });
});

describe("walking", () => {
  let a: ReturnType<typeof vendor>, b: typeof a, c: typeof a;
  beforeEach(() => {
    withMap();
    a = vendor("Vault", "A3", ["Lugia", "Lugia V"]);
    b = vendor("Pulls", "C5", ["Mew"]);
    c = vendor("Hoops", "E1", ["Cade"]);
    createWant(fan.id, { query: "lugia" });
    addToWalk(fan.id, b.id.Mew);
    addToWalk(fan.id, c.id.Cade);
  });
  it("goes from booth to booth until everything is done, and can undo", () => {
    expect(booths()).toEqual(["E1", "C5", "A3"]);
    let w = finishStop(fan.id, show.id, c.at);
    expect(w).toMatchObject({ here: "E1", total: 3, start: { label: "E1" }, stops: [{ booth: "C5", number: 2 }, { booth: "A3", number: 3 }], done: [{ booth: "E1", number: 1, cards: ["Cade"] }] });
    // It is all in the database: a reload shows the same.
    expect(getWalk(fan.id, show.id).stops.map((s) => s.booth)).toEqual(["C5", "A3"]);
    finishStop(fan.id, show.id, b.at);
    w = finishStop(fan.id, show.id, a.at);
    expect(w).toMatchObject({ stops: [], total: 3 });
    expect(walkOverview(fan.id, show.id).booths).toBe(0);
    expect(reopenStop(fan.id, show.id, b.at).stops.map((s) => s.booth)).toEqual(["C5"]);
    restartWalk(fan.id, show.id);
    expect(getWalk(fan.id, show.id)).toMatchObject({ here: "", done: [], stops: [{ booth: "E1" }, { booth: "C5" }, { booth: "A3" }] });
  });
  it("puts a skipped stop at the end, after earlier skips", () => {
    expect(skipStop(fan.id, show.id, c.at).stops.map((s) => s.booth)).toEqual(["C5", "A3", "E1"]);
    expect(skipStop(fan.id, show.id, b.at).stops.map((s) => s.booth)).toEqual(["A3", "E1", "C5"]);
    expect(skipStop(fan.id, show.id, a.at).stops.map((s) => s.booth)).toEqual(["E1", "C5", "A3"]);
    expect(skipStop(fan.id, show.id, c.at).stops.map((s) => s.booth)).toEqual(["C5", "A3", "E1"]);
  });
  it("plans from the booth they say they are at, however it is written", () => {
    expect(setWalkHere(fan.id, show.id, "booth a-3")).toMatchObject({ here: "A3", stops: [{ booth: "A3", directions: ["You are already at A3."] }, { booth: "E1" }, { booth: "C5" }] });
    expect(() => setWalkHere(fan.id, show.id, "Z9")).toThrow("There is no booth “Z9” on the map");
    expect(setWalkHere(fan.id, show.id, "").start).toMatchObject({ kind: "entrance" });
  });
  it("does not change its mind about the next stop when something new turns up nearer", () => {
    finishStop(fan.id, show.id, c.at);
    const d = vendor("Near", "E3", ["Eevee"]);
    addToWalk(fan.id, d.id.Eevee);
    expect(booths()[0]).toBe("C5");
    expect(setWalkHere(fan.id, show.id, "E1").stops[0].booth).toBe("E3");
  });
  it("says so when a card sells, moves or leaves its case, until told", () => {
    rememberWalk(fan.id, show.id);
    expect(getWalk(fan.id, show.id).gone).toEqual([]);
    sell(b, b.id.Mew);
    sell(a, a.id["Lugia V"]);
    const w = getWalk(fan.id, show.id);
    expect(w.stops.map((s) => s.booth)).toEqual(["E1", "A3"]);
    expect(w.gone.map((g) => g.text)).toEqual(["Lugia V has been sold. Vault (A3) is still on your route for the rest.", "Mew has been sold. Pulls (C5) is off your route."]);
    dismissGone(fan.id, show.id, w.gone.map((g) => g.show_card_id));
    expect(getWalk(fan.id, show.id).gone).toEqual([]);

    rememberWalk(fan.id, show.id);
    bulkUpdateCase(c.user.id, [c.id.Cade], { location: "off_site" });
    expect(getWalk(fan.id, show.id).gone[0].text).toBe("Cade is no longer at the show. Hoops (E1) is off your route.");
    removeFromCase(c.user.id, c.id.Cade);
    expect(getWalk(fan.id, show.id).gone[0].text).toBe("Cade is no longer in Hoops’s case. Hoops (E1) is off your route.");
    leaveShow(a.user.id, show.id);
    expect(getWalk(fan.id, show.id).stops).toEqual([]);
  });
  it("says nothing about what the person did themselves", () => {
    const r = requestReservation(fan.id, b.id.Mew);
    confirmReservation(b.user.id, r.id);
    rememberWalk(fan.id, show.id);
    completeReservation(b.user.id, r.id, "sold");
    removeFromWalk(fan.id, c.id.Cade);
    expect(getWalk(fan.id, show.id)).toMatchObject({ gone: [], stops: [{ booth: "A3" }] });
  });
  it("tells a lost hold apart", () => {
    removeFromWalk(fan.id, b.id.Mew);
    const r = requestReservation(fan.id, b.id.Mew);
    rememberWalk(fan.id, show.id);
    declineReservation(b.user.id, r.id);
    expect(getWalk(fan.id, show.id).gone[0].text).toBe("Mew is not being held for you: Pulls turned the reservation down. Pulls (C5) is off your route.");
    cancelReservation(fan.id, requestReservation(fan.id, b.id.Mew).id);
    expect(getWalk(fan.id, show.id).gone).toEqual([]);
  });
  it("sends them back when a hold is confirmed after the visit, not for what they have seen", () => {
    const r = requestReservation(fan.id, b.id.Mew);
    finishStop(fan.id, show.id, b.at);
    expect(booths()).not.toContain("C5");
    confirmReservation(b.user.id, r.id);
    getDb().prepare("UPDATE reservations SET updated_at = ? WHERE id = ?").run(new Date(Date.now() + 1000).toISOString(), r.id);
    expect(booths()).toContain("C5");
  });
  it("brings a booth back for a new match only", () => {
    finishStop(fan.id, show.id, a.at);
    const { cardIds } = saveImport(a.user.id, "generic", [imported({ name: "Lugia ex" })]);
    addCardsToCase(a.user.id, show.id, cardIds);
    const s = getWalk(fan.id, show.id).stops.find((x) => x.booth === "A3")!;
    expect(s.items.map((i) => i.title)).toEqual(["Lugia ex"]);
  });
  it("guards every step", () => {
    const other = createShow(organizer.id, { name: "Other", starts_on: plus(9), timezone: ZONE });
    const past = createShow(organizer.id, { name: "Past", starts_on: plus(-9), timezone: ZONE });
    const old = vendor("Old", "A1", ["Eevee"], past);
    expect(() => finishStop(fan.id, other.id, a.at)).toThrow("no longer at this show");
    expect(() => setWalkHere(fan.id, other.id, "")).toThrow("not started");
    expect(() => addToWalk(fan.id, old.id.Eevee)).toThrow("ended");
    expect(() => addToWalk(a.user.id, a.id.Lugia)).toThrow("your own card");
    expect(() => addToWalk(fan.id, 9999)).toThrow("not in a case");
    sell(b, b.id.Mew);
    expect(() => addToWalk(fan.id, b.id.Mew)).toThrow("has been sold");
    bulkUpdateCase(c.user.id, [c.id.Cade], { location: "off_site" });
    expect(() => addToWalk(fan.id, c.id.Cade)).toThrow("not at the show");
    expect(getWalk(fan.id, past.id).stops).toEqual([]);
    // One person's progress is not another's.
    const twin = makeUser("Twin");
    createWant(twin.id, { query: "lugia" });
    finishStop(fan.id, show.id, a.at);
    expect(getWalk(twin.id, show.id).stops).toHaveLength(1);
  });
});

describe("booths without a place on the map", () => {
  it("come last, with something to go on", () => {
    withMap();
    const [a, b, c] = [vendor("Vault", "Z9", ["Lugia"]), vendor("Pulls", "", ["Mew"]), vendor("Hoops", "C2 / C3", ["Cade"])];
    for (const id of [a.id.Lugia, b.id.Mew, c.id.Cade]) addToWalk(fan.id, id);
    const w = getWalk(fan.id, show.id);
    expect(w.stops.map((s) => [s.booth, s.on_map])).toEqual([["C2", true], ["Z9", false], ["", false]]);
    expect(w.stops[1].directions).toEqual(["Booth Z9 is not on the map. Follow the booth numbers, or ask at the entrance."]);
    expect(finishStop(fan.id, show.id, a.at).here).toBe("");
  });
  it("without a map, go by booth number", () => {
    for (const [n, booth] of [["V1", "B10"], ["V2", "B2"], ["V3", "TBA"], ["V4", "a7"]]) {
      const v = vendor(n, booth, [`Card ${n}`]);
      addToWalk(fan.id, v.id[`Card ${n}`]);
    }
    const w = getWalk(fan.id, show.id);
    expect(w).toMatchObject({ map: null, start: null });
    expect(w.stops.map((s) => s.booth)).toEqual(["a7", "B2", "B10", "TBA"]);
    expect(finishStop(fan.id, show.id, w.stops[1].show_vendor_id).stops.map((s) => s.booth)).toEqual(["a7", "B10", "TBA"]);
  });
  it("starts vendors at their own table", () => {
    withMap();
    const a = vendor("Vault", "A3", ["Lugia"]);
    const b = vendor("Pulls", "C5", ["Mew"]);
    createWant(a.user.id, { query: "mew" });
    expect(getWalk(a.user.id, show.id)).toMatchObject({ start: { kind: "booth", label: "A3" }, stops: [{ booth: "C5" }] });
    expect(setWalkHere(a.user.id, show.id, "").start).toMatchObject({ kind: "entrance" });
    void b;
  });
});

it("holds a full walk to a size, surest stops first, and stays quick", () => {
  withMap();
  createWant(fan.id, { query: "lugia" });
  let last = 0;
  for (let i = 0; i < MAX_WALK_STOPS + 5; i++) last = vendor(`V${i}`, `${"ABCDEF"[i % 6]}${1 + Math.floor(i / 6)}`, ["Lugia"]).id.Lugia;
  addToWalk(fan.id, last);
  const t = performance.now();
  const w = getWalk(fan.id, show.id);
  expect(performance.now() - t).toBeLessThan(500);
  expect(w.stops).toHaveLength(MAX_WALK_STOPS);
  expect(w.more).toBe(5);
  expect(w.stops.some((s) => s.items[0].reason === "saved")).toBe(true);
});

describe("Undo of a card they bought", () => {
  const TAP = "abcdefgh1234";
  const here = () => { const w = getWalk(fan.id, show.id); return [w.here, w.stops.map((s) => s.booth)]; };
  function three() {
    withMap();
    const v = [vendor("Vault", "A8", ["Charmeleon"]), vendor("Pulls", "C5", ["Lugia"]), vendor("Slabs", "F9", ["Snorlax"])];
    for (const q of ["charmeleon", "lugia", "snorlax"]) createWant(fan.id, { query: q });
    return v;
  }
  const buy = (v: ReturnType<typeof vendor>, name: string, tap = TAP) => buyIt(fan.id, v.id[name], { tap, wantId: wantsMet(fan.id, getCaseEntries([v.id[name]])[0])[0].id });
  it("puts them back at the stop they were at, wherever that was", () => {
    const v = three(), name: Record<string, string> = { A8: "Charmeleon", C5: "Lugia", F9: "Snorlax" };
    // Not a step taken yet.
    const first = here();
    buy(v.find((x) => getWalk(fan.id, show.id).stops[0].show_vendor_id === x.at)!, name[(first[1] as string[])[0]]);
    expect(here()).not.toEqual(first);
    unbuyIt(fan.id, TAP);
    expect(here()).toEqual(first);
    // At a stop, with every one of the others as the way that comes next.
    for (const booth of ["A8", "C5", "F9"]) {
      setWalkHere(fan.id, show.id, booth);
      const before = here();
      expect((before[1] as string[])[0]).toBe(booth);
      buy(v[["A8", "C5", "F9"].indexOf(booth)], name[booth]);
      expect((here()[1] as string[])).not.toContain(booth);
      unbuyIt(fan.id, TAP);
      expect(here()).toEqual(before);
    }
  });
  it("leaves the way alone when they have gone on since", () => {
    const [a, , c] = three();
    setWalkHere(fan.id, show.id, "A8");
    buy(a, "Charmeleon");
    setWalkHere(fan.id, show.id, "F9");
    unbuyIt(fan.id, TAP);
    expect(here()[0]).toBe("F9");
    expect(getWalk(fan.id, show.id).stops[0].show_vendor_id).toBe(c.at);
    expect(booths()).toContain("A8");
  });
});

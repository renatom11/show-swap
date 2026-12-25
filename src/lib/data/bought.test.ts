import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  MAX_WANTS, addCardsToCase, addToWalk, boughtAt, boughtCards, reopenStop, buyIt, cancelThese, confirmReservation, finishStop, getReservation, listForVendor, listNotifications, openHoldsOn, requestReservation, setStatus, createShow, createWant, createWants, getCase, getRegistration, getWalk, plainWants, pocketMine, registerForShow, saveImport,
  setWantPaused, unbuyIt, updateWant, wantAnother, wantLines, wantsLeft, wantsLeftAt, wantsMet, setLocation, listForRequester,
} from ".";
import { reservationState } from "@/app/reservations/_lib/state";
import { getCaseEntry } from "./case";
import { alertWants } from "./want-match";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit", TAP = "abcdefgh1234", TAP2 = "abcdefgh5678";
let org: User, fan: User, show: Show;
function vendor(name: string, booth: string, cards: (string | Parameters<typeof imported>[0])[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c, i) => imported({ dedupe_key: `${name}${i}`, ...(typeof c === "string" ? { name: c } : c) }))).cardIds, "on_floor");
  const reg = getRegistration(user.id, show.id)!.id;
  return { user, reg, id: Object.fromEntries(getCase(reg).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
const stops = () => getWalk(fan.id, show.id).stops.map((s) => `${s.booth}: ${s.items.flatMap((i) => i.cards.map((c) => c.name)).join(", ")}`);

beforeEach(() => {
  freshDb();
  org = makeUser("Org"); fan = makeUser("Fan");
  show = createShow(org.id, { name: "Big Show", starts_on: showToday(ZONE), ends_on: showToday(ZONE), timezone: ZONE });
});

describe("I bought it", () => {
  it("ends that want on the list, the walk and in the alerts, and leaves the other cards of that table open", () => {
    const a = vendor("Vee", "A1", ["Sylveon", "Lugia"]), b = vendor("Bob", "B2", ["Sylveon"]);
    const want = createWant(fan.id, { query: "sylveon", note: "Dana" });
    createWant(fan.id, { query: "lugia" });
    expect(stops()).toHaveLength(2);
    expect(wantsMet(fan.id, getCaseEntry(a.id.Sylveon)!)).toEqual([{ id: want.id, query: "sylveon", note: "Dana", copies: 1 }]);
    buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: want.id });
    expect(stops()).toEqual(["A1: Lugia"]);
    expect(wantsLeft(fan.id, show.id).map((w) => w.query)).toEqual(["lugia"]);
    expect(plainWants(fan.id).map((w) => w.query)).toEqual(["lugia"]);
    expect(plainWants(fan.id, true).map((w) => w.query)).toEqual(["sylveon"]);
    getDb().prepare("DELETE FROM notifications").run();
    expect(alertWants(b.reg, [getCaseEntry(b.id.Sylveon)!.id])).toBe(0);
    expect(boughtAt(fan.id, show.id)).toMatchObject([{ name: "Sylveon", booth: "A1", vendor: getCaseEntry(a.id.Sylveon)!.vendor_name, whom: "Dana", took: "want" }]);
    // Said twice, by an outbox that did not hear the answer.
    buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: want.id });
    expect(boughtAt(fan.id, show.id)).toHaveLength(1);
  });
  it("is nobody else's business: the vendor's card is not sold, nobody is told, and no column could hold an amount", () => {
    const a = vendor("Vee", "A1", ["Sylveon"]), want = createWant(fan.id, { query: "sylveon" });
    const told = () => getDb().prepare("SELECT COUNT(*) AS n FROM notifications").get();
    const before = told(), entry = getCaseEntry(a.id.Sylveon);
    buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: want.id });
    expect(getCaseEntry(a.id.Sylveon)).toEqual(entry);
    expect(told()).toEqual(before);
    expect(boughtAt(a.user.id, show.id)).toEqual([]);
    expect(boughtAt(org.id, show.id)).toEqual([]);
    expect((getDb().prepare("SELECT name FROM pragma_table_info('bought')").all() as { name: string }[]).filter((c) => /paid|price|cents|amount/.test(c.name))).toEqual([]);
    expect(() => buyIt(a.user.id, a.id.Sylveon, { tap: TAP2 })).toThrow("your own card");
  });
  it("counts down when they need two, and Undo brings each back", () => {
    const a = vendor("Vee", "A1", ["Pikachu"]), b = vendor("Bob", "B2", ["Pikachu"]), want = createWant(fan.id, { query: "pikachu", copies: 2 });
    buyIt(fan.id, a.id.Pikachu, { tap: TAP, wantId: want.id });
    expect(wantsLeft(fan.id, show.id)).toMatchObject([{ copies: 1 }]);
    expect(stops()).toEqual(["B2: Pikachu"]);
    buyIt(fan.id, b.id.Pikachu, { tap: TAP2, wantId: want.id });
    expect(wantsLeft(fan.id, show.id)).toEqual([]);
    unbuyIt(fan.id, TAP2);
    expect(wantsLeft(fan.id, show.id)).toMatchObject([{ copies: 1 }]);
    unbuyIt(fan.id, TAP);
    expect(wantsLeft(fan.id, show.id)).toMatchObject([{ copies: 2 }]);
    expect(stops()).toHaveLength(2);
    expect(boughtAt(fan.id, show.id)).toEqual([]);
  });
  it("keeps the want when they still look for another, and the card stays bought", () => {
    const a = vendor("Vee", "A1", ["Sylveon"]), b = vendor("Bob", "B2", ["Sylveon"]), want = createWant(fan.id, { query: "sylveon" });
    buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: want.id });
    wantAnother(fan.id, TAP);
    expect(stops()).toEqual(["B2: Sylveon"]);
    expect(boughtAt(fan.id, show.id)).toHaveLength(1);
    expect(b.reg).toBeGreaterThan(0);
  });
  it("ends nothing of somebody else, and a want taken up again by hand stays as it is", () => {
    const a = vendor("Vee", "A1", ["Sylveon"]), other = makeUser("Other"), theirs = createWant(other.id, { query: "sylveon" }), mine = createWant(fan.id, { query: "sylveon" });
    buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: theirs.id });
    expect(wantsLeft(other.id, show.id)).toHaveLength(1);
    buyIt(fan.id, a.id.Sylveon, { tap: TAP2, wantId: mine.id });
    setWantPaused(fan.id, mine.id, false);
    setWantPaused(fan.id, mine.id, true);
    unbuyIt(fan.id, TAP2);
    expect(plainWants(fan.id)).toMatchObject([{ paused: 1 }]);
  });
});

describe("their own hold on what they bought", () => {
  const hold = (id: number) => getReservation(id)!, state = (id: number) => hold(id).status;
  const bought = () => {
    const a = vendor("Vee", "A1", ["Sylveon", "Lugia"]), want = createWant(fan.id, { query: "sylveon" });
    const r = requestReservation(fan.id, a.id.Sylveon, "", "Saturday around 11"), other = requestReservation(fan.id, a.id.Lugia);
    return { a, r, other, buy: () => buyIt(fan.id, a.id.Sylveon, { tap: TAP, wantId: want.id }) };
  };
  it("ends with the purchase, and Undo puts it back as it was", () => {
    const { r, other, buy } = bought();
    buy();
    expect([state(r.id), state(other.id)]).toEqual(["cancelled", "pending"]);
    unbuyIt(fan.id, TAP);
    expect(hold(r.id)).toMatchObject({ status: "pending", eta: "Saturday around 11" });
  });
  it("tells the vendor that nobody needs it held any more, and not that it was bought", () => {
    const { a, r, buy } = bought();
    confirmReservation(a.user.id, r.id);
    buy();
    expect(getCaseEntry(a.id.Sylveon)!.status).toBe("available");
    const says = reservationState(listForVendor(a.user.id).find((x) => x.id === r.id)!, "vendor");
    expect(says.detail).toBe(`${fan.name} is not coming for it any more.`);
    // For the buyer it is bought, and no more than cancelled where they took it back themselves.
    const mine = () => reservationState(listForRequester(fan.id).find((x) => x.id === r.id)!, "requester");
    expect(mine()).toMatchObject({ label: "Bought", detail: "You have it, so nobody holds it for you any more." });
    expect(JSON.stringify([says, listForVendor(a.user.id), listNotifications(a.user.id)])).not.toMatch(/bought|\$/i);
    unbuyIt(fan.id, TAP);
    expect([state(r.id), getCaseEntry(a.id.Sylveon)!.status]).toEqual(["confirmed", "reserved"]);
    cancelThese(fan.id, [r.id]);
    expect(mine().label).toBe("Cancelled");
  });
  it("is asked for anew when somebody else has the card on hold by then, and stays ended when it is gone", () => {
    const { a, r, buy } = bought(), other = makeUser("Other");
    confirmReservation(a.user.id, r.id);
    buy();
    confirmReservation(a.user.id, requestReservation(other.id, a.id.Sylveon).id);
    unbuyIt(fan.id, TAP);
    expect(state(r.id)).toBe("pending");
    buyIt(fan.id, a.id.Sylveon, { tap: TAP2 });
    setStatus(a.user.id, a.id.Sylveon, "sold");
    unbuyIt(fan.id, TAP2);
    expect(state(r.id)).toBe("cancelled");
  });
  it("leaves a hold they asked for after it, one on another copy, and somebody else's", () => {
    const { a, r } = bought(), b = vendor("Bob", "B2", ["Sylveon"]), other = makeUser("Other"), theirs = requestReservation(other.id, a.id.Sylveon), copy = requestReservation(fan.id, b.id.Sylveon);
    buyIt(fan.id, a.id.Sylveon, { tap: TAP }, new Date(Date.now() - 3600_000));
    expect(state(r.id)).toBe("pending");
    buyIt(fan.id, a.id.Sylveon, { tap: TAP2 });
    expect([r, theirs, copy].map((x) => state(x.id))).toEqual(["cancelled", "pending", "pending"]);
  });
  it("is named after “Done here”, and taken back with one tap", () => {
    const { a, r, other } = bought(), ids = [a.id.Sylveon, a.id.Lugia];
    finishStop(fan.id, show.id, a.reg);
    const seen = getWalk(fan.id, show.id).done[0].seen!.cards.map((c) => c.show_card_id);
    expect(openHoldsOn(fan.id, seen)).toMatchObject([{ id: r.id, name: "Sylveon", status: "pending" }, { id: other.id, name: "Lugia" }]);
    expect(openHoldsOn(a.user.id, ids)).toEqual([]);
    cancelThese(a.user.id, [r.id]);
    expect(state(r.id)).toBe("pending");
    cancelThese(fan.id, [r.id, other.id, 999]);
    expect([state(r.id), state(other.id), openHoldsOn(fan.id, ids)]).toEqual(["cancelled", "cancelled", []]);
  });
});

describe("“Done here” at a table that was put back", () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000), booths = (at = new Date()) => getWalk(fan.id, show.id, at).stops.map((s) => s.booth);
  it("finishes the stop, also with a bought card on it that they put on the walk and asked for another day", () => {
    getDb().prepare("UPDATE shows SET ends_on = ? WHERE id = ?").run(showToday(ZONE, day(1)), show.id);
    const a = vendor("Vee", "A1", ["Charizard"]), b = vendor("Bob", "B2", ["Lugia"]), card = a.id.Charizard;
    for (const id of [card, b.id.Lugia]) addToWalk(fan.id, id);
    buyIt(fan.id, card, { tap: TAP });
    const r = requestReservation(fan.id, card, "", "tomorrow morning");
    reopenStop(fan.id, show.id, a.reg);
    expect(booths()).toEqual(["A1", "B2"]);
    finishStop(fan.id, show.id, a.reg);
    expect(booths()).toEqual(["B2"]);
    expect([boughtCards(fan.id, show.id), openHoldsOn(fan.id, [card]).map((h) => h.id)]).toEqual([[card], [r.id]]);
    // What they said for tomorrow is there tomorrow, and can be finished then.
    expect(booths(day(1))).toEqual(["A1", "B2"]);
    getDb().prepare("UPDATE walk_cards SET done_at = ? WHERE show_card_id = ?").run(day(1).toISOString(), card);
    expect(booths(day(1))).toEqual(["B2"]);
  });
});

describe("the same list pasted again", () => {
  const line = (query: string, note = "Dana", copies = 1) => ({ query, note, copies });
  const buyFor = (query: string, tap: string, o = {}) => { const w = createWants(fan.id, [{ ...line(query), ...o }])[0] as { id: number }; const v = vendor(`V${tap}`, "A1", [query.split(" ")[0]]); buyIt(fan.id, Object.values(v.id)[0], { tap, wantId: w.id }); return w.id; };
  it("leaves what was bought for that customer bought, and says so", () => {
    const id = buyFor("Sylveon", TAP);
    createWants(fan.id, [line("Lugia")]);
    const left = wantsLeft(fan.id, show.id).length;
    expect(createWants(fan.id, [line("sylveon "), line("Lugia"), line("Sylveon", "dana")])).toEqual([{ bought: id }, { why: expect.stringContaining("already on your want list") }, { bought: id }]);
    expect(wantsLeft(fan.id, show.id)).toHaveLength(left);
    expect(plainWants(fan.id, true).map((w) => w.id)).toEqual([id]);
    // Narrowed by hand before it was bought: the line on paper is the same one.
    getDb().prepare("UPDATE wants SET form = 'graded', show_id = ? WHERE id = ?").run(show.id, id);
    expect(createWants(fan.id, [line("Sylveon")])).toEqual([{ bought: id }]);
  });
  it("is still a want of another customer, and of the same one as soon as they ask for another copy", () => {
    const id = buyFor("Sylveon", TAP);
    expect(createWants(fan.id, [line("Sylveon", "Theo")])[0]).toHaveProperty("id");
    setWantPaused(fan.id, id, false);
    expect(wantsLeft(fan.id, show.id).filter((w) => w.note === "Dana")).toMatchObject([{ id, copies: 1 }]);
    expect(createWants(fan.id, [line("Sylveon")])[0]).toHaveProperty("why");
    // The card itself stays bought.
    expect(boughtAt(fan.id, show.id)).toHaveLength(1);
  });
  it("looks for the rest where the line now asks for more than were bought", () => {
    const id = buyFor("Sylveon", TAP);
    expect(createWants(fan.id, [line("Sylveon", "Dana", 3)])).toEqual([{ id }]);
    expect(wantsLeft(fan.id, show.id)).toMatchObject([{ id, copies: 2 }]);
  });
  it("counts two that were bought for one line of two", () => {
    const w = createWants(fan.id, [line("Pikachu", "Dana", 2)])[0] as { id: number }, a = vendor("Vee", "A1", ["Pikachu"]), b = vendor("Bob", "B2", ["Pikachu"]);
    buyIt(fan.id, a.id.Pikachu, { tap: TAP, wantId: w.id });
    expect(createWants(fan.id, [line("Pikachu", "Dana", 2)])[0]).toHaveProperty("why");
    buyIt(fan.id, b.id.Pikachu, { tap: TAP2, wantId: w.id });
    expect(createWants(fan.id, [line("Pikachu", "Dana", 2)])).toEqual([{ bought: w.id }]);
  });
});

describe("what is known of a want that is left", () => {
  const known = () => Object.fromEntries(wantsLeftAt(fan.id, show.id).map((w) => [w.query, [w.is, ...w.at.map((t) => `${t.booth}${t.been ? " been" : ""}`)]]));
  it("is told apart: a table ahead, one they were at, not for sale, left at home, sold, and listed by nobody", () => {
    const a = vendor("Vee", "A1", ["Lugia", "Mew"]), b = vendor("Bob", "B7", ["Iono", "Lugia", { name: "Umbreon", intent: "pc" }, "Gengar", "Raichu"]);
    createWants(fan.id, ["lugia", "mew", "iono", "umbreon", "gengar", "raichu", "gardevoir"].map((query) => ({ query })));
    setLocation(b.user.id, b.id.Gengar, "off_site");
    setStatus(b.user.id, b.id.Raichu, "sold");
    finishStop(fan.id, show.id, a.reg);
    expect(known()).toEqual({ lugia: ["here", "A1 been", "B7"], mew: ["here", "A1 been"], iono: ["here", "B7"], umbreon: ["look"], gengar: ["home"], raichu: ["sold"], gardevoir: ["none"] });
    // Somebody who bought something there was there, and the very one they bought is not to be had again.
    buyIt(fan.id, b.id.Lugia, { tap: TAP });
    expect(known()).toMatchObject({ iono: ["here", "B7 been"], lugia: ["here", "A1 been"] });
    buyIt(fan.id, a.id.Lugia, { tap: TAP2 });
    expect(known().lugia).toEqual(["sold"]);
  });
  it("knows the same the day after, and nobody is on the way any more", () => {
    vendor("Bob", "B7", ["Iono"]);
    createWants(fan.id, [{ query: "iono" }, { query: "gardevoir" }]);
    expect(wantsLeftAt(fan.id, show.id, new Date(Date.now() + 3 * 86_400_000)).map((w) => [w.query, w.is, w.at])).toEqual([["gardevoir", "none", []], ["iono", "here", [expect.objectContaining({ booth: "B7", been: true })]]]);
  });
});

describe("a list of sixty", () => {
  const list = (n: number, at = 0) => Array.from({ length: n }, (_, i) => ({ query: `card number ${at + i}`, note: i % 2 ? "Dana" : "Shop" }));
  it("holds 150, and says of each of the others that it did not fit", () => {
    expect(createWants(fan.id, list(60)).filter((d) => "id" in d)).toHaveLength(60);
    const more = createWants(fan.id, list(100, 60));
    expect(more.filter((d) => "id" in d)).toHaveLength(MAX_WANTS - 60);
    expect(more.filter((d) => "why" in d)).toHaveLength(10);
    expect(more.at(-1)).toEqual({ why: expect.stringContaining("holds 150") });
    expect(() => createWant(fan.id, { query: "one more" })).toThrow("holds 150");
  });
  it("takes the same card for two customers, and not twice for one", () => {
    const done = createWants(fan.id, [{ query: "Lugia 9/111", note: "Dana" }, { query: "Lugia 9/111", note: "Marcus" }, { query: "lugia 9/111", note: "Dana" }]);
    expect(done.map((d) => "id" in d)).toEqual([true, true, false]);
  });
  it("never cuts: a line that is too long is left out and named", () => {
    const [done] = createWants(fan.id, [{ query: `${"Sylveon ".repeat(12)}` }]);
    expect(done).toHaveProperty("why");
    expect(plainWants(fan.id)).toEqual([]);
  });
  it("saves how many through the form of one want as well", () => {
    const w = createWant(fan.id, { query: "pikachu", copies: 2 });
    updateWant(fan.id, w.id, { query: "pikachu", copies: 3 });
    expect(plainWants(fan.id)[0].copies).toBe(3);
    updateWant(fan.id, w.id, { query: "pikachu" });
    expect(plainWants(fan.id)[0].copies).toBe(3);
  });
  it("says one line for each want: here, here in another condition, not here", () => {
    vendor("Vee", "A1", [{ name: "Sylveon", grader: "PSA", grade: "9" }, "Lugia"]);
    createWants(fan.id, [{ query: "sylveon", form: "graded", min_grade: 10 }, { query: "lugia" }, { query: "mewtwo" }]);
    const l = wantLines(plainWants(fan.id), new Date());
    expect([l.live, l.here.map((x) => x.want.query), l.other.map((x) => x.want.query), l.none.map((x) => x.want.query)]).toEqual([true, ["lugia"], ["sylveon"], ["mewtwo"]]);
    expect(l.here[0].places).toMatchObject([{ booth: "A1" }]);
    expect(l.other[0].places[0].label).toContain("PSA 9");
  });
  it("keeps apart what is only there to be seen, and names the table that sells it before one that does not", () => {
    vendor("Vee", "A1", [{ name: "Lugia", intent: "pc" }, { name: "Umbreon", intent: "pc" }]);
    vendor("Bob", "B2", [{ name: "Lugia" }, { name: "Mew", grader: "PSA", grade: "9", intent: "pc" }]);
    createWants(fan.id, [{ query: "lugia" }, { query: "umbreon" }, { query: "mew psa 10" }]);
    const l = wantLines(plainWants(fan.id), new Date()), says = (x: (typeof l.here)[number]) => [x.want.query, x.count, ...x.places.map((p) => p.booth)];
    expect([l.here.map(says), l.look.map(says), l.other.map(says)]).toEqual([[["lugia", 1, "B2"]], [["umbreon", 1, "A1"]], [["mew psa 10", 1, "B2"]]]);
    expect(l.other[0].places[0].label).toBe("PSA 9, not for sale");
  });
  it("walks 150 wants past 40 tables, and the copy for the phone holds all of them", () => {
    for (let v = 0; v < 40; v++) vendor(`V${v}`, `A${v + 1}`, [`Card${v}x`, `Card${v + 40}x`]);
    createWants(fan.id, Array.from({ length: 150 }, (_, i) => ({ query: `card${i}x`, note: i % 2 ? "Dana" : "Shop" })));
    const walk = getWalk(fan.id, show.id);
    expect(walk.stops.length + (walk.more ?? 0)).toBe(40);
    const mine = pocketMine(fan.id, show.slug)!;
    expect(mine.wants).toHaveLength(150);
    expect(mine.stops[0].items[0]).toMatchObject({ just: true, wants: [expect.any(Number)] });
  });
});

// A few wants sent along with a friend: who sees what, what one tap at a table does, and that nothing is left when either of them goes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import { forFriendsLine } from "@/lib/along/words";
import type { Show, User } from "@/lib/types";
import {
  ALONG_LINK_OFF, MAX_ALONG, addCardsToCase, alongNews, alongNotes, answerAlong, blockPerson, bulkUpdateCase, carryAlong, closeAlong, createShow, createUser, createWant, deleteAccount, deleteWant, finishStop, getAlong, getCase,
  getHunt, getRegistration, getWalk, joinHunt, knowsAlong, listNotifications, listWants, peekAlong, pocketMine, quitAlong, registerForShow, removeFromCase, saveImport, saveShowMap, sendAlong, setWantPaused, startHunt,
  takeBackAlong, tellAlong, updateWant,
} from ".";
import { MAX_ONLY_FOR, sweepAlong } from "./along";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit", PASSWORD = "password1";
let casey: User, dee: User, sam: User, show: Show;
const day = showToday(ZONE);
const at = new Date(`${day}T16:00:00Z`);
const db = () => getDb();
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
function vendor(name: string, booth: string, cards: string[], in_ = show) {
  const user = makeUser(name);
  registerForShow(user.id, in_.id, booth);
  const v = { user, at: getRegistration(user.id, in_.id)!.id, id: {} as Record<string, number>, list(...names: string[]) {
    for (const c of names) addCardsToCase(user.id, in_.id, saveImport(user.id, "generic", [imported({ name: c })]).cardIds, "on_floor");
    db().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
    v.id = Object.fromEntries(getCase(v.at).map((e) => [e.name, e.show_card_id]));
  } };
  v.list(...cards);
  return v;
}
const want = (u: User, query: string) => createWant(u.id, { query }).id;
const codeOf = (u: User, list: number) => getAlong(u.id, show.id, at).sent.find((l) => l.id === list)!.code!;
/** Casey stays home, Dee goes. */
function along(...queries: string[]): number {
  const list = sendAlong(casey.id, show.id, queries.map((q) => want(casey, q)), at);
  carryAlong(dee.id, show.id, codeOf(casey, list), at);
  return list;
}
const stops = (u: User) => getWalk(u.id, show.id, at).stops;
const items = (u: User) => stops(u).flatMap((s) => s.items);
const carried = (u: User) => items(u).flatMap((i) => i.carried ?? []);
const tell = (list: number, card: number, says: "ask" | "no" | "got" | "undo", row = 0) => tellAlong(dee.id, { list, card, row, says }, at);
const mine = () => getAlong(casey.id, show.id, at).sent[0];
const theirs = () => getAlong(dee.id, show.id, at).carrying[0];
const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "along");
const count = (table: string) => (db().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const sold = (v: ReturnType<typeof vendor>, card: number) => bulkUpdateCase(v.user.id, [card], { status: "sold" });

afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ now: at, toFake: ["Date"] });
  freshDb();
  casey = createUser({ email: "casey@example.com", name: "Casey Smith", password: PASSWORD });
  dee = createUser({ email: "dee@example.com", name: "Dee Jones", password: PASSWORD });
  sam = makeUser("Sam");
  const org = makeUser("Org");
  show = createShow(org.id, { name: "Big Show", starts_on: day, ends_on: day, timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(org.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
});

describe("the link", () => {
  it("shows a first name and the wants that were sent, and nothing else", () => {
    want(casey, "secret mew");
    const list = sendAlong(casey.id, show.id, [createWant(casey.id, { query: "lugia", min_grade: 8 }).id], at);
    const seen = peekAlong(dee.id, show.id, codeOf(casey, list), at)!;
    expect(seen).toMatchObject({ name: "Casey", entries: [{ query: "lugia", copy: "Graded 8 or better" }] });
    expect(JSON.stringify(seen)).not.toMatch(/Smith|mew|example/);
    carryAlong(dee.id, show.id, codeOf(casey, list), at);
    expect(JSON.stringify(getAlong(dee.id, show.id, at))).not.toMatch(/Smith|mew|example/);
    expect(mine()).toMatchObject({ to: "Dee", code: null, quit: false });
  });
  it("works for one friend, who may tap twice, and not for the sender", () => {
    const list = sendAlong(casey.id, show.id, [want(casey, "lugia")], at), code = codeOf(casey, list);
    expect(peekAlong(casey.id, show.id, code, at)).toBeNull();
    expect(knowsAlong(casey.id, show.id, code)).toBe(true);
    expect(() => carryAlong(casey.id, show.id, code, at)).toThrow(ALONG_LINK_OFF);
    carryAlong(dee.id, show.id, code, at);
    carryAlong(dee.id, show.id, code, at);
    expect(knowsAlong(dee.id, show.id, code)).toBe(true);
    expect([peekAlong(sam.id, show.id, code, at), knowsAlong(sam.id, show.id, code)]).toEqual([null, false]);
    expect(() => carryAlong(sam.id, show.id, code, at)).toThrow(ALONG_LINK_OFF);
    expect(mine().to).toBe("Dee");
    expect(peekAlong(sam.id, show.id, "%' OR 1=1 --12345", at)).toBeNull();
  });
  it("says the same to somebody blocked, and once it was taken back", () => {
    const list = sendAlong(casey.id, show.id, [want(casey, "lugia")], at), code = codeOf(casey, list);
    blockPerson(casey.id, dee.id);
    expect(peekAlong(dee.id, show.id, code, at)).toBeNull();
    expect(() => carryAlong(dee.id, show.id, code, at)).toThrow(ALONG_LINK_OFF);
    takeBackAlong(sam.id, list);
    expect(peekAlong(sam.id, show.id, code, at)).not.toBeNull();
    takeBackAlong(casey.id, list);
    expect(() => carryAlong(sam.id, show.id, code, at)).toThrow(ALONG_LINK_OFF);
  });
  it("ends with the show, by the show's own clock", () => {
    // 02:30 UTC on the next day is still the evening of the show in Detroit.
    const late = new Date(`${addDays(day, 1)}T02:30:00Z`), after = new Date(`${addDays(day, 1)}T05:30:00Z`);
    const v = vendor("V", "A1", ["Lugia", "Mew"]), id = want(casey, "lugia");
    const list = sendAlong(casey.id, show.id, [id], late), code = codeOf(casey, list);
    expect(peekAlong(dee.id, show.id, code, after)).toBeNull();
    expect(() => carryAlong(dee.id, show.id, code, after)).toThrow("over");
    carryAlong(dee.id, show.id, code, late);
    expect(getWalk(dee.id, show.id, late).stops).toHaveLength(1);
    tellAlong(dee.id, { list, card: v.id.Lugia, row: 0, says: "ask" }, late);
    const row = getAlong(casey.id, show.id, late).sent[0].asked[0].id;
    expect(() => answerAlong(casey.id, row, "yes", after)).toThrow("over");
    tellAlong(dee.id, { list, card: v.id.Lugia, row, says: "got" }, late);
    expect(() => tellAlong(dee.id, { list, card: v.id.Mew, row: 0, says: "got" }, after)).toThrow("over");
    expect(() => sendAlong(casey.id, show.id, [id], after)).toThrow("over");
    // What the friend brings home can still be ticked off, for two days.
    expect(getAlong(dee.id, show.id, after).carrying).toEqual([]);
    expect(getAlong(casey.id, show.id, after).sent).toMatchObject([{ got: [{ title: "Lugia" }], asked: [], rest: [] }]);
    expect(alongNotes(casey.id, after)).toMatchObject([{ waiting: 1 }]);
    closeAlong(casey.id, row, true);
    expect(getAlong(casey.id, show.id, after).sent).toEqual([]);
    sweepAlong(after);
    expect(count("along_lists")).toBe(1);
    sweepAlong(new Date(`${addDays(day, 3)}T05:30:00Z`));
    expect([count("along_lists"), count("along_cards")]).toEqual([0, 0]);
  });
  it("takes a handful, and each want for one friend at a time", () => {
    const ids = ["lugia", "umbreon", "espeon", "typhlosion", "feraligatr", "meganium"].map((q) => want(casey, q));
    expect(ids.length).toBeGreaterThan(MAX_ALONG);
    expect(() => sendAlong(casey.id, show.id, [], at)).toThrow("Tick");
    expect(() => sendAlong(casey.id, show.id, ids, at)).toThrow("up to 5");
    expect(() => sendAlong(casey.id, show.id, [want(sam, "lugia")], at)).toThrow("not on your want list");
    const list = sendAlong(casey.id, show.id, ids.slice(0, 2), at);
    expect(() => sendAlong(casey.id, show.id, [ids[1]], at)).toThrow("in a link you made");
    carryAlong(dee.id, show.id, codeOf(casey, list), at);
    expect(() => sendAlong(casey.id, show.id, [ids[1]], at)).toThrow("with Dee");
    quitAlong(dee.id, list);
    expect(mine()).toMatchObject({ to: "", quit: true, code: null });
    sendAlong(casey.id, show.id, [ids[1]], at);
    expect(getAlong(casey.id, show.id, at).sent).toHaveLength(1);
  });
});

describe("on the friend's walk", () => {
  it("joins only when a table lists one, says whom it is for, and goes when it sells", () => {
    const list = along("lugia"), v = vendor("V", "A1", ["Mew"]);
    expect(stops(dee)).toEqual([]);
    expect(theirs().entries).toMatchObject([{ query: "lugia", listed: false }]);
    v.list("Lugia");
    expect(items(dee)).toMatchObject([{ reason: "friend", title: "For Casey: Lugia", carried: [{ list, name: "Casey", want: "lugia", state: "look" }] }]);
    expect(items(dee)[0].ask).toContain("Casey wants “lugia”.");
    expect(pocketMine(dee.id, show.slug, at)!.stops[0].items[0]).toMatchObject({ title: "For Casey: Lugia", for: [{ list, state: "look" }] });
    expect(pocketMine(casey.id, show.slug, at)!.stops[0]?.items[0]?.for).toBeUndefined();
    sold(v, v.id.Lugia);
    expect(stops(dee)).toEqual([]);
  });
  it("follows the want: paused, changed, deleted", () => {
    vendor("V", "A1", ["Lugia", "Mew"]);
    const list = along("lugia"), [w] = listWants(casey.id);
    setWantPaused(casey.id, w.id, true);
    expect([stops(dee).length, theirs().entries.length]).toEqual([0, 0]);
    setWantPaused(casey.id, w.id, false);
    updateWant(casey.id, w.id, { query: "mew" });
    expect(items(dee).map((i) => i.title)).toEqual(["For Casey: Mew"]);
    deleteWant(casey.id, w.id);
    expect(stops(dee)).toEqual([]);
    // The next want may get the same number, and nobody was sent that one.
    want(casey, "lugia");
    expect(stops(dee)).toEqual([]);
    expect(() => tell(list, getCase(1).find((e) => e.name === "Lugia")!.show_card_id, "ask")).toThrow("not looking for this card");
  });
  it("puts their own wants first, and a card both want on one line", () => {
    vendor("V", "A1", ["Lugia", "Mew"]);
    want(dee, "mew"); want(dee, "lugia");
    along("lugia");
    const [stop, ...more] = stops(dee);
    expect(more).toEqual([]);
    expect(stop.items.map((i) => i.reason)).toEqual(["want", "want"]);
    expect(stop.items.find((i) => i.carried)).toMatchObject({ title: "Lugia" });
    expect(stop.items.find((i) => i.carried)!.ask).toContain("Casey wants it too.");
    expect(getWalk(dee.id, show.id, at).along).toMatchObject({ names: ["Casey"], stops: 0, more: 0 });
  });
  it("adds a few tables at most, the far ones after their own, and says so", () => {
    vendor("Own", "F1", ["Mew"]);
    want(dee, "mew");
    for (const [i, b] of ["A12", "A10", "B12", "B8", "C12", "C8", "A6"].entries()) vendor(`V${i}`, b, ["Lugia"]);
    along("lugia");
    const walk = getWalk(dee.id, show.id, at);
    expect(walk.stops).toHaveLength(1 + MAX_ONLY_FOR);
    expect(walk.stops[0].booth).toBe("F1");
    expect(walk.along).toEqual({ names: ["Casey"], only: ["Casey"], stops: 5, late: true, more: 2 });
    expect(forFriendsLine(walk.along!, walk.total)).toBe("5 of your 6 stops are there for Casey, after your own. 2 more tables have a card for them: they come in as you finish these.");
    const far = walk.stops.at(-1)!.show_vendor_id;
    finishStop(dee.id, show.id, far, at);
    expect(getWalk(dee.id, show.id, at)).toMatchObject({ along: { stops: 5, more: 1 } });
  });
  it("does not hand a table with a card for a friend at home to somebody else in the hall", () => {
    const a = vendor("V", "A1", ["Lugia"]), b = vendor("W", "F9", ["Mew"]);
    want(sam, "lugia"); want(sam, "mew");
    along("lugia");
    startHunt(dee.id, show.id, { name: "Dee", wants: [] }, at);
    joinHunt(sam.id, show.id, getHunt(dee.id, show.id, at)!.code!, { name: "Sam", wants: listWants(sam.id).map((w) => w.id) }, at);
    expect(stops(dee).map((s) => s.show_vendor_id)).toContain(a.at);
    expect(items(dee).find((i) => i.carried)!.title).toContain("Casey");
    expect([...stops(dee), ...stops(sam)].map((s) => s.show_vendor_id)).toContain(b.at);
  });
  it("leaves their own cards and those of others alone", () => {
    const list = along("lugia");
    registerForShow(dee.id, show.id, "C3");
    addCardsToCase(dee.id, show.id, saveImport(dee.id, "generic", [imported({ name: "Lugia" })]).cardIds, "on_floor");
    const own = getCase(getRegistration(dee.id, show.id)!.id)[0].show_card_id;
    expect(stops(dee)).toEqual([]);
    expect(() => tell(list, own, "ask")).toThrow("not looking for this card");
    const v = vendor("V", "A1", ["Mew"]);
    expect(() => tell(list, v.id.Mew, "got")).toThrow("not looking for this card");
    expect(() => tellAlong(sam.id, { list, card: v.id.Mew, row: 0, says: "got" }, at)).toThrow("taken this list back");
  });
});

describe("at the table", () => {
  let v: ReturnType<typeof vendor>, list: number;
  beforeEach(() => { v = vendor("Vaultson", "A1", ["Lugia"]); list = along("lugia"); });
  const ask = () => { tell(list, v.id.Lugia, "ask"); return mine().asked[0].id; };

  it("asks once with one alert, without the booth, and brings the answer", () => {
    const before = alongNews(dee.id, show.id), row = ask();
    tell(list, v.id.Lugia, "ask");
    expect(alerts(casey)).toHaveLength(1);
    expect(alerts(casey)[0]).toMatchObject({ text: "Dee found Lugia at Big Show and has it in front of them. Do you want it?", href: `/shows/${show.slug}/along#q${row}` });
    expect(JSON.stringify(alerts(casey))).not.toMatch(/Vaultson|A1/);
    expect(carried(dee)).toMatchObject([{ state: "asked", row }]);
    expect(alongNotes(casey.id, at)).toMatchObject([{ to: "Dee", waiting: 1 }]);
    const asked = alongNews(dee.id, show.id);
    expect(asked).not.toBe(before);
    answerAlong(casey.id, row, "call", at);
    expect(alongNews(dee.id, show.id)).not.toBe(asked);
    expect(carried(dee)).toMatchObject([{ state: "call" }]);
    expect(mine()).toMatchObject({ asked: [], rest: [{ state: "call" }] });
    // Asked, taken back and asked again: no second alert, and nobody else is told anything.
    tell(list, v.id.Lugia, "undo");
    ask();
    expect([alerts(casey).length, alerts(dee).length]).toEqual([1, 0]);
  });
  it("takes the first of two answers given at once", () => {
    const row = ask();
    answerAlong(casey.id, row, "yes", at);
    answerAlong(casey.id, row, "yes", at);
    expect(() => answerAlong(casey.id, row, "no", at)).toThrow("answered that already: yes");
    answerAlong(casey.id, row, "", at);
    answerAlong(casey.id, row, "no", at);
    expect(carried(dee)).toMatchObject([{ state: "declined" }]);
    expect(() => answerAlong(sam.id, row, "yes", at)).toThrow("not asking");
  });
  it("lets neither answer cross the other's tap", () => {
    const row = ask();
    // The friend buys it while the answer is on its way.
    tell(list, v.id.Lugia, "got", row);
    expect(() => answerAlong(casey.id, row, "no", at)).toThrow("Dee has just got it");
    tell(list, v.id.Lugia, "undo", row);
    answerAlong(casey.id, row, "no", at);
    expect(() => tell(list, v.id.Lugia, "got", row)).toThrow("just said: no, thanks");
    tell(list, v.id.Lugia, "no", row);
    expect(() => answerAlong(casey.id, row, "", at)).toThrow("let this one go");
  });
  it("says so when the card sells between question and answer", () => {
    const row = ask();
    sold(v, v.id.Lugia);
    expect(mine().asked).toMatchObject([{ id: row, gone: true }]);
    expect(() => answerAlong(casey.id, row, "yes", at)).toThrow("just been marked sold");
    // It may have been sold to the friend.
    expect(carried(dee)).toMatchObject([{ state: "asked", gone: true }]);
    tell(list, v.id.Lugia, "got", row);
    expect(mine().got).toMatchObject([{ title: "Lugia" }]);
  });
  it("tells the friend when the want is paused or deleted with a question open", () => {
    ask();
    const [w] = listWants(casey.id);
    setWantPaused(casey.id, w.id, true);
    expect(carried(dee)).toMatchObject([{ state: "off" }]);
    expect(mine().asked).toEqual([]);
    setWantPaused(casey.id, w.id, false);
    deleteWant(casey.id, w.id);
    expect(carried(dee)).toMatchObject([{ state: "off", want: "" }]);
  });
  it("ends the want only when whoever wrote it says so", () => {
    tell(list, v.id.Lugia, "got");
    expect(listWants(casey.id)).toHaveLength(1);
    expect(alerts(casey)).toEqual([]);
    const { id } = mine().got[0];
    // One is enough: no other table is looked at until they say otherwise.
    const w = vendor("W", "A3", ["Lugia"]);
    finishStop(dee.id, show.id, v.at, at);
    expect(stops(dee)).toEqual([]);
    closeAlong(casey.id, id, false);
    expect(stops(dee).map((s) => s.show_vendor_id)).toEqual([w.at]);
    expect(() => tell(list, v.id.Lugia, "undo", id)).toThrow("has seen");
    tell(list, w.id.Lugia, "got");
    expect(() => closeAlong(dee.id, mine().got[0].id, true)).toThrow();
    closeAlong(casey.id, mine().got[0].id, true);
    expect(listWants(casey.id)).toEqual([]);
    expect(mine()).toMatchObject({ got: [], entries: [] });
  });
  it("keeps what they got when the card leaves the case", () => {
    tell(list, v.id.Lugia, "got");
    removeFromCase(v.user.id, v.id.Lugia);
    expect(mine().got).toMatchObject([{ title: "Lugia", entry: null }]);
    closeAlong(casey.id, mine().got[0].id, true);
    expect(listWants(casey.id)).toEqual([]);
  });
  it("brings a finished table back with an answer, and a no does not", () => {
    const row = ask();
    db().prepare("UPDATE along_cards SET said_at = '2020', asked_at = '2020'").run();
    finishStop(dee.id, show.id, v.at, at);
    expect(stops(dee)).toEqual([]);
    db().prepare("UPDATE walk_cards SET done_at = '2020-01-01T00:00:00.000Z' WHERE user_id = ?").run(dee.id);
    answerAlong(casey.id, row, "no", at);
    expect(carried(dee)).toEqual([]);
    answerAlong(casey.id, row, "", at);
    answerAlong(casey.id, row, "yes", at);
    expect(carried(dee)).toMatchObject([{ state: "yes" }]);
  });
  it("waits for the first day of the show", () => {
    const early = new Date(`${addDays(day, -1)}T16:00:00Z`);
    expect(getWalk(dee.id, show.id, early).stops).toHaveLength(1);
    expect(() => tellAlong(dee.id, { list, card: v.id.Lugia, row: 0, says: "ask" }, early)).toThrow("not started");
  });
});

describe("when one of them goes", () => {
  let v: ReturnType<typeof vendor>, list: number;
  beforeEach(() => { v = vendor("V", "A1", ["Lugia", "Mew"]); list = along("lugia", "mew"); tell(list, v.id.Lugia, "ask"); tell(list, v.id.Mew, "got"); });

  it("takes the cards off the walk when it is taken back, or the sender's account is deleted", () => {
    takeBackAlong(casey.id, list);
    expect([stops(dee).length, count("along_cards")]).toEqual([0, 0]);
    expect(() => tell(list, v.id.Lugia, "got")).toThrow("taken this list back");
    const again = sendAlong(casey.id, show.id, listWants(casey.id).map((w) => w.id), at);
    carryAlong(dee.id, show.id, codeOf(casey, again), at);
    deleteAccount(casey.id, PASSWORD);
    expect([count("along_lists"), count("along_cards"), stops(dee).length]).toEqual([0, 0, 0]);
  });
  it("leaves no name when the friend's account is deleted, blocked, or changes their mind", () => {
    const seen = () => ({ ...mine(), id: 0, got: mine().got.map((c) => c.title), rest: mine().rest.length });
    db().exec("SAVEPOINT a");
    quitAlong(dee.id, list);
    const quit = seen();
    expect(quit).toMatchObject({ to: "", quit: true, code: null, asked: [], got: ["Mew"], rest: 0 });
    db().exec("ROLLBACK TO a");
    blockPerson(dee.id, casey.id);
    expect(seen()).toEqual(quit);
    db().exec("ROLLBACK TO a; RELEASE a");
    deleteAccount(dee.id, PASSWORD);
    expect(seen()).toEqual(quit);
    expect(JSON.stringify(db().prepare("SELECT * FROM along_lists").all())).not.toMatch(/Dee/);
  });
  it("ends with a block by the sender too", () => {
    blockPerson(casey.id, dee.id);
    expect([count("along_lists"), stops(dee).length]).toEqual([0, 0]);
  });
});

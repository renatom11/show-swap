import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  MAX_WANTS, addCardsToCase, boughtAt, buyIt, createShow, createWant, createWants, getCase, getRegistration, getWalk, plainWants, pocketMine, registerForShow, saveImport,
  setWantPaused, unbuyIt, updateWant, wantAnother, wantLines, wantsLeft, wantsMet,
} from ".";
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

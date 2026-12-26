import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bring, buy, copiedNow, emptyBook, inMyCards, isSold, paid, paidWords, setStack, tell, type Asked, type Book } from "@/lib/told/told";
import { dropSale, goesTo, noteRound, noteSold, notSold, undoRound, writeGot } from "./Got";
import { changeTold, dropToldOfOthers, forgetShow, forgetTold, notCopied, readTold, watchTold } from "./kept";

let full = false;
/** With its entries as properties, as in a browser: Object.keys(localStorage) lists them. */
function fakeStorage(): Storage {
  const s = Object.create({
    getItem(this: Record<string, string>, k: string) { return Object.hasOwn(this, k) ? this[k] : null; },
    setItem(this: Record<string, string>, k: string, v: string) { if (full) throw new Error("QuotaExceededError"); this[k] = v; },
    removeItem(this: Record<string, string>, k: string) { delete this[k]; },
  });
  return s as Storage;
}
const asked = (id: number): Asked => ({ id, key: `k${id}#raw`, name: `Card ${id}`, line: "", label: "Near Mint", v: 7, vendor: "V", booth: "B07" });
let n = 0;
const write = (id: number, dollars: number, at = 1_000_000 + ++n) => (b: Book) => tell({ ...b, show: "S" }, asked(id), { said: "number", cents: dollars * 100, mood: "", more: false, words: "" }, `n${++n}`, at);
const cents = (who: number, slug = "s") => readTold(who, slug).notes.map((x) => x.cents / 100);

beforeEach(() => { full = false; vi.stubGlobal("localStorage", fakeStorage()); });
afterEach(() => { forgetTold(); vi.unstubAllGlobals(); });

it("keeps the money they brought before there is anything else, after signing in again", () => {
  changeTold(1, "s", (b) => bring(b, 1500_00));
  expect(readTold(1, "s").brought).toBe(1500_00);
  changeTold(1, "s", (b) => bring(b, 0));
  expect(Object.keys(localStorage)).toEqual([]);
});
describe("sold again", () => {
  const TAP = "tap000000001x", OPEN = ["s"], w = { tap: TAP, slug: "s" }, has = (slug = "s") => readTold(1, slug);
  beforeEach(() => { changeTold(1, "s", (b) => bring(buy(b, asked(1), { cents: 250_00 }, TAP, 5), 1800_00)); });
  it("asks only about a purchase on this phone, and Undo takes the amount away too", () => {
    expect([noteSold(1, { ...w, tap: "tap000000002x" }, 1), noteSold(2, w, 1)]).toEqual([null, null]);
    const at = noteSold(1, w, 1)!;
    expect(paidWords(has())).toBe("1 bought, $250 paid, $1,550 left");
    writeGot(1, w, at, 350_00, OPEN);
    expect(paidWords(has())).toBe("1 bought, $250 paid · 1 sold, $350 got · $1,900 left");
    dropSale(1, { ...w, at });
    expect(paidWords(has())).toBe("1 bought, $250 paid, $1,550 left");
    writeGot(1, w, noteSold(1, w, 1)!, 350_00, OPEN); notSold(1, w, 0);
    expect(has().bought[0].sold).toBeUndefined();
  });
  it("goes to the show that is open today, and changes no money when there is none", () => {
    changeTold(1, "t", (b) => bring(b, 100_00));
    const at = noteSold(1, w, 1)!, words = () => [paidWords(has()), paidWords(has("t"))], before = ["1 bought, $250 paid, $1,550 left", "$100 to spend"];
    writeGot(1, w, at, 350_00, []);
    expect(words()).toEqual(before);
    writeGot(1, w, at, 0, []); writeGot(1, w, at, 350_00, ["t"]);
    expect(words()).toEqual([before[0], "1 sold, $350 got · $450 left"]);
    // Put right the day after: the same show's money.
    writeGot(1, w, at, 300_00, []);
    expect(words()[1]).toBe("1 sold, $300 got · $400 left");
    dropSale(1, { ...w, at });
    expect(words()).toEqual(before);
    expect([goesTo(1, "s", ["t", "s"]), goesTo(1, "x", ["x"]), goesTo(1, "x", ["y"])]).toEqual([".", ".", ""]);
  });
});
describe("sold on the round", () => {
  const TAP = "tap000000001x", things = (...cards: (number | null)[]) => cards.map((card) => ({ card, n: 1, name: `Card ${card}` })), book = (slug = "s") => readTold(1, slug);
  beforeEach(() => { changeTold(1, "s", (b) => inMyCards(bring(buy(b, asked(1), { cents: 250_00 }, TAP, 5), 1800_00), TAP, 77)); });
  it("asks nothing where no card of the stack is noted as bought on this phone", () => {
    const before = book();
    noteRound(1, "s", "S", 9, things(5, null));
    expect(book()).toEqual(before);
    noteRound(2, "s", "S", 9, things(77));
    expect(readTold(2, "s")).toEqual(emptyBook());
  });
  it("puts one card beside what was paid, a stack under one amount, and Undo takes either away", () => {
    noteRound(1, "s", "S", 9, things(77));
    writeGot(1, { tap: TAP, slug: "s" }, 9, 350_00, ["s"]);
    expect([paidWords(book()), book().stacks]).toEqual(["1 bought, $250 paid · 1 sold, $350 got · $1,900 left", []]);
    undoRound(1, "s", 9);
    noteRound(1, "s", "S", 10, things(77, 5, null));
    changeTold(1, "s", (b) => setStack(b, 10, 400_00));
    expect(paidWords(book())).toBe("1 bought, $250 paid · 3 sold, $400 got · $1,950 left");
    undoRound(1, "s", 9);
    expect(book().stacks).toHaveLength(1);
    undoRound(1, "s", 10);
    expect(paidWords(book())).toBe("1 bought, $250 paid, $1,550 left");
  });
  it("knows a bought card as sold, alone or in a stack, until Undo", () => {
    const sold = () => isSold(book(), TAP);
    for (const cards of [[77], [77, 5, null]]) {
      noteRound(1, "s", "S", 9, things(...cards));
      expect(sold()).toBe(true);
      undoRound(1, "s", 9);
      expect(sold()).toBe(false);
    }
    noteRound(1, "s", "S", 9, things(77, 5));
    expect([book().stacks[0].b, isSold(book(), "tap000000002x")]).toEqual([[TAP], false]);
  });
  it("counts at the show of the round, also for a card out of another notebook", () => {
    changeTold(1, "t", (b) => bring(b, 100_00));
    noteRound(1, "t", "T", 9, things(77)); changeTold(1, "t", (b) => setStack(b, 9, 350_00));
    expect([paidWords(book("t")), paidWords(book())]).toEqual(["1 sold, $350 got · $450 left", "1 bought, $250 paid, $1,550 left"]);
  });
});
describe("whose it is", () => {
  it("is kept per person and show", () => {
    expect(changeTold(1, "s", write(1, 400))).toBe(true);
    changeTold(1, "t", write(1, 5));
    expect([cents(1), cents(1, "t"), cents(2), cents(0)]).toEqual([[400], [5], [], []]);
  });
  it("goes when somebody else signs in, and is out of sight but there after signing out, or when the session ran out", () => {
    changeTold(1, "s", write(1, 400));
    dropToldOfOthers(null);
    expect(cents(0)).toEqual([]);
    dropToldOfOthers(1);
    expect(cents(1)).toEqual([400]);
    dropToldOfOthers(2);
    expect([cents(1), cents(2)]).toEqual([[], []]);
    expect(Object.keys(localStorage)).toEqual([]);
  });
  it("comes along when they sign in, next to what the account had", () => {
    changeTold(1, "s", write(1, 400));
    changeTold(0, "s", write(2, 90));
    dropToldOfOthers(1);
    expect(cents(1)).toEqual([90, 400]);
    expect(cents(0)).toEqual([]);
  });
  it("goes with a deleted account, and one show at a time when they clear it", () => {
    changeTold(1, "s", write(1, 400)); changeTold(1, "t", write(1, 5));
    forgetShow(1, "s");
    expect([cents(1), cents(1, "t")]).toEqual([[], [5]]);
    localStorage.setItem("showswap:other", "1");
    forgetTold();
    expect(Object.keys(localStorage)).toEqual(["showswap:other"]);
  });
});

describe("an unlucky or hostile phone", () => {
  it("one broken entry does not keep somebody else's numbers there", () => {
    localStorage.setItem("showswap:told:0:a", "{broken");
    changeTold(1, "s", write(1, 400));
    dropToldOfOthers(2);
    expect(Object.keys(localStorage)).toEqual([]);
  });
  it("what could not be stored goes with its owner too", () => {
    full = true;
    changeTold(1, "s", write(1, 400));
    dropToldOfOthers(2);
    expect(cents(1)).toEqual([]);
  });
  it("a page that comes back out of the browser's memory looks again", () => {
    const heard = new Map<string, () => void>();
    vi.stubGlobal("window", { addEventListener: (n: string, f: () => void) => void heard.set(n, f), removeEventListener: () => {} });
    const look = vi.fn(), stop = watchTold(look);
    heard.get("pageshow")!();
    expect(look).toHaveBeenCalled();
    stop();
  });
});

describe("the phone", () => {
  it("that is full or blocked keeps it as long as the page, and says so", () => {
    changeTold(1, "s", write(1, 400));
    full = true;
    expect(changeTold(1, "s", write(2, 90))).toBe(false);
    expect(cents(1)).toEqual([90, 400]);
    full = false;
    expect(changeTold(1, "s", write(3, 20))).toBe(true);
    expect(JSON.parse(localStorage.getItem("showswap:told:1:s")!).notes).toHaveLength(3);
    vi.stubGlobal("localStorage", new Proxy({}, { get() { throw new Error("blocked"); }, ownKeys() { throw new Error("blocked"); } }));
    expect(changeTold(1, "x", write(1, 4))).toBe(false);
    expect(cents(1, "x")).toEqual([4]);
    expect(() => { dropToldOfOthers(2); forgetTold(); }).not.toThrow();
  });
  it("with two tabs loses nothing", () => {
    changeTold(1, "s", write(1, 400));
    // The other tab wrote in the meantime.
    const other = tell(JSON.parse(localStorage.getItem("showswap:told:1:s")!) as Book, asked(2), { said: "offer", cents: 0, mood: "", more: false, words: "" }, "other", 2_000_000);
    localStorage.setItem("showswap:told:1:s", JSON.stringify(other));
    changeTold(1, "s", write(3, 20, 3_000_000));
    expect(readTold(1, "s").notes.map((x) => x.id)).toEqual([3, 2, 1]);
  });
  it("shrugs at what is not ours", () => {
    for (const bad of ["{broken", "7", "null", '{"notes":[{"cents":1}]}']) { localStorage.setItem("showswap:told:1:s", bad); expect(readTold(1, "s").notes).toEqual([]); }
    expect(readTold(1, "none")).toEqual(emptyBook());
  });
  it("lets the oldest show go after twenty", () => {
    for (let i = 1; i <= 22; i++) changeTold(1, `show-${i}`, write(1, i, 1_000_000 + i));
    expect(Object.keys(localStorage)).toHaveLength(20);
    expect([cents(1, "show-2"), cents(1, "show-3"), cents(1, "show-22")]).toEqual([[], [3], [22]]);
  });
});

it("knows how many amounts are on this phone and nowhere else", () => {
  const bought = (id: number, dollars: number) => (b: Book) => buy(b, asked(id), { cents: dollars * 100 }, `tap000000000${id}`, 1_000_000 + id);
  changeTold(1, "s", write(1, 400)); changeTold(1, "s", (b) => bring(b, 500));
  // Told, not paid; and one without an amount.
  changeTold(1, "s", bought(2, 0)); expect(notCopied()).toBeNull();
  changeTold(1, "s", bought(3, 20)); changeTold(1, "s", bought(4, 30)); changeTold(1, "t", bought(5, 5));
  expect(notCopied()).toEqual({ count: 3, slug: "t" });
  changeTold(1, "t", copiedNow); changeTold(1, "s", copiedNow); expect(notCopied()).toBeNull();
  // Another amount after that is on this phone alone again.
  changeTold(1, "s", (b) => paid(b, "tap0000000004", 35_00)); expect(notCopied()).toEqual({ count: 1, slug: "s" });
  forgetTold(); expect(notCopied()).toBeNull();
});

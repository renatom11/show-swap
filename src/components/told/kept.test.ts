import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bring, buy, copiedNow, emptyBook, paid, tell, type Asked, type Book } from "@/lib/told/told";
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

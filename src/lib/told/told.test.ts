import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLOSING_MIN, MAX_NOTES, MAX_WORDS, cardsOf, cleanBook, correct, emptyBook, forCard, heard, isFor, isOld, keyFor, merge, nextStep, notAsked, parseMoney, pick, press, pressAll, putBack, remove, rowsOf, saidWords, setDone, shown,
  stepFor, tell, termsOf, typedFrom, type Answer, type Asked, type Book, type Copy,
} from "./told";
import * as empty from "./empty";
import * as T from "./told";

const MIN = 60_000, HOUR = 60 * MIN, TZ = "America/Detroit";
const NOW = Date.parse("2026-12-20T20:00:00Z"); // 3 PM in Detroit
const asked = (id: number, more: Partial<Asked> = {}): Asked => ({ id, key: "zard|1st#slab", name: "Charizard", line: "Base Set · #4/102", label: "PSA 9", v: id * 10, vendor: `Vendor ${id}`, booth: `B0${id}`, ...more });
const answer = (dollars: number, more: Partial<Answer> = {}): Answer => ({ said: "number", cents: dollars * 100, mood: "", more: false, words: "", ...more });
const copy = (id: number, more: Partial<Copy> = {}): Copy => ({ id, key: "zard|1st#slab", label: "PSA 9", v: id * 10, vendor: `Vendor ${id}`, booth: `B0${id}`, status: "available", location: "on_floor", ...more });
let n = 0;
const say = (b: Book, a: Asked, x: Answer, at = NOW) => tell(b, a, x, `n${++n}`, at);
const start = () => emptyBook("Motor City", TZ, "2026-12-21");

describe("a number", () => {
  it("is read as people write it", () => {
    for (const [text, cents] of [["1200", 120000], ["1,200", 120000], ["$1,200", 120000], ["12.50", 1250], ["12,50", 1250], ["1,234,567.8", 123456780], [".5", 50], ["1.5k", 150000], ["2K", 200000], ["400 ", 40000]] as const) expect(parseMoney(text), text).toBe(cents);
  });
  it("is not guessed at", () => {
    for (const text of ["", "0", "0.00", "abc", "1,20,0", "1.200", "-5", "12.345", "10000000", "1e5", "380 or 400", "9999999k"]) expect(parseMoney(text), text).toBeNull();
  });
  it("grows key by key, with a point, two places and a cap", () => {
    const keys = (s: string) => [...s].reduce(press, "");
    expect(keys("400")).toBe("400");
    expect(keys("007")).toBe("7");
    expect(keys("12.505")).toBe("12.50");
    expect(keys(".5")).toBe("0.5");
    expect(keys("1.2.3")).toBe("1.23");
    expect(keys("40<5")).toBe("45");
    expect(keys("<")).toBe("");
    expect(keys("123456789")).toBe("1234567");
    expect(pressAll("$1,200x")).toBe("1200");
    expect([shown("1200"), shown("1234567.5"), shown("12."), shown("")]).toEqual(["1,200", "1,234,567.5", "12.", ""]);
    for (const c of [40000, 1250, 1205]) expect(parseMoney(typedFrom(c))).toBe(c);
  });
});

describe("writing down", () => {
  it("keeps one answer a table for a copy, and one more for taking several", () => {
    let b = say(start(), asked(1), answer(400, { mood: "firm" }), NOW - HOUR);
    b = say(b, asked(1), answer(380, { more: true }), NOW - 59 * MIN);
    expect(b.notes.map((x) => [x.cents, x.more])).toEqual([[38000, true], [40000, false]]);
    b = say(b, asked(1), answer(350), NOW);
    expect(b.notes.map((x) => [x.cents, x.more])).toEqual([[35000, false], [38000, true]]);
    expect(b.notes[0].was).toEqual({ said: "number", cents: 40000, at: NOW - HOUR });
  });
  it("takes a second number right after the first for a slip", () => {
    const b = say(say(start(), asked(1), answer(4000)), asked(1), answer(400), NOW + 20_000);
    expect(b.notes).toHaveLength(1);
    expect(b.notes[0].was).toBeUndefined();
  });
  it("puts a note right without changing when it was said", () => {
    let b = say(start(), asked(1), answer(400), NOW - HOUR);
    b = correct(b, b.notes[0].n, answer(450, { words: "with the old label" }));
    expect(b.notes[0]).toMatchObject({ cents: 45000, at: NOW - HOUR, words: "with the old label" });
    expect(correct(b, "nobody", answer(1))).toBe(b);
  });
  it("can be deleted and put back", () => {
    const b = say(start(), asked(1), answer(400)), [note] = b.notes, gone = remove(b, note.n);
    expect(gone.notes).toEqual([]);
    expect(putBack(gone, note).notes).toEqual([note]);
    expect(putBack(b, note)).toBe(b);
  });
  it("cleans typed words and caps them, and the whole list", () => {
    const b = say(start(), asked(1), answer(1, { words: ` with\u202e the\nbox ${"x".repeat(200)}` }));
    expect(b.notes[0].words.startsWith("with the box x")).toBe(true);
    expect(b.notes[0].words.length).toBe(MAX_WORDS);
    let many = start();
    for (let i = 1; i <= MAX_NOTES + 5; i++) many = say(many, asked(i), answer(i), NOW + i);
    expect(many.notes).toHaveLength(MAX_NOTES);
    expect(many.notes.at(-1)!.id).toBe(6);
  });
  it("throws away what is not ours", () => {
    expect(cleanBook(null)).toBeNull();
    expect(cleanBook({ notes: "x" })).toBeNull();
    const good = say(start(), asked(1), answer(5)).notes[0];
    const b = cleanBook({ notes: [good, { ...good, cents: -4 }, { ...good, cents: 1e12 }, { ...good, said: "maybe" }, { ...good, at: "now" }, 7, null], picks: { x: "gone" }, done: ["other", 3] })!;
    expect(b.notes).toEqual([good]);
    expect(b.picks).toEqual({});
    expect(b.done).toEqual([]);
  });
  it("joins what was written before signing in", () => {
    const early = say(start(), asked(1), answer(300), NOW), have = say(say(start(), asked(1), answer(400), NOW - HOUR), asked(2), answer(500), NOW - HOUR);
    expect(merge(have, early).notes.map((x) => x.cents)).toEqual([30000, 50000]);
    expect(merge(early, have).notes.map((x) => x.cents)).toEqual([30000, 50000]);
    expect(merge(have, have)).toEqual(have);
  });
});

describe("which copy it was", () => {
  it("is not another card that got the same number later, nor one at another table", () => {
    const [note] = say(start(), asked(1), answer(400)).notes;
    expect(isFor(note, asked(1))).toBe(true);
    expect(isFor(note, asked(1, { key: "zard|unl#slab" }))).toBe(true); // the vendor put the printing right
    expect(isFor(note, asked(1, { key: "mew#raw", name: "Mew" }))).toBe(false);
    expect(isFor(note, asked(1, { v: 99 }))).toBe(false); // it changed hands
  });
  it("is shown apart from the same card without a slab", () => {
    let b = say(start(), asked(1), answer(400));
    b = say(b, asked(2, { key: "zard|1st#raw", label: "Near Mint" }), answer(90));
    b = say(b, asked(3, { key: keyFor(null, 3, "Odd card") }), answer(9));
    const { same, other } = forCard(b, "zard|1st#slab");
    expect(same.map((x) => x.label)).toEqual(["PSA 9"]);
    expect(other.map((x) => x.label)).toEqual(["Near Mint"]);
    expect(forCard(b, "=3:odd card")).toMatchObject({ same: [{ id: 3 }], other: [] });
    expect(cardsOf(b)).toHaveLength(3);
  });
  it("says what became of it, without guessing", () => {
    let b = start();
    for (const id of [1, 2, 3, 4, 5, 6]) b = say(b, asked(id), answer(id));
    const now = (copies: Copy[] | null) => Object.fromEntries(rowsOf(b.notes, copies).map((r) => [r.note.id, r.now]));
    expect(now(null)[1]).toBe("");
    expect(now([copy(1), copy(2, { status: "reserved" }), copy(3, { status: "sold" }), copy(4, { location: "off_site" }), copy(5, { status: "reserved", yours: true })])).toEqual({ 1: "there", 2: "held", 3: "sold", 4: "home", 5: "yours", 6: "left" });
  });
  it("follows a vendor who moved, and a card that was listed again under another number", () => {
    const b = say(start(), asked(1), answer(400));
    expect(rowsOf(b.notes, [copy(1, { booth: "D02" })])[0]).toMatchObject({ now: "there", booth: "D02" });
    expect(rowsOf(b.notes, [copy(77, { v: 10 })])[0].now).toBe("there");
    // Two that could be it, another grade, another table: no guess.
    expect(rowsOf(b.notes, [copy(77, { v: 10 }), copy(78, { v: 10 })])[0].now).toBe("left");
    expect(rowsOf(b.notes, [copy(77, { v: 10, label: "PSA 8" })])[0].now).toBe("left");
    expect(rowsOf(b.notes, [copy(77)])[0].now).toBe("left");
  });
});

describe("how long ago", () => {
  it("goes by the day at the show", () => {
    expect(heard(NOW - 20_000, NOW, TZ)).toBe("just now");
    expect(heard(NOW - 3 * HOUR, NOW, TZ)).toBe("3 hours ago");
    expect(heard(NOW + HOUR, NOW, TZ)).toBe("just now"); // a clock that was put back
    expect(heard(NOW - 22 * HOUR, NOW, TZ)).toBe("yesterday, 5:00 PM");
    expect(heard(NOW - 15 * HOUR, NOW, "Asia/Tokyo")).toBe("yesterday, 2:00 PM");
    expect(heard(Date.parse("2025-12-01T17:05:00Z"), NOW, TZ)).toBe("Dec 1, 2025, 12:05 PM");
    expect([isOld(NOW - HOUR, NOW, TZ), isOld(NOW - 3 * HOUR, NOW, TZ), isOld(NOW - 16 * HOUR, NOW, TZ)]).toEqual([false, true, true]);
  });
});

describe("before you decide", () => {
  const KEY = "zard|1st#slab", o = { now: NOW, left: null };
  const heard2 = () => say(say(start(), asked(1), answer(400), NOW - 3 * HOUR), asked(2), answer(380), NOW - MIN);
  it("first the tables that were not asked, but never their own, a held one, or one more copy at the same table", () => {
    const copies = [copy(1), copy(2), copy(3), copy(4, { status: "reserved" }), copy(5, { location: "off_site" }), copy(6), copy(7, { v: 10 }), copy(8, { key: "zard|1st#raw" }), copy(9, { intent: "pc" })];
    expect(notAsked(heard2().notes, copies, KEY, [60]).map((c) => c.id)).toEqual([3]);
    expect(stepFor(heard2(), KEY, copies, { ...o, not: [60] })).toMatchObject({ kind: "ask", copies: [{ id: 3 }], lost: null });
  });
  it("then a choice, which is theirs: no order by number", () => {
    const step = stepFor(heard2(), KEY, [copy(1), copy(2)], o);
    expect(step).toMatchObject({ kind: "choose", closing: false });
    expect(step?.kind === "choose" && step.rows.map((r) => r.note.id)).toEqual([2, 1]);
  });
  it("nobody is sent to one more table when the doors are about to close", () => {
    expect(stepFor(heard2(), KEY, [copy(1), copy(2), copy(3)], { now: NOW, left: CLOSING_MIN })).toMatchObject({ kind: "choose", closing: true });
    expect(stepFor(heard2(), KEY, [copy(3)], { now: NOW, left: CLOSING_MIN })?.kind).toBe("ask");
  });
  it("then the way back to the one they chose, and to ask again when it is old", () => {
    const b = heard2(), old = pick(b, KEY, b.notes[1].n);
    expect(stepFor(old, KEY, [copy(1), copy(2), copy(3)], o)).toMatchObject({ kind: "back", again: true, row: { note: { id: 1 } } });
    expect(stepFor(old, KEY, [copy(1)], o)).not.toHaveProperty("only");
    expect(stepFor(pick(b, KEY, b.notes[0].n), KEY, [copy(1), copy(2)], o)).toMatchObject({ kind: "back", again: false, row: { note: { id: 2 } } });
    expect(stepFor(pick(old, KEY, null), KEY, [copy(1), copy(2)], o)?.kind).toBe("choose");
    // A new number of that table is still the choice.
    expect(stepFor(say(old, asked(1), answer(390)), KEY, [copy(1), copy(2)], o)).toMatchObject({ kind: "back", again: false });
  });
  it("says so when the chosen one is gone", () => {
    const b = heard2(), chosen = pick(b, KEY, b.notes[1].n);
    expect(stepFor(chosen, KEY, [copy(1, { status: "sold" }), copy(3)], o)).toMatchObject({ kind: "ask", lost: { now: "sold" } });
    expect(stepFor(chosen, KEY, [copy(1, { status: "sold" })], o)).toMatchObject({ kind: "lost" });
    expect(stepFor(b, KEY, [], o)).toBeNull();
  });
  it("one table alone is the way back", () => expect(stepFor(say(start(), asked(1), answer(4)), KEY, [copy(1)], o)?.kind).toBe("back"));
  it("is one step for the whole notebook, and none for a card they are done with", () => {
    const b = say(heard2(), asked(5, { key: "mew#raw", name: "Mew" }), answer(20)), of = (key: string) => (key === KEY ? [copy(1), copy(2)] : [copy(5, { key: "mew#raw" })]);
    expect(nextStep(b, of, o)).toMatchObject({ key: KEY, step: { kind: "choose" } });
    expect(nextStep(setDone(b, KEY, true), of, o)).toMatchObject({ key: "mew#raw", step: { kind: "back", only: true } });
    expect(nextStep(pick(b, KEY, b.notes.find((x) => x.id === 1)!.n), of, o)).toMatchObject({ key: KEY });
    expect(nextStep(setDone(b, "mew#raw", true), of, o)).toMatchObject({ key: KEY, step: { kind: "choose" } });
    // Asking again brings it back.
    expect(say(setDone(b, "mew#raw", true), asked(5, { key: "mew#raw", name: "Mew" }), answer(25)).done).toEqual([]);
  });
});

it("says it in plain words", () => {
  expect([saidWords({ said: "number", cents: 125000 }), saidWords({ said: "offer", cents: 0 }), saidWords({ said: "none", cents: 0 })]).toEqual(["$1,250", "They ask what you would pay", "They did not say"]);
  expect(termsOf({ mood: "firm", more: true, lot: 3 })).toBe("will not go lower, only if you buy more than one, for the lot of 3");
  expect(termsOf({ mood: "", more: false })).toBe("");
});

it("draws the same on the server, which has an empty notebook and a small stand-in for all this", () => {
  const b = start();
  expect(empty.emptyBook(b.show, b.tz, b.ends)).toEqual(b);
  for (const [key, id, name] of [["zard|1st#slab", 1, "Charizard"], [null, 7, " Mew "]] as const) expect(empty.keyFor(key, id, name)).toBe(keyFor(key, id, name));
  expect(empty.forCard()).toEqual(forCard(b, "zard|1st#slab"));
  expect(empty.rowsOf()).toEqual(rowsOf([], [copy(1)]));
});

it("has every name in that stand-in that a file on the server takes from here: the Cloudflare build stops without", () => {
  // Those that next.config.ts keeps on the phone.
  const phone = ["Pad", "Notebook", "ToldRow", "BoughtList"].map((f) => join("src/components/told", `${f}.tsx`)), missing: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !e.name.includes(".test.") && !phone.includes(p))
        for (const m of readFileSync(p, "utf8").matchAll(/import \{([^}]*)\} from "@\/lib\/told\/told"/g))
          for (const n of m[1].split(",").map((x) => x.trim())) if (n && !n.startsWith("type ") && !(n.split(" ")[0] in empty)) missing.push(`${p}: ${n}`);
    }
  };
  walk("src");
  expect(missing).toEqual([]);
});

describe("what somebody else put in the storage", () => {
  const note = say(start(), asked(1), answer(400), NOW).notes[0];
  it("never stops the page: times and places that are none, thousands of entries, names from Object", () => {
    const b = cleanBook({ show: 7, tz: "Not/A_Zone", ends: {}, notes: [{ ...note, at: Number.MAX_SAFE_INTEGER }, { ...note, n: "b", was: { said: "number", cents: 5, at: 8.7e15 } }, { ...note, n: "" }, { ...note, n: "c", key: "x".repeat(5000) }], picks: 5, done: "all" })!;
    expect(b).toMatchObject({ tz: "", picks: {}, done: [] });
    expect(b.notes.map((n) => [n.n, n.was])).toEqual([["b", undefined]]);
    for (const n of b.notes) expect(() => heard(n.at, NOW, b.tz)).not.toThrow();
    const many = cleanBook({ ...start(), notes: Array.from({ length: 30_000 }, (_, i) => ({ ...note, n: `n${i % 500}`, at: NOW + i })) })!;
    expect(many.notes).toHaveLength(MAX_NOTES);
    expect(new Set(many.notes.map((n) => n.n)).size).toBe(MAX_NOTES);
    const odd = cleanBook(JSON.parse(`{"notes":[${JSON.stringify({ ...note, key: "constructor#raw", name: "<img src=x onerror=alert(1)>" })}],"picks":{"__proto__":"${note.n}","constructor":"${note.n}"},"done":["__proto__"]}`))!;
    expect(Object.getPrototypeOf(odd.picks)).toBe(Object.prototype);
    expect(({} as { n?: string }).n).toBeUndefined();
    expect(() => nextStep(odd, () => [copy(1)], { now: NOW, left: null })).not.toThrow();
  });
});
it("the number of a card that left can belong to another card at the same table by now", () => {
  const notes = say(start(), asked(1, { v: 7 }), answer(400), NOW).notes;
  const now = (o: Partial<Copy>) => rowsOf(notes, [copy(1, { v: 7, ...o })])[0].now;
  expect(now({})).toBe("there");
  expect(now({ key: "mew#raw", name: "Mew" })).toBe("left");
  // The vendor wrote its number down better: the same card.
  expect(now({ key: "zard|better#slab", name: notes[0].name })).toBe("there");
});

describe("it stays on the phone", () => {
  const files = [...readdirSync("src/components/told").map((f) => join("src/components/told", f)), "src/lib/told/told.ts", "src/lib/told/from.ts", "src/app/pocket/ToldView.tsx"];
  it("nothing that touches a number can send one", () => {
    for (const f of files.filter((x) => !x.endsWith(".test.ts"))) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/\bfetch\(|sendBeacon|XMLHttpRequest|WebSocket|"use server"|outbox|navigator\.share|document\.cookie|indexedDB|caches\.|\/actions"|router\.|pushState|replaceState/);
    }
  });
  it("the screen held out to a table, and all it is drawn with, never learns what they paid or got", () => {
    const seen = new Set<string>(), open = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const m of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"|import\("([^"]+)"\)/gm)) {
        const to = m[1] ?? m[2], base = to.startsWith("@/") ? join("src", to.slice(2)) : to.startsWith(".") ? join(dirname(file), to) : "";
        const hit = base && [`${base}.tsx`, `${base}.ts`, join(base, "index.ts"), join(base, "index.tsx"), base].find((p) => existsSync(p) && statSync(p).isFile());
        if (hit) open(hit);
      }
    };
    open("src/components/sell/ShowCards.tsx");
    expect(seen.size).toBeGreaterThan(5);
    expect([...seen].filter((f) => /\btold\b/.test(f))).toEqual([]);
    // What it is given comes from the account, and that has no amount to give.
    expect(readFileSync("src/lib/sell/plan.ts", "utf8")).not.toMatch(/\b(paid|got)\b\??:/);
    // "Sold it" sends which card and how many.
    expect(readFileSync("src/app/cards/_components/SoldIt.tsx", "utf8")).toContain("soldItAction(card.id, several ? Number(n) : 1, card.quantity, sure, hold)");
  });
  it("and nothing else reads them: only the pages that show them to their owner, and what clears them", () => {
    const who: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !e.name.includes(".test.") && !p.startsWith("src/components/told") && /told\/kept"|showswap:told|useTold|readTold/.test(readFileSync(p, "utf8"))) who.push(p);
      }
    };
    walk("src");
    expect(who.sort()).toEqual(["src/components/AccountMenu.tsx", "src/components/pocket/PocketGuard.tsx", "src/components/pocket/store.ts"]);
  });
});

describe("bought", () => {
  const zard = { id: 1, key: "syl|raw#raw", name: "Sylveon", line: "Set · #1", label: "Near Mint", v: 7, vendor: "Vee", booth: "A1" }, want = { id: 5, query: "any sylveon", note: "Dana", copies: 1 };
  const AT = Date.parse("2026-12-20T15:00:00Z"), B = "abcdefgh1234", B2 = "abcdefgh5678";
  it("several in one go: they count as several, end the want, and stand in the copied list", () => {
    const four = { ...want, copies: 4 }, two = T.buy(start(), zard, { cents: 40_00, want: four, n: 2 }, B, AT), all = T.buy(start(), zard, { cents: 0, want: four, n: 4 }, B, AT);
    expect([two.bought[0], all.bought[0].ends]).toEqual([expect.not.objectContaining({ ends: true }), true]);
    expect([T.boughtWords(two, 3), T.stillWanted([four], two, []).map((w) => w.copies), T.stillWanted([four], all, []), T.stillWanted([four], two, [B])[0].copies]).toEqual(["2 bought, 3 still to find", [2], [], 4]);
    expect(T.listText(two.bought, []).split("\n")[1]).toMatch(/^2 x Sylveon/);
    expect(T.cleanBook(JSON.parse(JSON.stringify(T.inMyCards(two, B, 77))))!.bought[0]).toMatchObject({ n: 2, card: 77 });
  });
  it("counts what was bought, what is left on the list, and the money", () => {
    const b = T.bring(T.buy(start(), zard, { cents: 200_00, want }, B, AT), 1500_00);
    expect(T.boughtWords(b, 59)).toBe("1 bought, 59 still to find, $1,300 left");
    expect(T.paidWords(b)).toBe("1 bought, $200 paid, $1,300 left");
    // Kept in the phone and read again.
    expect(cleanBook(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(T.boughtWords(T.unbuy(b, B), 60)).toBe("$1,500 to spend");
    // Two different "left" side by side, and "0 left" reads as no money.
    expect([T.boughtWords(b, 0), T.boughtWords(b, null)]).toEqual(["1 bought, $1,300 left", "1 bought, $1,300 left"]);
    expect([T.paidWords(T.bring(start(), 30_00)), T.paidWords(start()), T.boughtWords(start(), null)]).toEqual(["$30 to spend", "", ""]);
  });
  it("asks once whether they look for another, only where the want names no number", () => {
    expect(T.buy(start(), zard, { cents: 0, want }, B, AT).bought[0].any).toBe(true);
    expect(T.buy(start(), zard, { cents: 0, want: { ...want, query: "sylveon psa 10" } }, B, AT).bought[0].any).toBe(true);
    expect(T.buy(start(), zard, { cents: 0, want: { ...want, query: "sylveon 9/111" } }, B, AT).bought[0].any).toBeUndefined();
    expect(T.buy(start(), zard, { cents: 0, want: { ...want, copies: 2 } }, B, AT).bought[0]).not.toHaveProperty("ends");
    const no = T.another(T.buy(start(), zard, { cents: 0, want }, B, AT), B, false).bought[0], yes = T.another(T.buy(start(), zard, { cents: 0, want }, B, AT), B, true).bought[0];
    expect([no.any, no.ends, yes.any, yes.ends]).toEqual([undefined, true, undefined, undefined]);
  });
  it("copies seven columns for a spreadsheet, with what is left for each customer", () => {
    let b = T.buy(start(), zard, { cents: 200_00, want }, B, AT);
    b = T.buy(b, { ...zard, id: 2, key: "p", name: "=Pika\tchu", line: "", label: "PSA 9" }, { cents: 0 }, B2, AT + 1);
    const rows = T.listText(b.bought, [{ id: 9, query: "Lugia 9/111", note: "Dana", copies: 2, is: "none" }]).split("\n").map((r) => r.split("\t"));
    expect(rows).toEqual([
      ["Card", "Condition", "Seller", "Booth", "Paid", "Customer", "Sold for"],
      ["Sylveon Set #1", "Near Mint", "Vee", "A1", "200.00", "Dana", ""], ["Lugia 9/111 (2)", "", "Not listed here", "", "", "Dana", ""],
      ["'=Pika chu", "PSA 9", "Vee", "A1", "", "", ""],
    ]);
  });
  it("says of what is left only what is known, and never that it was not at the show", () => {
    const w = (o: Partial<T.Wanted>): T.Wanted => ({ id: 1, query: "Iono", note: "Priscilla", copies: 1, ...o }), at = [{ v: 7, booth: "A1", been: true as const }, { v: 8, booth: "B07" }];
    const says = (o: Partial<T.Wanted>, been: number[] = []) => Object.values(T.leftSays(w(o), new Set(been)));
    expect(says({ is: "here", at })).toEqual(["Here, table not visited yet", "B07"]);
    // A price was told there, or something bought, which only this phone knows.
    expect(says({ is: "here", at }, [8])).toEqual(["Here, not bought", "A1, B07"]);
    expect([says({ is: "look" }), says({ is: "home" }), says({ is: "sold" }), says({ is: "none" })].map(([s]) => s)).toEqual(["Here, not for sale", "Listed, but left at home", "Was here, sold", "Not listed here"]);
    // Without signal: only what is still on the saved walk is known.
    expect([says({ at: [at[1]] }), says({ at: [] }), says({})]).toEqual([["Here, table not visited yet", "B07"], ["Not bought", ""], ["Not bought", ""]]);
    expect(says({ is: "here", at: [1, 2, 3, 4, 5, 6].map((v) => ({ v, booth: `A${v}` })) })[1]).toBe("A1, A2, A3, A4 and 2 more");
    expect(T.listText([], [w({ is: "here", at })]).split("\n")[1].split("\t")).toEqual(["Iono", "", "Here, table not visited yet", "B07", "", "Priscilla", ""]);
    expect(T.LEFT_WORDS.join()).not.toMatch(/not found|not at the show/i);
  });
  it("takes an amount for a purchase this phone does not have, and total and money left are right again", () => {
    const b = T.buy(start(), zard, { cents: 200_00, want }, B, AT), row = { ...b.bought[0], cents: 0 }, other = { ...row, b: B2, name: "Mew", at: AT + 5 };
    let now = T.bring(start(), 1500_00);
    now = T.writePaid(T.writePaid(now, row, 200_00), other, 40_00);
    expect(now.bought.map((x) => [x.name, x.cents])).toEqual([["Mew", 40_00], ["Sylveon", 200_00]]);
    expect(T.paidWords(now)).toBe("2 bought, $240 paid, $1,260 left");
    // Again is a change of the same one.
    expect(T.paidWords(T.writePaid(now, row, 180_00))).toBe("2 bought, $220 paid, $1,280 left");
    expect(T.stillWanted([want], now, [B, B2])).toEqual([want]);
    expect(cleanBook(JSON.parse(JSON.stringify(now)))).toEqual(now);
    expect(T.onlyHere(now)).toBe(2);
    expect(T.writePaid(start(), row, 0).bought).toEqual([]);
  });
  it("counts a purchase the account has not heard of off what is left", () => {
    const b = T.buy(start(), zard, { cents: 0, want }, B, AT);
    expect(T.stillWanted([want], b, [])).toEqual([]);
    expect(T.stillWanted([{ ...want, copies: 2 }], b, [])).toMatchObject([{ copies: 1 }]);
    expect(T.stillWanted([want], b, [B])).toEqual([want]);
  });
  it("counts what a card brought that they sold again, and says no gain", () => {
    const sale = (o: Partial<T.Sale> = {}): T.Sale => ({ cents: 350_00, n: 1, at: AT + 9, to: ".", ...o });
    const b = T.bring(T.buy(start(), zard, { cents: 250_00 }, B, AT), 1800_00), sold = T.setSales(b, B, [sale()]);
    expect([T.paidWords(sold), T.boughtWords(sold, 0), T.boughtWords(sold, 3)]).toEqual(["1 bought, $250 paid · 1 sold, $350 got · $1,900 left", "1 bought, $1,900 left", "1 bought, 3 still to find, $1,900 left"]);
    // Without an amount, or into the money of no show, everything is as before.
    for (const s of [sale({ cents: 0 }), sale({ to: "" }), sale({ to: "other-show" })]) expect(T.paidWords(T.setSales(b, B, [s]))).toBe(T.paidWords(b));
    expect(T.paidWords(T.setSales(b, B, []))).toBe(T.paidWords(b));
    expect(T.listText(sold.bought, []).split("\n")[1].split("\t").slice(4)).toEqual(["250.00", "", "350.00"]);
    // A card out of another show's notebook.
    const other = T.setInto(T.bring(start(), 100_00), B, "Umbreon", [sale({ to: "x" }), sale({ cents: 0 })]);
    expect([T.paidWords(other), T.boughtWords(other, null), T.setInto(other, B, "Umbreon", []).into]).toEqual(["1 sold, $350 got · $450 left", "1 sold, $450 left", []]);
    for (const x of [sold, other]) expect(cleanBook(JSON.parse(JSON.stringify(x)))).toEqual(x);
    expect(cleanBook({ ...sold, into: [{ b: "x" }, 7], bought: [{ ...sold.bought[0], sold: [null, { at: "x" }, { at: 5, cents: -3, n: 0, to: "<b>" }] }] })).toMatchObject({ into: [], bought: [{ sold: [{ at: 5, cents: 0, n: 1, to: "" }] }] });
    // Only here until it is copied, like what was paid.
    expect([T.onlyHere(b), T.onlyHere(sold), T.onlyHere(T.copiedNow(sold)), T.onlyHere(T.setSales(T.copiedNow(sold), B, [sale({ cents: 1 })]))]).toEqual([1, 2, 0, 1]);
  });
  it("keeps one amount for all that one table took, which belongs to no single card", () => {
    const b = T.bring(T.buy(start(), zard, { cents: 250_00 }, B, AT), 1800_00), s = T.addStack(b, { at: 9, n: 3, names: ["Sylveon", "=Gengar", "a binder"] });
    expect(T.paidWords(s)).toBe(T.paidWords(b));
    const got = T.setStack(s, 9, 400_00);
    expect([T.paidWords(got), T.boughtWords(got, 0)]).toEqual(["1 bought, $250 paid · 3 sold, $400 got · $1,950 left", "1 bought, $1,950 left"]);
    expect(T.listText(got.bought, [], undefined, got.stacks).split("\n").map((r) => r.split("\t")).slice(1).map((r) => [r[0], r[4], r[6]])).toEqual([["Sylveon Set #1", "250.00", ""], ["Sold: Sylveon, =Gengar, a binder", "", "400.00"]]);
    expect([T.onlyHere(got), T.onlyHere(T.copiedNow(got))]).toEqual([2, 0]);
    expect(cleanBook(JSON.parse(JSON.stringify(got)))).toEqual(got);
    expect(T.setStack(got, 9, null)).toEqual(b);
    expect(T.merge(got, T.setStack(T.addStack(start(), { at: 10, n: 1, names: ["Mew"] }), 10, 5_00)).stacks.map((x) => x.at)).toEqual([9, 10]);
    expect(T.stackName({ names: ["a", "b", "c", "d"] })).toBe("a, b, c and 1 more");
  });
  it("takes back the last copies sold, and an amount that was for all of them", () => {
    const s = [{ cents: 100, n: 2, at: 1, to: "." }, { cents: 300, n: 1, at: 2, to: "." }];
    expect([T.lessSold(s, 0), T.lessSold(s, 1), T.lessSold(s, 2), T.lessSold(s, 3)]).toEqual([s, [s[0]], [{ cents: 0, n: 1, at: 1, to: "" }], []]);
  });
  it("hands the sender the card, the want, the tap and how many, and no amount", () => {
    const ticks = readFileSync("src/components/walk/ticks.ts", "utf8");
    expect(ticks).not.toMatch(/told\/|cents|paid\b.*=/);
    expect(ticks).toContain("body: ({ stop, say, tap, at, buy, want, n }) => (buy ? { bought: stop, say, tap: buy, want, n, ageMs: Date.now() - at }");
    const add = readFileSync("src/components/walk/add-bought.ts", "utf8"), from = readFileSync("src/components/told/AddBought.tsx", "utf8");
    expect(add).not.toMatch(/told\/|cents|paid\b.*=/);
    expect(from).toContain("addBought(who, `/shows/${slug}`, { b, id, at, want, n })");
  });
});

it("each customer has a sum of their own, once more than one card was paid for", () => {
  expect(T.sumOf([{ cents: 280_00 }, { cents: 80_00 }, { cents: 40_00 }])).toBe("$400 in all");
  expect(T.sumOf([{ cents: 50_50 }, { cents: 8_00 }, { cents: 0 }])).toBe("$58.50 in all");
  expect(T.sumOf([{ cents: 50_50 }, { cents: 0 }])).toBe("");
  expect(T.sumOf([])).toBe("");
});
describe("money left, when some amounts are not on this phone", () => {
  const of = (...cents: number[]) => cents.reduce((b, c, i) => T.buy(b, { id: i + 1, key: `=${i}`, name: `Card ${i}`, line: "", label: "NM", v: 1, vendor: "V", booth: "A1" }, { cents: c }, `abcdefgh123${i}`, i + 1), T.bring(start(), 30_00));
  it("is said as the most it can be", () => {
    expect([T.boughtWords(of(4_00, 9_00), 0), T.boughtWords(of(4_00, 0), 3), T.paidWords(of(4_00, 0))]).toEqual(["2 bought, $17 left", "2 bought, 1 without an amount, 3 still to find, at most $26 left", "2 bought, $4 paid, 1 without an amount, at most $26 left"]);
    // Cleared, and the account still knows of two.
    expect([T.boughtWords(of(), null, 2), T.paidWords(of(), 2)]).toEqual(Array(2).fill("2 bought, 2 without an amount, at most $30 left"));
    expect(T.paidWords(of(33_00, 0))).toBe("2 bought, $33 paid, 1 without an amount, at least $3 more than you brought");
    expect(T.paidWords(T.bring(of(0), 0))).toBe("1 bought");
  });
  it("stands on the pad, and says when the sum is more", () => {
    const b = of(4_00, 9_00);
    expect([0, 17_00, 20_00].map((c) => T.pocketSays(b, c))).toEqual(["You have $17 left.", "You have $17 left.", "That is $3 more than you have left."]);
    expect([0, 31_00].map((c) => T.pocketSays(of(), c, 2))).toEqual(["You have at most $30 left.", "That is at least $1 more than you have left."]);
    expect([T.pocketSays(T.bring(b, 0), 5_00), T.pocketSays(of(33_00), 0), T.pocketSays(of(33_00), 2_00)]).toEqual(["", "You have $0 left.", "That is $2 more than you have left."]);
  });
});

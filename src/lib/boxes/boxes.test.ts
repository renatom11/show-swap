import { describe, expect, it } from "vitest";
import { layOut, outOfOrder } from "./layout";
import { numberKey, shortNumber } from "./number";
import { applyOp, betweenWords, buyerLine, cleanBox, cleanBoxes, cleanOp, plainBox, propose, ruleWords } from "./plan";
import { ERAS, placeOfSet } from "./sets";
import type { Box, BoxCard } from "./types";

let id = 0;
const card = (name: string, set_name = "", card_number = "", over: Partial<BoxCard> = {}): BoxCard => ({
  show_card_id: ++id, card_id: id + 1000, name, category: "Pokemon", set_name, card_number, year: null, grader: "", grade: "", quantity: 1,
  location: "on_floor", status: "available", cents: 100, lot: false, ...over,
});
const box = (over: Partial<Omit<Box, "rule">> & { rule?: Partial<Box["rule"]> } = {}): Box => {
  const plain = plainBox("white");
  return { ...plain, name: "White box", sort: "set", ...over, rule: { ...plain.rule, ...over.rule } };
};
/** What a hand passes from front to back. */
const lies = (b: Box, cards: BoxCard[]) => layOut([b], cards).pull(cards.map((c) => c.show_card_id)).found.map((f) => f.card);
const numbers = (sort: "number" | "set", list: string[], set = "Lost Origin", category = "Pokemon") =>
  lies(box({ sort }), list.map((n) => card("X", set, n, { category }))).map((c) => c.card_number);
/** Sorted from the wrong end, so that nothing is right by chance. */
const inOrder = (sort: "number" | "set", list: string[], set?: string, category?: string) => expect(numbers(sort, [...list].reverse(), set, category)).toEqual(list);

describe("reading a number", () => {
  it("counts and does not spell", () => inOrder("number", ["4/102", "12/102", "58/102", "100/102", "102/102"]));
  it("does not care for zeros in front, #, No. or spaces", () => {
    for (const n of ["4", "004", "#4", "No. 4", "no.004", " 4 / 102 ", "４/102", "№4", "Number 4"]) expect(numberKey(n), n).toEqual(numberKey("4/102"));
  });
  it("puts secret cards after the last of the set, and galleries after those", () =>
    inOrder("set", ["001/196", "027/196", "196/196", "213/196", "TG03/TG30", "TG12/TG30", "TG30/TG30", ""]));
  it("reads galleries, shiny vaults and holo cards by their own count", () => {
    inOrder("number", ["GG01/GG70", "GG44/GG70", "GG70/GG70", "H1/H32", "H17/H32", "H31/H32", "RC5/RC32", "RC32/RC32", "SV8/SV94", "SV26/SV94", "SV111/SV122"]);
  });
  it("reads promos with and without their letters as one set", () => {
    inOrder("set", ["SWSH015", "SWSH062", "101", "SWSH305"], "SWSH Black Star Promos");
    inOrder("set", ["SM04", "30", "SM86", "SM210a"], "SM Black Star Promos");
    inOrder("set", ["017", "SVP 044", "085", "SVP218"], "SVP Black Star Promos");
    // On their own the letters count: 062 of every set is somewhere else.
    expect(numberKey("SWSH062")).not.toEqual(numberKey("62"));
  });
  it("reads Japanese numbers", () => {
    inOrder("number", ["001/SV-P", "020/SM-P", "025/165", "173/165", "SV2a 205/165", "S8b 271/184"]);
    expect(numberKey("SV2a 205/165")).toEqual(numberKey("205/165"));
  });
  it("reads One Piece and Yu-Gi-Oh codes, whichever language", () => {
    inOrder("set", ["OP01-024", "OP05-001", "OP05-060", "OP05-119", "OP10-002", "ST01-012", ""], "Awakening of the New Era", "One Piece");
    expect(numberKey("LOB-EN001")).toEqual(numberKey("LOB-001"));
    expect(numberKey("LOB-JP005")).toEqual(numberKey("LOB-5"));
    inOrder("number", ["LOB-EN001", "LOB-EN124", "MP19-EN001", "SDK-001"], "", "Yu-Gi-Oh");
  });
  it("reads sports numbers", () => inOrder("number", ["8", "57", "83T", "261", "336", "BDC-12", "RC-5", "US175", "CPA-RG"], "", "Baseball"));
  it("keeps a letter behind a number next to it", () => inOrder("number", ["25", "25a", "25b", "26"]));
  it("puts what has no number last, and falls over nothing", () => {
    inOrder("number", ["1", "!/28", "?/28", ""]);
    for (const n of ["", "  ", "/", "#", "-", "½", "12/", "/102", "🔥", "1".repeat(40), "a b c d", "OP05-", "TG/TG30", "-5"]) expect(() => numberKey(n), n).not.toThrow();
  });
  it("says a number the way it is printed", () => {
    expect(["#4/102", "TG12/TG30", "OP05-119", "No. 025", "SWSH062", ""].map(shortNumber)).toEqual(["4", "TG12", "OP05-119", "025", "SWSH062", ""]);
  });
});

describe("the order of sets", () => {
  const sets = (b: Partial<Box>, ...cards: [string, number | null][]) => lies(box(b), cards.map(([s, year]) => card("X", s, "1", { year }))).map((c) => c.set_name);
  it("is the order they came out in, also within a year and without a year on the card", () => {
    const right = ["Base Set", "Jungle", "Neo Genesis", "Evolving Skies", "Crown Zenith", "SWSH Black Star Promos", "Scarlet & Violet", "Paldea Evolved", "151", "Paldean Fates", "Prismatic Evolutions"];
    expect(sets({}, ...[...right].reverse().map((s): [string, null] => [s, null]))).toEqual(right);
    expect(sets({ sets: "new" }, ...right.map((s): [string, null] => [s, null]))).toEqual([...right].reverse());
    expect(sets({ sets: "az" }, ["Jungle", 1999], ["151", 2023], ["Base Set", 1999])).toEqual(["151", "Base Set", "Jungle"]);
  });
  it("knows a set however it is written, and files its gallery behind it", () => {
    const key = (s: string, year: number | null = null) => placeOfSet({ category: "Pokémon TCG", set_name: s, year }).key;
    expect(key("SWSH07: Evolving Skies")).toBe(key("Evolving Skies"));
    expect(key("Scarlet & Violet 151")).toBe(key("151"));
    expect(key("Lost Origin Trainer Gallery")).toBe(key("Lost Origin"));
    expect(key("Hidden Fates: Shiny Vault")).toBe(key("Hidden Fates"));
    expect(key("Pokémon GO")).toBe(key("Pokemon GO"));
    expect(key("Base")).toBe(key("Base Set"));
    expect(key("Pokemon Card 151")).not.toBe(key("151"));
  });
  it("has every set once, each with a place", () => {
    const names = ERAS.flatMap((e) => e.sets.split("|").flatMap((p) => p.split(":")[1].split(";")));
    const places = names.map((n) => placeOfSet({ category: "Pokemon", set_name: n, year: null }));
    expect(names.filter((_, i) => !places[i].at)).toEqual([]);
    // Two that came out as one key would answer for each other.
    expect(names.filter((_, i) => places.findIndex((p) => p.key === places[i].key) !== i)).toEqual([]);
    expect(places.map((p) => p.at)).toEqual(names.map((_, i) => i + 1));
  });
  it("keeps sports sets of one name apart by year, and a card without a year takes it from its set", () => {
    const c = (year: number | null, n: string, set = "Prizm") => card("P", set, n, { category: "Basketball", year });
    expect(lies(box({}), [c(2019, "1"), c(2018, "280"), c(2018, "78"), c(null, "3", "Hoops"), c(2017, "9", "Hoops")]).map((x) => `${x.set_name} ${x.year} ${x.card_number}`))
      .toEqual(["Hoops null 3", "Hoops 2017 9", "Prizm 2018 78", "Prizm 2018 280", "Prizm 2019 1"]);
  });
  it("puts a set without any year, and a card without a set, at the end and says so", () => {
    const cards = [card("A", "", "5"), card("B", "Somebody’s Own Set", "1"), card("C", "Jungle", "1", { year: 1999 })];
    expect(lies(box({}), cards).map((c) => c.name)).toEqual(["C", "B", "A"]);
    const at = layOut([box({})], cards);
    expect(at.where(cards[0].show_card_id)!.doubt).toContain("no set");
    expect(at.where(cards[1].show_card_id)!.doubt).toContain("no year");
    expect(at.where(cards[2].show_card_id)!.doubt).toBe("");
  });
});

describe("where a card is", () => {
  /** 100 cards of one set, 1 to 100, named N1 to N100. */
  const hundred = (over: (n: number) => Partial<BoxCard> = () => ({})) => Array.from({ length: 100 }, (_, i) => card(`N${i + 1}`, "Paldea Evolved", `${i + 1}/193`, over(i + 1)));
  const say = (b: Box, cards: BoxCard[], n: number) => layOut([b], cards).where(cards[n - 1].show_card_id)!;

  it("says the row, how far in and the neighbours", () => {
    const p = say(box({ rows: 2 }), hundred(), 67);
    expect(p).toMatchObject({ name: "White box", row: 1, say: "Row 2, about a third in", part: "Paldea Evolved", after: "N66 66", before: "N68 68", among: 1, doubt: "", aside: false });
    expect(betweenWords(p)).toBe("after N66 66, before N68 68");
    expect(betweenWords(p, true)).toBe("between N66 66 and N68 68");
  });
  it("does not decide when it is close to the end of a row", () => {
    expect(say(box({ rows: 2 }), hundred(), 50)).toMatchObject({ row: -1, say: "End of row 1 or start of row 2" });
    expect(say(box({ rows: 2 }), hundred(), 52).say).toBe("End of row 1 or start of row 2");
  });
  it("takes the vendor's word for where a row starts, also when that card is gone", () => {
    const cards = hundred();
    const starts = [{ ...cards[29], cents: null }];
    expect(say(box({ rows: 2, starts }), cards, 30)).toMatchObject({ row: 1, say: "Row 2, right at the front" });
    expect(say(box({ rows: 2, starts }), cards, 29)).toMatchObject({ row: 0, say: "Row 1, right at the back" });
    cards[29].status = "sold";
    expect(say(box({ rows: 2, starts }), cards, 31).row).toBe(1);
  });
  it("shares the rest evenly between the rows it was told about, and ignores a row that would run backwards", () => {
    const cards = hundred();
    const a = (n: number) => ({ ...cards[n - 1] });
    expect(say(box({ rows: 4, starts: [null, null, a(91)] }), cards, 45).say).toBe("Row 2, about halfway");
    expect(say(box({ rows: 3, starts: [a(80), a(20)] }), cards, 79).row).toBe(0);
  });
  it("counts copies, not lines", () => {
    // 1 to 10 lie there ten times each: number 11 is card 101 of 190.
    const cards = hundred((n) => ({ quantity: n <= 10 ? 10 : 1 }));
    expect(say(box({}), cards, 11).say).toBe("About halfway");
    expect(say(box({}), hundred(), 11).say).toBe("Near the front");
  });
  it("never names a neighbour that is sold, at home, kept aside or bundled in a lot", () => {
    const cards = hundred((n) => (n === 49 ? { status: "sold" } : n === 48 ? { location: "off_site" } : n === 47 ? { status: "reserved" } : n === 51 ? { lot: true } : n === 52 ? { status: "traded" } : {}));
    expect(say(box({}), cards, 50)).toMatchObject({ after: "N46 46", before: "N53 53" });
    expect(layOut([box({})], cards).boxes[0].cards).toBe(100 - 4);
    const at = layOut([box({})], cards);
    expect([49, 48].map((n) => at.where(cards[n - 1].show_card_id))).toEqual([null, null]);
  });
  it("says where a card that is kept aside goes back to, and leaves the other copies in", () => {
    const cards = hundred((n) => (n === 50 ? { status: "reserved" } : n === 60 ? { status: "reserved", quantity: 3 } : {}));
    expect(say(box({}), cards, 50)).toMatchObject({ aside: true, after: "N49 49", before: "N51 51" });
    expect(say(box({}), cards, 60).aside).toBe(false);
    expect(say(box({}), cards, 61).after).toBe("N60 60");
  });
  it("says that there is nothing in front of the first and behind the last", () => {
    expect(betweenWords(say(box({}), hundred(), 1))).toBe("before N2 2, the first one");
    expect(betweenWords(say(box({}), hundred(), 100))).toBe("after N99 99, the last one");
    expect(betweenWords(say(box({}), [card("Alone", "Jungle", "1")], 1))).toBe("");
  });
  it("names the set of a neighbour from another one", () => {
    const cards = [card("Zapdos", "Paldea Evolved", "202/193"), card("Oddish", "Obsidian Flames", "1/197"), card("Gloom", "Obsidian Flames", "2/197")];
    expect(say(box({}), cards, 2)).toMatchObject({ after: "Zapdos 202 in Paldea Evolved", before: "Gloom 2" });
  });
  it("by name, claims nothing about which of several comes first", () => {
    const cards = [card("Pidgeot", "Jungle", "8"), card("Pikachu", "Base Set", "58"), card("Pikachu VMAX", "Vivid Voltage", "44"), card("Pikachu (Van Gogh)", "SVP Black Star Promos", "85"), card("Pinsir", "Jungle", "9")];
    for (const n of [2, 3, 4]) expect(say(box({ sort: "name" }), cards, n)).toMatchObject({ after: "Pidgeot", before: "Pinsir", among: 3 });
  });
  it("by last name, files Junior under his name and two Balls apart", () => {
    const c = (n: string) => card(n, "", "", { category: "Baseball" });
    const names = ["Lonzo Ball", "LaMelo Ball", "Ken Griffey Jr.", "Luka Doncic", "Patrick Mahomes II", "Ronald Acuña Jr."];
    expect(lies(box({ sort: "last" }), names.map(c)).map((x) => x.name)).toEqual(["Ronald Acuña Jr.", "LaMelo Ball", "Lonzo Ball", "Luka Doncic", "Ken Griffey Jr.", "Patrick Mahomes II"]);
  });
  it("by number, puts the same number of all sets in one spot", () => {
    const cards = [card("Pichu", "Neo Genesis", "24"), card("Pikachu", "Jungle", "25"), card("Pikachu ex", "Surging Sparks", "025/191"), card("Raichu", "Fossil", "26")];
    expect(say(box({ sort: "number" }), cards, 2)).toMatchObject({ after: "Pichu 24", before: "Raichu 26", among: 2 });
    // Which of the two 25s is next to it is not known.
    expect(say(box({ sort: "number" }), cards, 4).after).toBe("25");
  });
  it("by price band, says the section and where it begins", () => {
    const cards = hundred((n) => ({ cents: n <= 50 ? 150 : 700 }));
    expect(say(box({ sort: "price", rows: 1 }), cards, 80)).toMatchObject({ part: "$5 to $10", say: "From about halfway", after: "", before: "", among: 50 });
    expect(say(box({ sort: "price" }), [card("A", "", "", { cents: null }), card("B")], 1).part).toBe("Cards without a value");
  });
  it("not sorted, says which box and among how many", () => {
    expect(say(box({ sort: "none" }), hundred(), 5)).toMatchObject({ say: "Somewhere among 100 cards", after: "", before: "" });
    const slabs = [card("A", "", "", { grader: "PSA", grade: "9" }), card("B", "", "", { grader: "PSA", grade: "10" })];
    expect(say(box({ name: "Glass case", kind: "case", sort: "none", rule: { form: "slab" } }), slabs, 1).say).toBe("One of 2 slabs");
  });
  it("in a binder, says page and pocket, and a sold card leaves its pocket empty", () => {
    const cards = hundred();
    const b = box({ kind: "binder" });
    expect(say(b, cards, 32).say).toBe("Page 4, about pocket 5");
    expect(say(box({ kind: "binder", pockets: 4 }), cards, 32).say).toBe("Page 8, about pocket 4");
    cards[2].status = "sold";
    cards[30].status = "sold";
    expect(say(b, cards, 32)).toMatchObject({ say: "Page 4, about pocket 5", after: "N30 30" });
    // In a box the others move up.
    expect(layOut([box({})], cards).boxes[0].cards).toBe(98);
  });
  it("moves on by itself when a card is added", () => {
    const cards = hundred().filter((_, i) => i !== 49);
    const at = (list: BoxCard[]) => layOut([box({})], list).where(cards[49].show_card_id)!;
    expect(at(cards).after).toBe("N49 49");
    expect(at([...cards, card("New", "Paldea Evolved", "50/193")]).after).toBe("New 50");
  });
  it("answers for 5,000 cards fast enough to type along", () => {
    const cards = Array.from({ length: 5000 }, (_, i) => card(`N${i % 700}`, `Set ${i % 60}`, String((i * 7) % 230), { year: 2000 + (i % 25) }));
    const t = performance.now();
    const at = layOut([box({ rows: 5 })], cards);
    for (let i = 0; i < 50; i++) at.where(cards[i * 90].show_card_id);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe("which box", () => {
  const poke = card("Iono", "Paldea Evolved", "1"), old = card("Abra", "Base Set", "43"), slab = card("Lugia", "Neo Genesis", "9", { grader: "PSA", grade: "9" });
  const back = card("Mew", "151", "205", { location: "behind_case" }), hoop = card("Trae Young", "Prizm", "78", { category: "Basketball", year: 2018 });
  const all = [poke, old, slab, back, hoop];
  const boxes = [box({ key: "raw" }), box({ key: "sv", rule: { game: "pokemon", part: "era:sv" } }), box({ key: "case", kind: "case", rule: { form: "slab" } })];
  const of = (c: BoxCard, bs = boxes) => layOut(bs, all).where(c.show_card_id)?.box ?? null;

  it("gives a card to the box that says more about it, whichever was made first", () => {
    expect(all.map((c) => of(c))).toEqual(["sv", "raw", "case", null, "raw"]);
    expect(all.map((c) => of(c, [...boxes].reverse()))).toEqual(["sv", "raw", "case", null, "raw"]);
  });
  it("leaves cards behind the case out, unless the vendor says so", () => {
    expect(of(back, [box({ rule: { behind: true } })])).toBe("white");
    expect(layOut(boxes, all).loose).toEqual([back]);
  });
  it("splits by value, and a card without a value is a cheap one", () => {
    const cheap = box({ key: "cheap", rule: { max: 500 } }), good = box({ key: "good", rule: { min: 500 } });
    const at = (cents: number | null) => { const c = card("X", "", "", { cents }); return layOut([cheap, good], [c]).where(c.show_card_id)?.box; };
    expect([null, 499, 500, 9000].map(at)).toEqual(["cheap", "cheap", "good", "good"]);
  });
});

describe("several cards at once", () => {
  const cards = Array.from({ length: 60 }, (_, i) => card(`N${i + 1}`, "Lost Origin", String(i + 1)));
  const binder = card("Page card", "Jungle", "3"), home = card("Home", "Jungle", "4", { location: "off_site" }), under = card("Under", "Fossil", "1", { location: "behind_case" });
  const boxes = [box({ rows: 3, rule: { part: "set:pokemon:lost origin" } }), box({ key: "b", name: "Binder", kind: "binder" })];

  it("lists them as they lie, box after box, and says why the rest is in none", () => {
    const { found, rest } = layOut(boxes, [...cards, binder, home, under]).pull([cards[40], home, binder, cards[3], under, cards[22]].map((c) => c.show_card_id));
    expect(found.map((f) => f.card.name)).toEqual(["N4", "N23", "N41", "Page card"]);
    expect(rest.map((r) => r.why)).toEqual(["At home", "Behind the case"]);
  });
  it("names no neighbour that is on the list too: it is in your hand by then", () => {
    const { found } = layOut(boxes, cards).pull([cards[10], cards[11], cards[12]].map((c) => c.show_card_id));
    expect(found.map((f) => [f.place.after, f.place.before])).toEqual([["N10 10", "N14 14"], ["N10 10", "N14 14"], ["N10 10", "N14 14"]]);
  });
  it("takes any ids", () => expect(layOut(boxes, cards).pull([999_999, -1, cards[0].show_card_id, cards[0].show_card_id]).found).toHaveLength(1));
});

describe("learning", () => {
  const check = (n: number, ok: boolean) => ({ op: "check" as const, key: "white", check: { id: `c${n}`, card: n, ok } });
  const after = (...oks: boolean[]) => oks.reduce((bs, ok, i) => applyOp(bs, check(i, ok)), [box({})]);
  it("says that a box is out of order after three misses, and not when most were found", () => {
    expect(outOfOrder(after(false, false)[0])).toBe(false);
    expect(outOfOrder(after(false, false, false)[0])).toBe(true);
    expect(outOfOrder(after(false, true, true, false, true, false)[0])).toBe(false);
    // Old misses are forgotten.
    expect(outOfOrder(after(false, false, false, true, true, true, true)[0])).toBe(false);
  });
  it("counts an answer that is sent twice once", () => {
    let bs = [box({})];
    for (let i = 0; i < 5; i++) bs = applyOp(bs, check(1, false));
    expect(bs[0].checks).toHaveLength(1);
  });
  it("starts again when the order changes, and not when the name does", () => {
    const [b] = after(false, false, false);
    expect(applyOp([b], { op: "save", box: { ...b, name: "Blue box", checks: [] } })[0].checks).toHaveLength(3);
    expect(applyOp([b], { op: "save", box: { ...b, sort: "none", was: "set" } })[0].checks).toEqual([]);
    expect(applyOp([b], { op: "save", box: b, fresh: true })[0].checks).toEqual([]);
  });
});

describe("what comes from a phone", () => {
  it("is made to make sense, or is nothing", () => {
    expect([null, 5, "x", {}, { key: "../" }, { key: "" }].map(cleanBox)).toEqual([null, null, null, null, null, null]);
    expect(cleanBox({ key: "a", kind: "case", tell: true, rows: 99, sort: "sideways", name: "  <b>\n x ", rule: { min: 500, max: 100 }, starts: "no", checks: [{}] }))
      .toMatchObject({ rows: 10, sort: "none", tell: false, name: "<b> x", rule: { form: "any", min: null, max: 100 }, checks: [] });
    expect(cleanBox({ key: "a", kind: "binder", rows: 4, pockets: 7 })).toMatchObject({ rows: 1, pockets: 9, starts: [] });
    expect(cleanBoxes([box({}), box({})])).toHaveLength(1);
    expect(cleanOp({ op: "check", key: "a", check: { id: "x", card: "1" } })).toBeNull();
    expect(cleanOp({ op: "wipe", key: "a" })).toBeNull();
    const full = box({ rows: 2, starts: [{ name: "A", category: "Pokemon", set_name: "B", card_number: "1", year: 1999, cents: null }], tell: true });
    expect(cleanBox(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });
});

describe("what a buyer may read", () => {
  const line = (b: Partial<Box>, over: Partial<BoxCard> = {}) => {
    const cards = Array.from({ length: 40 }, (_, i) => card("N", "Jungle", String(i + 1), i === 4 ? over : {}));
    const b2 = box({ rows: 2, tell: true, rule: { form: "any", behind: true }, ...b });
    return buyerLine(b2, cards[4], layOut([b2], cards).where(cards[4].show_card_id));
  };
  it("is one line, and only when the vendor allows it", () => {
    expect(line({})).toBe("Ask for the white box, row 1");
    expect(line({ name: "The long box" })).toBe("Ask for the long box, row 1");
    expect(line({ sort: "none" })).toBe("Ask for the white box");
    expect(line({ tell: false })).toBe("");
  });
  it("is nothing for slabs, cards behind the case, dear ones, and ones that are kept or gone", () => {
    for (const over of [{ grader: "PSA", grade: "9" }, { grade: "9" }, { location: "behind_case" }, { cents: 10_000 }, { cents: null }, { status: "reserved" }, { status: "sold" }, { location: "off_site" }] as Partial<BoxCard>[]) {
      expect(line({}, over), JSON.stringify(over)).toBe("");
    }
    expect(line({ kind: "case" })).toBe("");
  });
});

describe("proposals", () => {
  let n = 0;
  const from = (cards: BoxCard[], boxes: Box[] = []) => propose(cards, boxes, layOut(boxes, cards), () => `k${++n}`);
  const some = (count: number, make: (i: number) => BoxCard) => Array.from({ length: count }, (_, i) => make(i));
  const raw = some(40, (i) => card(`P${i}`, ["Jungle", "Fossil", "Base Set"][i % 3], String(i)));
  const slabs = some(10, (i) => card(`S${i}`, "Jungle", String(i), { grader: "PSA", grade: "9" }));
  const hoops = some(12, (i) => card(`H${i}`, `Set ${i}`, String(i), { category: "Basketball", year: 2018 }));

  it("counts what is there and guesses the order", () => {
    const p = from([...slabs, ...raw, ...hoops]);
    expect(p.map((x) => [x.box.name, x.count, x.sorts[0]])).toEqual([["Glass case", 10, "none"], ["Pokemon box", 40, "set"], ["Basketball box", 12, "last"], ["Mixed box", 52, "name"]]);
    expect(p[1].fact).toBe("You have 40 raw Pokemon from 3 sets.");
    expect(ruleWords(p[1].box.rule, raw)).toBe("Raw Pokemon");
  });
  it("proposes only what is in no box yet, and nothing for a handful", () => {
    const first = from([...slabs, ...raw])[1].box;
    expect(from([...slabs, ...raw], [first]).map((p) => p.box.name)).toEqual(["Glass case"]);
    expect(from(raw.slice(0, 5))).toEqual([]);
    expect(from([])).toEqual([]);
  });
  it("sees that everything is under the table", () => {
    const [p] = from(raw.map((c) => ({ ...c, location: "behind_case" as const })));
    expect(p).toMatchObject({ count: 40, box: { rule: { behind: true } }, fact: expect.stringMatching(/behind the case/) });
    // Not again once there is a box for them without those behind the case.
    expect(from(raw.map((c) => ({ ...c, location: "behind_case" as const })), [box({})])).toEqual([]);
  });
});

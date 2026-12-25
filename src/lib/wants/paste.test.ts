import { describe, expect, it } from "vitest";
import { isWhom } from "./words";
import { readWants } from "./paste";

/** The list of the tester who buys for a card shop: 60 lines for six customers. */
const LIST = `Umbreon VMAX 215/203 Evolving Skies NM|Dana
2x Pikachu 58/102|Shop
PSA 10 Luka Doncic Prizm rookie|Mr Kowalski
Gengar 5/62 Fossil 1st ed|Dana
Gengar 094/165 151|Shop
Charizard 4/102 Base Set LP|Theo
Charzard ex 199/165 151|Theo
Wemby Prizm #136 x2|Mr Kowalski
Mahomes 2017 Prizm PSA 10|Mr Kowalski
Lugia 9/111 Neo Genesis|Dana
Umbreon 13/75 Neo Discovery PSA 8|Dana
Umbreon ex 161/131 Prismatic|Priscilla
Dragonite 43/165 Expedition|Theo
Mew ex 205/165 151 NM|Shop
Blastoise 2/102 base|Theo
Venusaur 15/102 base set|Theo
3x Eevee 133/165|Shop
Rayquaza VMAX 218/203 Evolving Skies|Dana
Giratina V 186/196 Lost Origin alt|Priscilla
Gengar 066/196 Lost Origin|Shop
Umbreon V 189/203|Dana
Leafeon VMAX 205/203|Dana
Sylveon VMAX 212/203|Dana
Pikachu VMAX 188/185 Vivid Voltage|Priscilla
Charizard UPC promo SWSH262|Theo
Charizard V 154/172 Brilliant Stars|Theo
Charizard ex 223/197 Obsidian Flames|Theo
Pikachu ex 238/191 Surging Sparks|Priscilla
Mewtwo 10/102 Base|Theo
Alakazam 1/102|Theo
Machamp 8/102 1st ed|Shop
Snorlax 11/64 Jungle|Shop
Jolteon 4/64|Shop
Vaporeon 12/64 LP|Shop
Dark Charizard 4/82 Team Rocket|Theo
Espeon 1/75 Neo Discovery|Dana
Typhlosion 17/111|Dana
Ho-Oh 7/64 Neo Revelation|Dana
Squirtle 170/165|Shop
Charmander 168/165|Shop
Bulbasaur 166/165|Shop
Zapdos ex 202/165|Shop
Iono 269/193|Priscilla
Magikarp 203/193|Priscilla
Gardevoir ex 245/198|Priscilla
Moonbreon PSA 10|Dana
Zard base unlimited PSA 7|Theo
Anthony Edwards Prizm rookie PSA 10|Mr Kowalski
Ja Morant Prizm RC|Mr Kowalski
LeBron James Topps Chrome rookie|Mr Kowalski
Justin Herbert Prizm rookie PSA 10|Mr Kowalski
CJ Stroud Prizm RC|Mr Kowalski
Joe Burrow Prizm PSA 9|Mr Kowalski
Caitlin Clark Prizm|Mr Kowalski
Cade Cunningham Prizm silver|Mr Kowalski
Barry Sanders 257 Score|Mr Kowalski
Lugia V 186/195|Dana
Raichu 14/102|Shop
Ninetales 12/102 Base|Shop
Gyarados 6/102|Shop`.split("\n").map((l) => l.split("|") as [string, string]);
const plain = (s: string) => s.replace(/^\d+x | x\d+$/, "");

describe("a pasted want list", () => {
  it.each([["a dash", " - "], ["a long dash", " – "], ["a comma", ", "], ["a tab", "\t"], ["a bar", "|"], ["for", " for "]])("60 lines with the customer after %s: all read, every name right, nothing of the card lost", (_, by) => {
    const r = readWants(LIST.map((l) => l.join(by)).join("\n"));
    expect([r.lines, r.skipped]).toEqual([60, []]);
    expect(r.wants.map((w) => [w.query, w.whom])).toEqual(LIST.map(([card, who]) => [plain(card), who]));
    expect(r.wants.map((w) => w.copies).filter((n) => n > 1)).toEqual([2, 2, 3]);
    expect(r.wants[0].shape).toBe("NM");
    expect(r.wants[2].shape).toBe("PSA 10");
  });
  it("the same under a heading for each customer", () => {
    const by = Map.groupBy(LIST, ([, who]) => who), text = [...by].map(([who, l]) => `${who}:\n${l.map(([c]) => `- ${c}`).join("\n")}`).join("\n\n");
    const r = readWants(text);
    expect([r.lines, r.wants.length, r.skipped]).toEqual([60, 60, []]);
    expect(r.wants.map((w) => [w.query, w.whom])).toEqual([...by].flatMap(([who, l]) => l.map(([c]) => [plain(c), who])));
  });
  it("without names there are none", () => {
    const r = readWants(LIST.map(([c]) => c).join("\n"));
    expect(new Set(r.wants.map((w) => w.whom))).toEqual(new Set([""]));
    expect(r.wants.map((w) => w.query)).toEqual(LIST.map(([c]) => plain(c)));
  });
  it("is not sure, and says no name: a set, a finish, a player, one word that stands there once", () => {
    const r = readWants("Charizard - Base Set\nBlastoise - Base Set\nMew, reverse holo\nLuka Doncic, Prizm\nGengar - Fossil\nPikachu - Zebulon\nEevee, Jungle");
    expect(r.wants.map((w) => w.whom)).toEqual(["", "", "", "", "", "", ""]);
    // What we were not sure about is still there.
    expect(r.wants[5].query).toBe("Pikachu - Zebulon");
    expect(r.wants[2].query).toBe("Mew, reverse holo");
  });
  it("a heading that is no name is none, and ends the one before", () => {
    const r = readWants("Dana:\nMew 5/64\nSports:\nLuka Doncic Prizm\nTheo:\nAbra 43/102");
    expect(r.wants.map((w) => w.whom)).toEqual(["Dana", "", "Theo"]);
  });
  it("marks, numbers and prices go, long lines are never cut, and what is no card is said word for word", () => {
    const long = `Charizard ${"very ".repeat(30)}4/102`;
    const r = readWants(`1. Mew 5/64 $20\n2. Abra 43/102 max $5 obo\n3. ${long}\n4. ?`);
    expect(r.wants.map((w) => w.query)).toEqual(["Mew 5/64", "Abra 43/102 max", long]);
    expect(r.skipped).toEqual(["4. ?"]);
  });
  it("knows a name from a note", () => {
    expect(["Dana", "Mr Kowalski", "Mr. Kowalski", "for Tom", "Sam & Lee"].every(isWhom)).toBe(true);
    expect(["", "up to 200 dollars", "the one from page 3", "x".repeat(31)].some(isWhom)).toBe(false);
  });
});

describe("a deck list", () => {
  const read = (t: string) => readWants(t).wants.map((w) => [w.query, w.copies]);
  it("as Moxfield, Arena and the One Piece sites write it", () => {
    const r = readWants("About\nName My Deck\n\nDeck\n1 Orcish Bowmasters (LTR) 103\n4 Counterspell (MMQ) 69\n1x Iono PAL 185\nx1 Sol Ring\n4x Nami\n4xOP01-016\n1xOP01-001\n2 Allosaurus Shepherd (2X2)\n\nSideboard\nSB: 1 Duress");
    expect(r.wants.map((w) => [w.query, w.copies])).toEqual([["Orcish Bowmasters (LTR) 103", 1], ["Counterspell (MMQ) 69", 4], ["Iono PAL 185", 1], ["Sol Ring", 1], ["Nami", 4], ["OP01-016", 4], ["OP01-001", 1], ["Allosaurus Shepherd (2X2)", 2], ["Duress", 1]]);
    expect([r.lines, r.skipped]).toEqual([9, []]);
  });
  it("a number that belongs to the name stays", () => expect(read("1st Edition Lugia\n1986 Fleer Jordan\n10 Cloverfield\n1 1986 Fleer Jordan")).toEqual([["1st Edition Lugia", 1], ["1986 Fleer Jordan", 1], ["10 Cloverfield", 1], ["1986 Fleer Jordan", 1]]));
  it("a set in brackets is nobody's name", () => expect(readWants("1 Orcish Bowmasters (LTR)\n1 The One Ring (LTR)\nMew (Dana)\nAbra (Dana)").wants.map((w) => w.whom)).toEqual(["", "", "Dana", "Dana"]));
});

describe("slabs or not, at the end of a line", () => {
  const read = (t: string) => { const [w] = readWants(t).wants; return [w.query, w.form]; };
  it("is said for that line, and is no part of the name", () => {
    expect(["Roronoa Zoro OP01-001 raw", "Zoro OP01-001, no slabs", "2x Zoro OP01-001 (raw)", "Zoro OP01-001 only slabs"].map(read)).toEqual([["Roronoa Zoro OP01-001", "raw"], ["Zoro OP01-001", "raw"], ["Zoro OP01-001", "raw"], ["Zoro OP01-001", "graded"]]);
  });
  it("a grade wins over the choice for the list too, and still means that grade", () => expect(read("Zoro OP01-001 PSA 9")).toEqual(["Zoro OP01-001 PSA 9", "any"]));
  it("a line that says nothing leaves it to the choice", () => expect(read("Zoro OP01-001")).toEqual(["Zoro OP01-001", undefined]));
  it.each(["Monday Night Raw", "WWE Raw", "The Rock Smackdown vs Raw", "Raw Deal", "Raw"])("%s stays whole", (n) => expect(read(n)[0]).toBe(n));
});

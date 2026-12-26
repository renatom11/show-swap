import { describe, expect, it } from "vitest";
import { NO_BUYING, buyingWords, cleanBuying, isNamed, kindsOf, saysMoney, thingOfCard, thingOfLine, type Buying, type Thing } from "./kinds";
import { MAX_STOPS, asksFor, chooseTables, dealsLine, fitOf, type Dealer } from "./match";
import { addOp, applyOps, cleanOps, pilesOf, stopSays, wantedFirst, type SellPlan } from "./plan";

let id = 0;
const card = (name: string, category: string, set_name: string, year: number | null, over: { grader?: string; variant?: string; cents?: number | null; quantity?: number } = {}) =>
  thingOfCard({ id: ++id, name, category, set_name, year, card_number: "", variant: over.variant ?? "", condition: "", grader: over.grader ?? "", grade: over.grader ? "9" : "", quantity: over.quantity ?? 1 }, over.cents === undefined ? 4000 : over.cents);
const says = (b: Partial<Buying>): Buying => ({ ...NO_BUYING, ...b });
const dealer = (id: number, kinds: Record<string, number>, over: Partial<Dealer> = {}): Dealer => {
  const total = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { id, name: `D${id}`, booth: `A${id}`, says: null, full: false, total, slabs: Math.round(total / 5), kinds: new Map(Object.entries(kinds)), eras: new Map(Object.entries(kinds).flatMap(([k, n]) => [[`${k}/wotc`, n], [`${k}/sv`, n], [`${k}/swsh`, n], [`${k}/new`, n]] as [string, number][])), sets: new Map(), ...over };
};
const many = (n: number, f: (i: number) => Thing) => Array.from({ length: n }, (_, i) => f(i));

describe("what kind of card it is", () => {
  it("reads the set before the year, and Japanese apart", () => {
    expect(kindsOf({ name: "Lapras", category: "Pokemon", set_name: "Fossil", year: null }).kinds).toEqual(["pokemon:old"]);
    expect(kindsOf({ name: "Umbreon VMAX", category: "Pokémon TCG", set_name: "SWSH07: Evolving Skies", year: 2021 })).toMatchObject({ kinds: ["pokemon:new"], era: "swsh" });
    expect(kindsOf({ name: "Pikachu", category: "Pokemon", set_name: "Japanese Terastal Festival", year: 2024 }).kinds).toEqual(["pokemon:jp"]);
    expect(kindsOf({ name: "Al Kaline", category: "Baseball", set_name: "Topps", year: 1957 }).kinds).toEqual(["baseball", "sport:old"]);
    expect(kindsOf({ name: "Something", category: "", set_name: "", year: null }).kinds).toEqual([]);
  });
  it("reads a line as people write it", () => {
    const line = (s: string) => thingOfLine("l1", s);
    expect(line("A binder of Sword and Shield holos")).toMatchObject({ kinds: ["pokemon:new"], era: "swsh", bulk: false });
    expect(line("two long boxes of modern Pokemon bulk")).toMatchObject({ kinds: ["pokemon:new"], bulk: true });
    expect(line("Lions rookies")).toMatchObject({ kinds: ["football"], towns: ["Detroit"] });
    expect(line("graded vintage baseball")).toMatchObject({ kinds: ["baseball", "sport:old"], slab: true });
    expect(line("sealed Evolving Skies booster box")).toMatchObject({ kinds: ["pokemon:new"], sealed: true });
    expect(line("OP01 leaders").kinds).toEqual(["one piece"]);
    expect(line("some stuff from my attic").kinds).toEqual([]);
  });
});

describe("what a vendor says", () => {
  it("has no room for a price, a share or a budget", () => {
    for (const s of ["Paying 70 percent", "70% of comps", "$50 and up", "pay 80 of comps", "budget is big", "up to 500", "80 on market", "20k to spend"]) expect(saysMoney(s), s).toBe(true);
    for (const s of ["PSA 10 and BGS 9.5", "Rookies from 1986 to 1993", "Base Set 2 and 151", "Up to 40 cards at a time", "Buying 1st Edition, played is fine"]) expect(saysMoney(s), s).toBe(false);
  });
  it("is made whole, whatever came in", () => {
    expect(cleanBuying(null)).toEqual(NO_BUYING);
    expect(cleanBuying({ kinds: ["football", "gold bars", 3], names: ["Lions", "lions", " ", 7, "a", "b", "c", "d", "e", "f"], form: "x", bulk: "yes", line: `a\u202eb\n${"x".repeat(500)}` })).toMatchObject({ kinds: ["football"], names: ["Lions", "a", "b", "c", "d", "e"], form: "any", bulk: false });
    expect(buyingWords(says({ kinds: ["football"], names: ["Lions"], form: "slab", bulk: true }))).toBe("Football · Lions. Slabs only. Bulk too");
  });
  it("means a club's players by the club's name, and not another sport's", () => {
    expect(isNamed(card("Barry Sanders", "Football", "Score", 1989), "Lions")).toBe(true);
    expect(isNamed(card("Barry Bonds", "Football", "Score", 1989), "Lions")).toBe(false);
    expect(isNamed(card("Isiah Thomas", "Basketball", "Fleer", 1986), "Lions")).toBe(false);
    expect(isNamed(card("Umbreon VMAX", "Pokemon", "Evolving Skies", 2021), "Sword & Shield")).toBe(true);
    expect(isNamed(card("Rayquaza", "Pokemon", "Deoxys", 2005, { variant: "Holo" }), "holos")).toBe(true);
  });
  it("is taken at its word: raw is not slabs, bulk only when they say so, and nothing else", () => {
    const d = (b: Partial<Buying>) => dealer(1, { "pokemon:new": 100 }, { says: says(b) });
    const raw = card("Iono", "Pokemon", "Paldea Evolved", 2023), slab = card("Iono", "Pokemon", "Paldea Evolved", 2023, { grader: "PSA" }), cheap = card("Tinkatink", "Pokemon", "Paldea Evolved", 2023, { cents: 25 });
    expect(fitOf(d({ kinds: ["pokemon:new"], form: "slab" }), raw)).toBeNull();
    expect(fitOf(d({ kinds: ["pokemon:new"], form: "raw" }), slab)).toBeNull();
    expect(fitOf(d({ kinds: ["pokemon:new"] }), cheap)).toBeNull();
    expect(fitOf(d({ kinds: ["pokemon:new"], bulk: true }), cheap)?.why).toBe("says");
    expect(fitOf(d({ kinds: ["football"] }), raw)).toBeNull(); // their case is full of it, but they say football
    expect(fitOf(d({ bulk: true }), cheap)?.why).toBe("says");
  });
});

describe("which tables", () => {
  const hall = [
    dealer(1, { "pokemon:old": 200 }, { says: says({ kinds: ["pokemon:old"] }) }), dealer(2, { "pokemon:old": 100, "pokemon:mid": 40 }), dealer(3, { "pokemon:new": 300 }), dealer(4, { "pokemon:new": 280 }), dealer(5, { football: 120 }),
    dealer(6, { football: 60, baseball: 60 }), dealer(7, { basketball: 90 }), dealer(8, { "one piece": 150 }), dealer(9, { hockey: 40 }), dealer(10, { magic: 150 }), dealer(11, { "pokemon:new": 160, basketball: 80, football: 40 }),
    ...many(20, (i) => i as never).map((_, i) => dealer(20 + i, { "pokemon:new": 60 + i })),
  ];
  it("sends forty mixed cards to a handful of tables, each card to one", () => {
    const cards = [
      ...many(14, (i) => card(`Old ${i}`, "Pokemon", "Jungle", 1999)), ...many(14, (i) => card(`New ${i}`, "Pokemon", "Paldea Evolved", 2023)), ...many(6, (i) => card(`QB ${i}`, "Football", "Prizm", 2020)), ...many(5, (i) => card(`Guard ${i}`, "Basketball", "Prizm", 2020)), card("Nobody", "Digimon", "BT5", 2021),
    ];
    const c = chooseTables(cards, hall);
    expect(c.stops.length).toBeGreaterThanOrEqual(4);
    expect(c.stops.length).toBeLessThanOrEqual(MAX_STOPS);
    const placed = c.stops.flatMap((s) => s.cards);
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed.length + c.loose.length + c.none.length).toBe(cards.length);
    expect(c.none).toEqual([{ key: cards.at(-1)!.key, full: null }]);
    expect(c.stops.find((s) => s.id === 1)).toMatchObject({ why: "says" });
    expect(c.stops.find((s) => s.id === 1)!.cards).toHaveLength(14);
  });
  it("gives one card two or three people to look at it, and does not invent any", () => {
    expect(chooseTables([card("Blastoise", "Pokemon", "Base Set", 1999)], hall).stops.map((s) => s.id).sort()).toEqual([1, 2]);
    expect(chooseTables([card("Luffy", "One Piece", "OP01", 2022)], hall).stops.map((s) => s.id)).toEqual([8]);
    expect(chooseTables([], hall)).toEqual({ stops: [], loose: [], none: [] });
  });
  it("leaves out whoever is full today, and says so when nobody else would", () => {
    const c = chooseTables([card("Luffy", "One Piece", "OP01", 2022)], hall.map((d) => (d.id === 8 ? { ...d, full: true } : d)));
    expect(c.stops).toEqual([]);
    expect(c.none[0].full).toBe(8);
  });
  it("puts what is on a vendor's want list first", () => {
    const a = card("Mew", "Pokemon", "Paldea Evolved", 2023);
    const c = chooseTables([a, ...many(8, (i) => card(`New ${i}`, "Pokemon", "Paldea Evolved", 2023))], [...hall, dealer(99, { magic: 30 }, { wants: new Set([a.key]) })]);
    expect(c.stops.find((s) => s.id === 99)).toMatchObject({ why: "wants", cards: [a.key] });
  });
  it("is quick with a full list and a big hall", () => {
    const cards = many(400, (i) => card(`C${i}`, ["Pokemon", "Football", "Basketball", "Magic"][i % 4], "", 2022)), big = many(200, () => 0 as never).map((_, i) => dealer(i + 1, { "pokemon:new": 50 + i, football: i, magic: 200 - i }));
    const t = performance.now();
    chooseTables(cards, big);
    expect(performance.now() - t).toBeLessThan(3000);
  });
  it("is quick line by line too, at a show with 300 tables that all say what they buy", () => {
    const kinds = ["football", "baseball", "basketball", "hockey", "magic", "one piece"], cards = many(400, (i) => card(`C${i}`, ["Pokemon", "Football", "Basketball", "Magic"][i % 4], "", 2022));
    const lines = many(12, (i) => thingOfLine(`l${i + 1}`, `${i + 2}00 ${kinds[i % 6]} and ${kinds[(i + 1) % 6]} cards`));
    const big = many(300, () => 0 as never).map((_, i) => dealer(i + 1, { [kinds[i % 6]]: 50 + i }, { says: says({ kinds: [kinds[i % 6]], line: `${kinds[i % 6]}, old and new. Rookies first.` }) }));
    const t = performance.now(), c = chooseTables([...cards, ...lines], big, MAX_STOPS, fitOf, { wants: asksFor, asked: new Set([300]), no: new Set() });
    expect(performance.now() - t).toBeLessThan(5000);
    expect(c.stops.map((s) => s.id)).toContain(300);
    expect(new Set([...c.stops, ...c.others!].map((s) => s.id)).size).toBe(c.stops.length + c.others!.length);
  });
  it("reads every sport that a line of theirs names", () => {
    expect(thingOfLine("l1", "About 600 baseball and football cards, 1970s to 1990s, four shoe boxes").kinds).toEqual(["football", "baseball"]);
    expect(thingOfLine("", "baseball and football").kinds).toEqual(["football"]);
  });
  it("says what a case shows in plain numbers", () => {
    expect(dealsLine(hall[4], [card("QB", "Football", "Prizm", 2020)])).toBe("All 120 cards in their case are Football");
    expect(dealsLine(hall[5], [card("QB", "Football", "Prizm", 2020)])).toBe("Of the 120 cards in their case, 60 are Football");
  });
});

describe("the round on a phone without signal", () => {
  const c = (key: string, count = 1) => ({ key, name: key, count, value: null, face: null });
  const table = (id: number, cards: string[], also: string[] = []) => ({ id, vendor: `V${id}`, booth: "", why: "says" as const, reason: "", quote: "", timing: "", away: null, cards, also, ask: "" as const, steps: [], path: [], onMap: false });
  const plan: SellPlan = { v: 1, showId: 1, slug: "s", showName: "S", phase: "live", cards: { c1: c("c1"), c2: c("c2", 3), c3: c("c3") }, tables: [table(1, ["c1", "c2"]), table(2, ["c3"], ["c1"]), table(3, ["c1"])], done: [], loose: [], bag: [{ key: "c3", why: "" }], sold: [], map: null, start: null, crowd: [] };
  it("crosses off what was sold everywhere, and a table with nothing left", () => {
    const p = applyOps(plan, [{ op: "sold", at: 5, things: [{ key: "c1", n: 1 }, { key: "c2", n: 2 }] }, { op: "been", table: 1 }]);
    expect(p.tables.map((t) => [t.id, t.cards, t.also])).toEqual([[2, ["c3"], []]]);
    expect(p.cards.c2.count).toBe(1);
    expect(p.done.map((d) => d.id)).toEqual([1]);
    expect(p.sold).toEqual([{ at: 5, names: ["c1", "c2"], count: 3 }]);
    expect(applyOps(plan, [])).toEqual(plan);
  });
  it("knows a skipped table from one they were at, and lets go of old sales", () => {
    const keys = ["c1", "c2", "c3"], ops = cleanOps([{ op: "been", table: 1, keys: [...keys, "x", 5] }, { op: "been", table: 2, keys, skip: true }, { op: "been", table: 3, skip: "yes" }, { op: "forget", at: 5 }, { op: "forget" }]);
    expect(ops).toEqual([{ op: "been", table: 1, keys }, { op: "been", table: 2, keys, skip: true }, { op: "been", table: 3 }, { op: "forget", at: 5 }]);
    const p = applyOps({ ...plan, sold: [{ at: 6, names: ["b"], count: 1 }, { at: 5, names: ["a"], count: 1 }] }, ops);
    expect([p.done.map((d) => d.how), p.sold.map((s) => s.at)]).toEqual([["been", "skip", undefined], [6]]);
  });
  it("sends a tap once, and nothing for a sale undone before it was sent", () => {
    const sold = { op: "sold" as const, at: 5, things: [{ key: "c1", n: 1 }] };
    expect(addOp([sold], sold)).toEqual([sold]);
    expect(addOp([sold], { op: "undo", at: 5 })).toEqual([]);
    expect(addOp([{ op: "been", table: 1 }], { op: "back", table: 1 })).toEqual([{ op: "back", table: 1 }]);
    expect(cleanOps([{ op: "sold", at: "x" }, { op: "sold", at: 5, things: [{ key: "x1", n: 1 }, { key: "c1", n: -1 }] }, null, { op: "been", table: 2 }])).toEqual([{ op: "been", table: 2 }]);
  });
});

describe("which cards a vendor asked for", () => {
  const t = (cards: string[], also: string[], named?: string[], why: "says" | "deals" = "says") => ({ why, cards, also, named });
  it("keeps them apart from what they will only look at", () => {
    expect(pilesOf(t(["c1", "c2", "c3"], ["c4", "c5"], ["c2", "c5"]))).toEqual({ wanted: ["c2"], look: ["c1", "c3"], wantedToo: ["c5"], rest: ["c4"] });
    // Everything goes to another table first: a card they name is still one they asked for.
    expect(pilesOf(t([], ["c1", "c2"], ["c2"]))).toEqual({ wanted: ["c2"], look: ["c1"], wantedToo: [], rest: [] });
    expect(wantedFirst(t(["c1", "c2"], ["c3", "c4"], ["c2", "c4"]))).toEqual(["c2", "c4", "c1", "c3"]);
  });
  it("promises nothing where nothing was said", () => {
    expect(pilesOf(t(["c1"], [], [], "deals"))).toBeNull();
    expect(pilesOf(t(["c1"], ["c2"]))).toBeNull();
    expect(wantedFirst(t(["c1"], ["c2"]))).toEqual(["c1", "c2"]);
  });
});

describe("what a stop says before anybody walks there", () => {
  const one = { cards: ["c1"], also: [] };
  it("promises no more than the vendor's words", () => {
    const want = (cards: string[], named?: string[], also: string[] = []) => stopSays({ why: "says", away: null, cards, also, named }, false).want;
    expect(want(["c1", "c2"], ["c1", "c2"])).toBe("They want these.");
    expect(want(["c1", "c2"], ["c2"])).toBe("They want some of these, and will have a look at the others.");
    expect(want(["c1"], [])).toBe("They will have a look.");
    // What is on top decides, not what is there for a second opinion. An older copy on the phone does not know.
    expect(want(["c1"], ["c3"], ["c3"])).toBe("They will have a look.");
    expect(want([], ["c3"], ["c3"])).toBe("They want this.");
    expect(want(["c1"])).toBe("They will have a look.");
  });
  it("finds the card, the player or the kind in their sentence, and not only in what they tapped", () => {
    let id = 0;
    const card = (name: string, category: string, set_name = "", year: number | null = null) => thingOfCard({ id: ++id, quantity: 1, name, category, set_name, year, grader: "PSA", grade: "10" }, 5000);
    const says = (kinds: string[], line: string, names: string[] = []) => ({ says: cleanBuying({ kinds, names, line }) });
    const burrow = card("Joe Burrow", "Football", "Prizm", 2020), sanders = card("Barry Sanders", "Football", "Score", 1989), cade = card("Cade Cunningham", "Basketball", "Prizm", 2021), jordan = card("Michael Jordan", "Basketball", "Fleer", 1986), vap = card("Vaporeon", "Pokemon", "Jungle", 1999), mew = card("Mew", "Pokemon", "Celebrations", 2021);
    const lions = says(["football", "baseball"], "Lions and Tigers first. Rookies and autos of anybody else, I will look.", ["Lions", "Tigers"]);
    expect([burrow, sanders].map((t) => asksFor(lions, t))).toEqual([false, true]);
    const slabs = says(["basketball"], "Slabs only. If you have Cade in a 10, come see me before you see anyone else.");
    expect([cade, jordan].map((t) => asksFor(slabs, t))).toEqual([true, false]);
    expect([burrow, cade].map((t) => asksFor(says(["football"], "Football of all years"), t))).toEqual([true, false]);
    expect([vap, mew].map((t) => asksFor(says(["pokemon:old"], "WOTC holos, any condition."), t))).toEqual([true, false]);
    const crystal = card("Lugia", "Pokemon", "Aquapolis", 2003), reader = says(["pokemon:old", "pokemon:mid"], "e-Reader and EX era. The more creases, the longer the story.");
    expect([vap, crystal].map((t) => asksFor(reader, t))).toEqual([false, true]);
    expect([mew, card("Umbreon V", "Pokemon", "Evolving Skies", 2021)].map((t) => asksFor(says(["pokemon:new"], "Lots of Evolving Skies"), t))).toEqual([false, true]);
    expect([vap, mew].map((t) => asksFor(says(["pokemon:old", "pokemon:new"], "All Pokemon, no Charizard"), t))).toEqual([true, true]);
    expect(asksFor(says(["football"], "Come and see me, no Burrow please"), burrow)).toBe(false);
    // No sentence: what they tapped is what they said. Nothing said at all: nothing is promised.
    expect([burrow, cade].map((t) => asksFor(says(["football"], ""), t))).toEqual([true, false]);
    expect(asksFor({ says: null }, burrow)).toBe(false);
    expect(asksFor({ says: null, wants: new Set([burrow.key]) }, burrow)).toBe(true);
  });
  it("counts the kind of card they write of: alt arts, vintage holos, rookies, slabs", () => {
    const named = (b: Partial<Buying>, ts: Thing[]) => ts.filter((t) => asksFor({ says: cleanBuying(b) }, t)).map((t) => t.name);
    const gengar = card("Gengar VMAX Alt", "Pokemon", "Fusion Strike", 2021), mew = card("Mew VMAX", "Pokemon", "Fusion Strike", 2021, { variant: "Alternate Art" }), plain = card("Boltund V", "Pokemon", "Fusion Strike", 2021), full = card("Marnie", "Pokemon", "Champion's Path", 2020, { variant: "Full Art" });
    const lapras = card("Lapras", "Pokemon", "Fossil", 1999, { variant: "Holo" }), reverse = card("Eevee", "Pokemon", "Brilliant Stars", 2022, { variant: "Reverse Holo" }), op = card("Shanks", "One Piece", "OP01", 2022, { variant: "Alternate Art" }), espeon = card("Espeon V", "Pokemon", "Fusion Strike", 2021);
    const poke = [gengar, mew, plain, full, lapras, reverse, op, espeon], b = { kinds: ["pokemon:new"], names: ["Umbreon", "Evolving Skies"] };
    // What Paldea Pulls writes in the demo.
    expect(named({ ...b, line: "Eeveelutions all day. Bring me the alt arts you are tired of looking at." }, poke)).toEqual(["Gengar VMAX Alt", "Mew VMAX", "Espeon V"]);
    for (const line of ["alt art", "Alternate arts please", "I still need nice alt arts", "Alts, any condition", "Sword and Shield alt arts"]) expect([line, named({ ...b, line }, poke)]).toEqual([line, ["Gengar VMAX Alt", "Mew VMAX"]]);
    expect(named({ ...b, line: "Full and alt arts" }, poke)).toEqual(["Gengar VMAX Alt", "Mew VMAX", "Marnie"]);
    expect(named({ ...b, line: "Gengar alt arts" }, poke)).toEqual(["Gengar VMAX Alt"]);
    for (const line of ["Alt arts from Crown Zenith", "No alt arts, thank you", "Alt arts, I will have a look"]) expect([line, named({ ...b, line }, poke)]).toEqual([line, []]);
    // Only a game that they buy.
    expect(named({ kinds: ["one piece"], line: "Alt arts" }, poke)).toEqual(["Shanks"]);
    expect(named({ kinds: ["pokemon:old", "pokemon:new"], line: "Vintage holos" }, poke)).toEqual(["Lapras"]);
    expect(named({ kinds: ["pokemon:old", "pokemon:new"], line: "Reverse holos" }, poke)).toEqual(["Eevee"]);
    const luka = card("Luka Doncic", "Basketball", "Prizm", 2018, { variant: "Rookie" }), trae = card("Trae Young RC", "Basketball", "Optic", 2018, { grader: "PSA" }), curry = card("Stephen Curry", "Basketball", "Hoops", 2019, { grader: "PSA" }), stroud = card("CJ Stroud", "Football", "Prizm", 2023, { variant: "Rookie" });
    const hoops = [luka, trae, curry, stroud], ball = (line: string, more: Partial<Buying> = {}) => named({ kinds: ["basketball"], line, ...more }, hoops);
    expect([ball("Rookies"), ball("RCs and slabs"), ball("Luka rookies"), ball("rookies and autos of Luka")]).toEqual([["Luka Doncic", "Trae Young RC"], ["Luka Doncic", "Trae Young RC", "Stephen Curry"], ["Luka Doncic"], ["Luka Doncic"]]);
    // A limit is no wish, and "I will look" is what the page says anyway.
    expect([ball("Slabs only."), ball("Cade first. Rookies of anybody else, I will look."), ball("Rookies", { kinds: ["hockey"] })]).toEqual([[], [], []]);
  });
  it("tells a sure table from a maybe, whether they take trades, and who comes later because nobody is there", () => {
    expect(stopSays({ why: "says", trades: true, away: null, ...one, named: ["c1"] }, false)).toEqual({ want: "They want this.", trade: "They take trades.", back: "" });
    expect(stopSays({ why: "deals", ...one, trades: false, away: { about: "2:30", until: 870 } as never }, true)).toEqual({ want: "Maybe: they have not said if they want this.", trade: "No card in their case is marked for trade.", back: "Back about 2:30, so later." });
    // The first stop is not later than anything, "not today" has its own words, and a copy from before says nothing of trades.
    expect(stopSays({ why: "says", ...one, away: { about: "2:30" } as never }, false)).toMatchObject({ trade: "", back: "" });
    expect(stopSays({ why: "says", ...one, away: { about: "not today" } as never }, true).back).toBe("");
  });
});

describe("words for how a card is", () => {
  const ash = card("Ash Blossom & Joyous Spring", "Yu-Gi-Oh", "Maximum Crisis", 2017, { variant: "1st Edition" }), lugia = card("Lugia", "Pokemon", "Neo Genesis", 2000, { variant: "1st Edition" });
  const vault = dealer(1, { "pokemon:old": 200 }, { name: "Vintage Vault", says: says({ kinds: ["pokemon:old"], names: ["Neo Genesis", "1st Edition"] }) }), shelf = dealer(2, { "yu gi oh": 60 }, { name: "Millennium Shelf", booth: "B03" });
  it("do not ask for a game that a table does not take", () => {
    expect([asksFor(vault, ash), asksFor(vault, lugia)]).toEqual([false, true]);
    expect(chooseTables([ash], [vault, shelf]).stops[0].id).toBe(2);
    expect(fitOf(vault, ash)).toBeNull();
  });
  it("a player is asked for by name, whatever else the table buys, and a word of one game is not one of another", () => {
    const b = dealer(3, { football: 50 }, { says: says({ kinds: ["football"], names: ["Barry Sanders", "Michael Jordan"] }) });
    expect(asksFor(b, card("Michael Jordan", "Basketball", "Fleer", 1986))).toBe(true);
    const lorcana = dealer(4, { lorcana: 50 }, { says: says({ kinds: ["lorcana"], names: ["Enchanted"] }) });
    expect(asksFor(lorcana, card("Enchanted Evening", "Magic", "Shadowmoor", 2008))).toBe(false);
  });
});

import "@/lib/search/all";
import { describe, expect, it } from "vitest";
import { NO_BUYING, thingOfCard, thingOfLine, type Buying, type KindCard } from "./kinds";
import { leavesOut, limitsOf } from "./limits";
import { asksFor, chooseTables, fitOf, type Dealer } from "./match";
import { isUnclear, readTyped, withSport } from "./typed";

const card = (over: Partial<KindCard> & { name: string }, cents: number | null = null) => thingOfCard({ id: 1, quantity: 1, category: "", set_name: "", year: null, card_number: "", variant: "", condition: "", grader: "", grade: "", ...over }, cents);
const typed = (name: string) => readTyped(card({ name }), name);

describe("a card written in one line", () => {
  it("is what the filled-in card is", () => {
    const pairs: [string, Partial<KindCard>][] = [
      ["gengar vmax alt fusion strike lp", { name: "Gengar VMAX", set_name: "Fusion Strike", card_number: "271/264", year: 2021 }], ["charizard ex 199/165", { name: "Charizard ex", set_name: "151", card_number: "199/165", year: 2023 }],
      ["rayquaza v alt evolving skies", { name: "Rayquaza V", set_name: "Evolving Skies", card_number: "194/203", year: 2021 }], ["moonbreon", { name: "Umbreon VMAX", set_name: "Evolving Skies", card_number: "215/203", year: 2021 }], ["zard base set 4/102", { name: "Charizard", set_name: "Base Set", card_number: "4/102", year: 1999 }],
    ];
    for (const [said, full] of pairs) {
      const a = typed(said), b = card({ category: "Pokemon", ...full } as KindCard);
      expect([a.kinds, a.era, a.set], said).toEqual([b.kinds, b.era, b.set]);
    }
  });
  it("is new without a set, when only new cards are called that", () => {
    for (const s of ["iono sir", "mew vmax alt", "gardevoir ex sir", "greninja ex sir", "grenninja ex sir", "giratina v alt"]) expect(typed(s).kinds, s).toEqual(["pokemon:new"]);
    expect(typed("gengar vmax psa 10").slab).toBe(true);
    expect(readTyped(thingOfLine("l1", "charizard ex 199/165"), "charizard ex 199/165").kinds).toEqual(["pokemon:new"]);
  });
  it("is asked about when the words do not say", () => {
    for (const s of ["charizard", "pikachu holo", "charizard ex", "some card", "joe burrow", "snorlax 27/64"]) expect(isUnclear(typed(s)), s).toBe(true);
    // The hall knows him, as its search does.
    expect(readTyped(card({ name: "joe burrow" }), "joe burrow", () => ({ kinds: ["football"], era: "new", set: "", setName: "", year: null })).kinds).toEqual(["football"]);
    expect(isUnclear(card({ name: "Vaporeon", category: "Pokemon", set_name: "Jungle" }))).toBe(false);
  });
});

describe("what a sentence leaves out", () => {
  const burrow = card({ name: "Joe Burrow", category: "Football", set_name: "2020 Panini Prizm", year: 2020, grader: "PSA", grade: "10" }), jordan = card({ name: "Michael Jordan", category: "Basketball", set_name: "1986 Fleer", year: 1986, grader: "PSA", grade: "7" });
  const clark = card({ name: "Caitlin Clark", category: "Basketball", set_name: "Prizm WNBA", year: 2024 }), sanders = card({ name: "Barry Sanders", category: "Football", set_name: "Score", year: 1989 });
  const out = (line: string, t = burrow) => leavesOut(limitsOf(line), t);
  it("reads years, the women's game, form, town and sport", () => {
    expect([out("Football before 2000. I am filling pages."), out("Football before 2000.", sanders)]).toEqual([true, false]);
    expect([out("Women’s basketball. Nobody else asks, so ask me.", jordan), out("Women’s basketball. Nobody else asks, so ask me.", clark), out("Men's and women's basketball", jordan), out("Women's too", jordan)]).toEqual([true, false, false, false]);
    expect([out("2018 class and up."), out("2018 class and up.", jordan), out("1980 to 1999", jordan), out("Nineties only")]).toEqual([false, true, false, true]);
    expect([out("Slabs only.", sanders), out("No raw, please", sanders), out("Raw only"), out("PSA, BGS, CGC")]).toEqual([true, true, true, false]);
    expect(out("Detroit football", burrow)).toBe(true);
    expect(out("Fifties and sixties baseball. Creases are fine.", card({ name: "Gordie Howe", category: "Hockey", set_name: "Parkhurst", year: 1955 }))).toBe(true);
  });
  it("sends old sports to whoever asks for the player or buys the sport, and never against the words", () => {
    const lot = table(1, { kinds: ["sport:old"], names: ["Kaline"], form: "raw", line: "Fifties and sixties baseball. Creases are fine, trimming is not." });
    const old = (text: string, sport = "", kind = "sport:old") => withSport(readTyped(thingOfLine("l1", text, kind), text), text, () => (sport ? { kinds: [sport], era: "", set: "", setName: "", year: null } : null));
    for (const s of ["1965 Topps Al Kaline", "1966 Topps Al Kaline raw", "1960s Al Kaline", "Kaline"]) for (const sport of ["", "baseball"]) {
      const c = chooseTables([old(s, sport)], [lot]);
      expect(c.stops.map((x) => [x.id, x.cards]), s).toEqual([[1, ["l1"]]]);
      expect(asksFor(lot, old(s, sport)), s).toBe(true);
    }
    expect(fitOf(lot, old("1965 Topps Roberto Clemente", "baseball"))?.why).toBe("says");
    // Slabs, other years, another sport, and a sport nobody knows.
    for (const t of [old("1965 Topps Al Kaline PSA 6"), old("1955 Parkhurst Gordie Howe", "hockey"), old("1965 Topps something")]) expect(fitOf(lot, t), t.name).toBeNull();
    // Sixties are what they have most of, and "before 1980" is what they tapped: they will have a look, and did not ask for it.
    const bench = old("1972 Topps Johnny Bench");
    expect(bench.kinds).toEqual(["baseball", "sport:old"]);
    expect([fitOf(lot, bench)?.why, asksFor(lot, bench)]).toEqual(["says", false]);
    expect(fitOf(lot, bench)!.f).toBeLessThan(fitOf(lot, old("1965 Topps Johnny Bench"))!.f);
    expect(fitOf(table(2, { kinds: ["baseball"], line: "Tigers first." }), bench)?.why).toBe("says");
    for (const line of ["Sixties baseball only", "Baseball before 1970"]) expect(fitOf(table(3, { kinds: ["sport:old"], line }), bench), line).toBeNull();
    expect(fitOf(lot, old("1986 Topps Baseball Pete Rose", "", "baseball"))).toBeNull();
    // "As it says", and a rookie.
    const rookie = old("1954 Topps Al Kaline rookie", "", "");
    expect([rookie.kinds, asksFor(lot, rookie), asksFor(table(2, { kinds: ["baseball"], line: "" }), rookie)]).toEqual([["baseball", "sport:old"], true, true]);
    // Asked for by name, and not in this sport.
    expect(fitOf(lot, old("1965 Kaline", "football"))).toBeNull();
    const words = (s: string) => { let asked = ""; withSport(thingOfLine("l1", s, "sport:old"), s, (w) => { asked = w; return null; }); return asked; };
    expect(["1965 Topps Norm Cash raw", "1960s Norm Cash rookie"].map(words)).toEqual(["norm cash", "norm cash"]);
  });
  it("leaves nothing out when it is not sure", () => {
    for (const s of ["", "Lions, any year, any shape. Other quarterbacks if they are slabbed.", "Lions and Tigers first. Rookies and autos of anybody else, I will look.", "WOTC holos, any condition.", "Since 1998 at this show. Football of all years", "Eeveelutions all day"]) for (const t of [burrow, jordan, sanders]) expect(leavesOut(limitsOf(s), t), s).toBe(false);
  });
  const says = (b: Partial<Buying>): Buying => ({ ...NO_BUYING, ...b });
  const table = (id: number, b: Partial<Buying>): Dealer => ({ id, name: `D${id}`, booth: "", says: says(b), full: false, total: 50, slabs: 10, kinds: new Map(), eras: new Map(), sets: new Map() });
  it("sends nobody to a table against its own words", () => {
    const cards = [burrow, jordan].map((t, i) => ({ ...t, key: `c${i + 1}` }));
    const c = chooseTables(cards, [table(1, { kinds: ["football"], line: "Football before 2000." }), table(2, { kinds: ["basketball"], names: ["WNBA"], line: "Women’s basketball." }), table(3, { kinds: ["basketball"], form: "slab", line: "Slabs only." })]);
    expect(c.stops.map((s) => [s.id, s.cards, s.also])).toEqual([[3, ["c2"], []]]);
    expect(c.none.map((n) => n.key)).toEqual(["c1"]);
  });
  it("sends a single card to a bulk table only when nobody else would look, and bulk always", () => {
    const bulk = table(1, { kinds: ["pokemon:new"], bulk: true, form: "raw", line: "Bulk by the box." }), modern = table(2, { kinds: ["pokemon:new"], line: "Alt arts" }), gengar = { ...typed("gengar vmax alt fusion strike lp"), key: "c1" };
    const pile = { ...thingOfLine("l1", "two boxes of Sword and Shield bulk") };
    expect(chooseTables([gengar], [bulk, modern]).stops.map((s) => s.id)).toEqual([2]);
    expect(chooseTables([gengar], [bulk]).stops.map((s) => s.id)).toEqual([1]);
    expect(chooseTables([gengar, pile], [bulk, modern]).stops.map((s) => [s.id, s.cards, s.also]).sort()).toEqual([[1, ["l1"], []], [2, ["c1"], []]]);
    expect(fitOf(bulk, pile)?.last).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import "./all";
import { askedIn, isQuestion, languageIn, understand, type Asking } from "./ask";
import { cardSearchText } from "@/lib/db/text";
import { meantAmong } from "./correct";
import { EN } from "./data/species";
import { TYPES, typesOf } from "./data/pokemon-types";
import { matchesNeedles, searchNeedles } from "./match";
import { isOfType } from "./names";
import { readPlace } from "./place";
import { letterOf, typeIn, type PokemonType } from "./types";
import { wishWords } from "./wishes";

const map = parseFloorMap({
  ...addRows({ ...EMPTY_MAP, cols: 27, rows: 16 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" }),
  landmarks: [{ kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }],
});
const vendors = [["The Ortegas", "D09"], ["Old Rod Vintage", "B07"], ["Vintage Vault", "A12"]].map(([name, booth], id) => ({ id, name, booth }));
const card = (name: string, category = "Pokemon", set_name = "Base Set", variant = "") => ({ name, category, set_name, variant, card_number: "", year: 1999, grader: "", grade: "", condition: "", cert_number: "" });
const cards = [card("Charizard"), card("Gyarados"), card("Pikachu", "Pokemon", "Jungle", "Japanese"), card("Pikachu", "Pokemon", "Jungle", "1st Edition"), card("Son Goku", "Dragon Ball"), card("Connor Bedard", "Hockey"), card("Fire Energy")];
const texts = cards.map(cardSearchText), finds = (q: string) => { const n = searchNeedles(q); return Boolean(n?.length) && texts.some((t) => matchesNeedles(t, n)); };
const at: Asking = { place: (q) => readPlace(q, map, vendors), finds, meant: (q) => meantAmong(q, cards, texts), has: (t) => cards.some((c) => isOfType(c.name, letterOf(t))), kinds: ["Pokemon", "Hockey"] };
const ask = (q: string) => understand(q, finds(q), at);
/** What a person gets, without the words it came from. */
const shown = (q: string) => { const u = ask(q); return { spot: u.spot, words: u.spot ? "" : u.meant?.found ? u.meant.q.toLowerCase() : u.words.toLowerCase(), wishes: u.wishes, lost: u.lost }; };

describe("what people ask", () => {
  it.each([
    ["where is D09", "D09"], ["Where's booth D09?", "D09"], ["who is at D09", "D09"], ["how do i get to D09 please", "D09"], ["where is the bathroom", "bathroom"], ["Hi, where are the toilets?", "toilets"], ["where is the exit", "exit"],
    ["B07 back", "B07"], ["when is B07 back", "B07"], ["is B07 back yet", "B07"], ["where are the ortegas", "the ortegas"], ["not happy", "refund"], ["I am not happy with a vendor", "refund"], ["found a card", "lost card"], ["i found a wallet", "refund"],
    ["my grandfather’s box", "grandfather"], ["grandfather box", "grandfather"], ["sell my cards", "grandfather"], ["found a box", "grandfather"], ["where can I sell my cards", "grandfather"], ["Found a box of cards?", "grandfather"], ["my son wants to trade", "kids"], ["for my daughter", "kids"],
    ["birthday present", "gift"], ["dollar box", "dollar bin"], ["where are the dollar boxes", "dollar box"],
    ["do you have charizard", "charizard"], ["looking for a Charizard", "charizard"], ["where is Charizard", "charizard"], ["carte Bedard", "bedard"], ["avez-vous Dracaufeu", "dracaufeu"], ["je cherche des cartes Bedard", "bedard"], ["water type", "water pokemon"],
  ])("%s is %s", (long, short) => {
    const { spot, ...rest } = shown(short), l = shown(long);
    expect(l).toMatchObject(rest);
    expect(l.spot && { ...l.spot, whole: true }).toEqual(spot && { ...spot, whole: true });
    // Never "Nobody has listed": there is a place, a card or a kind of card.
    expect(Boolean(l.spot || l.wishes || finds(l.words))).toBe(true);
  });
  it("reads a present for a child as cards for what is in the pocket, and the tables that are glad to see kids", () => {
    const u = ask("Pokemon present for 9 year old, $40");
    expect([u.words, wishWords(u.wishes!), u.spot]).toMatchObject(["Pokemon", ["$40 or less", "for sale here"], { kids: true, whole: false }]);
    expect(ask("Charizard for a child under 40 dollars")).toMatchObject({ words: "Charizard", wishes: { max: 40, buy: true }, spot: { kids: true } });
    expect(ask("present for a 9 year old").spot).toMatchObject({ kids: true, gift: true, whole: true });
    expect(ask("pikachu for my grandson")).toMatchObject({ meant: { q: "pikachu", found: true }, spot: { kids: true } });
  });
  it("changes nothing where the words as typed find a card or name a place", () => {
    for (const q of ["charizard", "Son Goku", "fire", "base set", "gyarados jungle".split(" ")[0]]) expect(ask(q), q).toEqual({ spot: null, wishes: null, words: q, meant: null, lost: false });
    expect(ask("D09")).toMatchObject({ words: "D09", spot: { booth: "D09" }, wishes: null });
    for (const q of ["lost origin", "stage 1", "corner", "The Ringmaster", "Kid Icarus", "Gift Box Pikachu Promo".replace("Pikachu ", ""), "black lotus"]) expect(ask(q).spot, q).toBeNull();
    expect(askedIn("The Ringmaster")).toBeNull();
    expect(askedIn("blank back mantle")).toBeNull();
  });
  it("puts a slip right inside a question, and says nothing about cards when nothing here answers it", () => {
    expect(ask("where is charzard")).toMatchObject({ meant: { q: "charizard", found: true }, lost: false });
    expect(ask("where is the parking")).toMatchObject({ lost: true, spot: null });
    expect(ask("when does it close")).toMatchObject({ lost: true });
    expect(ask("do you have any cards")).toMatchObject({ lost: true });
    expect(ask("do you have blastoise")).toMatchObject({ words: "blastoise", lost: false });
    expect([isQuestion("where is d9"), isQuestion("do you have mew"), isQuestion("whirlipede")]).toEqual([true, false, false]);
  });
  it("knows French words for what is on a card", () => {
    const same = (a: string, b: string) => expect(cards.filter((_, i) => matchesNeedles(texts[i], searchNeedles(a))), a).toEqual(cards.filter((_, i) => matchesNeedles(texts[i], searchNeedles(b))));
    for (const q of ["Pikachu japonais", "pikachu japonaise"]) same(q, "pikachu japanese");
    for (const q of ["Pikachu 1ère édition", "pikachu 1re edition", "pikachu première édition"]) same(q, "pikachu 1st edition");
    expect(finds("japonais")).toBe(true);
    expect([languageIn("Pikachu français"), languageIn("French"), languageIn("charizard")]).toEqual([{ word: "french", name: "French", rest: "Pikachu" }, { word: "french", name: "French", rest: "" }, null]);
  });
});

describe("Pokemon by type", () => {
  const is = (name: string) => [...typesOf(name)].map((l) => (Object.entries({ n: "normal", f: "fire", w: "water", e: "electric", g: "grass", i: "ice", k: "fighting", p: "poison", u: "ground", y: "flying", s: "psychic", b: "bug", r: "rock", h: "ghost", d: "dragon", a: "dark", m: "steel", q: "fairy" }).find(([k]) => k === l)?.[1])).join(" ");
  it("has every one of them, up to the ninth generation", () => {
    expect(TYPES.length).toBe(EN.split("|").length * 2);
    expect(TYPES).toMatch(/^(?:[nfwegikpuysbrhdamq][nfwegikpuysbrhdamq.])+$/);
    expect(EN.split("|").filter((n) => !typesOf(n))).toEqual([]);
  });
  it.each([
    ["Bulbasaur", "grass poison"], ["Charizard", "fire flying"], ["Blastoise", "water"], ["Pikachu", "electric"], ["Nidoking", "poison ground"], ["Clefairy", "fairy"], ["Gyarados", "water flying"], ["Vaporeon", "water"], ["Mewtwo", "psychic"], ["Dragonite", "dragon flying"],
    ["Umbreon", "dark"], ["Tyranitar", "rock dark"], ["Lugia", "psychic flying"], ["Scizor", "bug steel"], ["Gardevoir", "psychic fairy"], ["Shedinja", "bug ghost"], ["Metagross", "steel psychic"], ["Rayquaza", "dragon flying"], ["Deoxys", "psychic"],
    ["Lucario", "fighting steel"], ["Garchomp", "dragon ground"], ["Giratina", "ghost dragon"], ["Arceus", "normal"], ["Zoroark", "dark"], ["Chandelure", "ghost fire"], ["Hydreigon", "dark dragon"], ["Volcarona", "bug fire"], ["Greninja", "water dark"], ["Aegislash", "steel ghost"], ["Sylveon", "fairy"],
    ["Mimikyu", "ghost fairy"], ["Decidueye", "grass ghost"], ["Toxapex", "poison water"], ["Melmetal", "steel"], ["Dragapult", "dragon ghost"], ["Zacian", "fairy"], ["Corviknight", "flying steel"], ["Enamorus", "fairy flying"],
    ["Meowscarada", "grass dark"], ["Skeledirge", "fire ghost"], ["Quaquaval", "water fighting"], ["Tinkaton", "fairy steel"], ["Koraidon", "fighting dragon"], ["Miraidon", "electric dragon"], ["Iron Valiant", "fairy fighting"], ["Pecharunt", "poison ghost"],
    ["Dark Blastoise", "water"], ["Misty’s Gyarados", "water flying"], ["Alolan Vulpix", "ice"], ["Galarian Rapidash VMAX", "psychic fairy"], ["Hisuian Zoroark VSTAR", "normal ghost"], ["Professor Oak", ""], ["Fire Energy", ""],
  ])("%s is %s", (name, types) => expect(is(name)).toBe(types));
  it("agrees with the list from PokeAPI on every dragon, ghost and bug", async () => {
    const { TYPE } = await import("@/lib/kids/species-data");
    const wrong = EN.split("|").filter((n, i) => { const t = typesOf(n), said = { d: "d", g: "h", b: "b" }[TYPE[i]]; return said ? !t.includes(said) : /[dhb]/.test(t); });
    expect(wrong).toEqual([]);
  });
  it("hears a type, and leaves words that only look like one", () => {
    const type = (q: string): [PokemonType, string, boolean] | null => { const t = typeIn(q); return t && [t.type, t.q, t.sure]; };
    expect(["water type", "Water-Type Pokemon", "type fire", "water", "lightning pokemon", "dark type charizard"].map(type)).toEqual([["water", "", true], ["water", "", true], ["fire", "", true], ["water", "", false], ["electric", "", false], ["dark", "charizard", true]]);
    for (const q of ["fire energy", "dark charizard", "ice cube", "charizard", "prototype water"]) expect(type(q), q).toBeNull();
  });
  it("shows a type where the word is on no card", () => {
    expect(ask("water")).toMatchObject({ words: "", wishes: { type: "water" } });
    expect(ask("bug").wishes).toBeNull();
    expect(ask("water type under $10")).toMatchObject({ words: "", wishes: { type: "water", max: 10, buy: true } });
  });
});

describe("a question comes to an end", () => {
  /** How often the hall was asked for one search. */
  const asked = (q: string) => {
    let n = 0;
    const count = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A): R => { if (++n > 60) throw new Error(`does not end: ${q}`); return f(...a); };
    understand(q, finds(q), { ...at, place: count(at.place), finds: count(at.finds), meant: count(at.meant) });
    return n;
  };
  it("whatever is said around it, and in whatever order", () => {
    const front = ["", "when are ", "where is ", "hi, ", "do you have ", "is ", "The vendor at B07 is not there, when are "], middle = ["", "they", "it", "he", "B07", "the vendor", "Charizard", "my son", "a gift", "carte", "water type"];
    const end = ["", " back", " coming back", " back yet", " here", " please", " back please back", " for my son", ", $40", " back $40"], last = ["", "?", " ?!", ","];
    for (const a of front) for (const b of middle) for (const c of end) for (const d of last) asked(a + b + c + d);
    for (const q of ["The vendor at B07 is not there, when are they back?", "The man at booth B07 is not there, when is he coming back?", "when are they back?", "back", "back back back"]) expect(asked(q), q).toBeLessThan(25);
  });
});

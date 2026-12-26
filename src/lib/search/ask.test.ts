import { describe, expect, it } from "vitest";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import "./all";
import { askedIn, isQuestion, languageIn, searchFor, understand, type Asking } from "./ask";
import { cardSearchText } from "@/lib/db/text";
import { meantAmong, scopeAmong } from "./correct";
import { EN } from "./data/species";
import { TYPES, typesOf } from "./data/pokemon-types";
import { EITHER, matchesNeedles, searchNeedles } from "./match";
import { isOfType } from "./names";
import { readPlace } from "./place";
import { letterOf, searchText, typeIn, withoutArticle, type PokemonType } from "./types";
import { wishWords } from "./wishes";

const map = parseFloorMap({
  ...addRows({ ...EMPTY_MAP, cols: 27, rows: 16 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" }),
  landmarks: [{ kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }],
});
const vendors = [["The Ortegas", "D09"], ["Old Rod Vintage", "B07"], ["Vintage Vault", "A12"]].map(([name, booth], id) => ({ id, name, booth }));
const card = (name: string, category = "Pokemon", set_name = "Base Set", variant = "") => ({ name, category, set_name, variant, card_number: "", year: 1999, grader: "", grade: "", condition: "", cert_number: "" });
const cards = [card("Charizard"), card("Gyarados"), card("Pikachu", "Pokemon", "Jungle", "Japanese"), card("Pikachu", "Pokemon", "Jungle", "1st Edition"), card("Son Goku", "Dragon Ball"), card("Connor Bedard", "Hockey"), card("Fire Energy")];
const texts = cards.map(cardSearchText), finds = (q: string) => { const n = searchNeedles(q); return Boolean(n?.length) && texts.some((t) => matchesNeedles(t, n)); };
const at: Asking = { place: (q) => readPlace(q, map, vendors), finds, meant: (q) => meantAmong(q, cards, texts), has: (t) => cards.some((c) => isOfType(c.name, letterOf(t))), kinds: ["Pokemon", "Hockey"], names: scopeAmong(cards).names, vendors };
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
  it("hears what a child loves, however it is said", () => {
    for (const q of ["birthday gift for my grandson who loves Charizard", "my grandson loves Charizard", "for a girl who is really into Charizard", "he is crazy about Charizard", "my son's favorite is Charizard", "my grandson is 9 and loves Charizard", "I love charizard", "present for my niece, she collects Charizard"])
      expect(ask(q), q).toMatchObject({ meant: { q: expect.stringMatching(/^charizard$/i), found: true }, lost: false });
    expect(ask("birthday gift for my grandson who loves Charizard").spot).toMatchObject({ kids: true });
    expect(ask("gift for a boy who likes Pikachu, $40")).toMatchObject({ words: "Pikachu", wishes: { max: 40, buy: true }, spot: { kids: true } });
  });
  it("looks for a name before anything is read out of it", () => {
    const loves = [...vendors, { id: 7, name: "Rosa Loves", booth: "A01" }, { id: 8, name: "Loves Baseball", booth: "A02" }, { id: 9, name: "Charizard and Pikachu", booth: "A03" }], both = card("Charizard and Pikachu");
    const there = (q: string, more: typeof cards = []) => {
      const all = [...cards, ...more], text = all.map(cardSearchText), finds = (s: string) => { const n = searchNeedles(s); return Boolean(n?.length) && text.some((t) => matchesNeedles(t, n)); };
      return understand(q, finds(q), { ...at, vendors: more.length ? vendors : loves, place: (s) => readPlace(s, map, more.length ? vendors : loves), finds, meant: (s) => meantAmong(s, all, text) });
    };
    expect(there("Rosa Loves").spot).toMatchObject({ vendors: [{ name: "Rosa Loves" }], whole: true });
    expect(there("where is Rosa Loves").spot).toMatchObject({ vendors: [{ name: "Rosa Loves" }] });
    expect(there("who is Loves Baseball").spot).toMatchObject({ vendors: [{ name: "Loves Baseball" }] });
    expect(there("Charizard and Pikachu")).toMatchObject({ spot: { vendors: [{ name: "Charizard and Pikachu" }] }, words: "Charizard and Pikachu" });
    expect(there("Charizard and Pikachu", [both])).toEqual({ spot: null, wishes: null, words: "Charizard and Pikachu", meant: null, lost: false });
    expect(there("Charizard and Pikachu under $40", [both])).toMatchObject({ wishes: { max: 40 }, words: "Charizard Pikachu" });
    expect(there("Charizard and Pikachu under $40", [both]).any).toBeUndefined();
    // The one card with both names is there, and "or" asks for either.
    expect(there("Charizard or Pikachu", [both]).any).toEqual(["Charizard", "Pikachu"]);
  });
  it("shows both when each of two things is here", () => {
    const any = (q: string) => ask(q).any;
    for (const q of ["Pikachu or Charizard", "pikachu and charizard", "Pikachu & Charizard", "a Pikachu or a Charizard", "where are Pikachu and Charizard", "my son loves Pikachu and Charizard", "do you have pikachu or charizard cards"]) expect(any(q)?.map((x) => x.toLowerCase()), q).toEqual(["pikachu", "charizard"]);
    expect(ask("Pikachu or Charizard under 40 dollars")).toMatchObject({ any: ["Pikachu", "Charizard"], words: "Pikachu or Charizard", wishes: { max: 40, buy: true } });
    expect(any("Pikachu, Gyarados or Charizard")).toHaveLength(3);
    expect(any("pikachu or charzard")).toEqual(["pikachu", "charizard"]);
    expect(searchFor(ask("Pikachu or Charizard"))).toBe(`Pikachu${EITHER}Charizard`);
    expect(cards.filter((_, i) => matchesNeedles(texts[i], searchNeedles(searchFor(ask("Pikachu or Charizard"))))).map((c) => c.name)).toEqual(["Charizard", "Pikachu", "Pikachu"]);
    expect(ask("The Ortegas and Vintage Vault").spot?.vendors.map((v) => v.name)).toEqual(["The Ortegas", "Vintage Vault"]);
    expect(ask("Charizard and the Ortegas")).toMatchObject({ meant: null, words: "Charizard", spot: { vendors: [{ name: "The Ortegas" }] } });
    // Of two only one is here.
    expect(ask("Pikachu or Blastoise")).toMatchObject({ meant: { q: "Pikachu", found: true } });
    expect(ask("Pikachu and Blastoise")).toMatchObject({ meant: { q: "Pikachu", found: true } });
    for (const q of ["Bonnie and Pikachu", "Sword and Shield", "psa 9 or 10", "charizard or holo", "Pikachu and", "or", "and or and"]) expect(any(q), q).toBeUndefined();
  });
  it("takes a comma, or nothing at all between two Pokemon, for two things", () => {
    for (const q of ["Pikachu, Charizard", "Pikachu Charizard", "pikachu charizard cards", "Pikachu Charizard under $40"]) expect(ask(q).any?.map((x) => x.toLowerCase()), q).toEqual(["pikachu", "charizard"]);
    expect(ask("Pikachu Charizard under $40").wishes).toMatchObject({ max: 40 });
    for (const q of ["Charizard holo", "charizard base set", "Charizard, holo", "Pikachu something"]) expect(ask(q).any, q).toBeUndefined();
  });
  it("shows what a table has when its name stands beside a card", () => {
    for (const q of ["vintage vault charizard", "Charizard at Vintage Vault", "does Vintage Vault have a Charizard?", "Vintage Vault’s charizard", "Charizard and the Vintage Vault"]) {
      const u = ask(q);
      expect(u.tables?.map((v) => v.name), q).toEqual(["Vintage Vault"]);
      expect(u.wishes, q).toBeNull();
      expect(searchFor(u).toLowerCase(), q).toBe("charizard");
      expect(u.spot, q).toMatchObject({ vendors: [{ name: "Vintage Vault" }], whole: false });
    }
    expect(ask("ortegas pikachu or charizard under $40")).toMatchObject({ tables: [{ name: "The Ortegas" }], any: ["pikachu", "charizard"], wishes: { max: 40 } });
    expect(ask("graded charizard vintage vault")).toMatchObject({ tables: [{ name: "Vintage Vault" }], wishes: { graded: true } });
    for (const q of ["Vintage Vault", "where is Vintage Vault", "vintage charizard", "vault charizard", "Vintage Vault nonsense"]) expect(ask(q).tables, q).toBeUndefined();
  });
  it("takes graded and vintage for part of a name when nothing is called the rest", () => {
    expect(ask("Slab City Hobby")).toMatchObject({ words: "Slab City Hobby", wishes: null, spot: null });
    expect(ask("Vintage Corner")).toMatchObject({ words: "Vintage Corner", wishes: null });
    for (const q of ["slab", "graded charizard", "graded charzard", "graded Raichu"]) expect(ask(q).wishes, q).toEqual({ graded: true });
    expect(ask("City Hobby under $40").wishes).toMatchObject({ max: 40 });
  });
  it("answers whole sentences like the one word they mean", () => {
    for (const [long, short] of [
      ["The vendor at B07 is not there, when are they back?", "B07"], ["nobody is at booth D09", "D09"], ["Where do beginners go?", "beginners"], ["where do beginners go to trade", "beginners"], ["That vendor sold me something and I am not happy", "not happy"], ["the card I bought here is fake", "not happy"],
      ["where can I get a card graded", "grading"], ["who grades cards here", "grading"], ["I want my card graded", "grading"], ["get my card graded", "grading"], ["get card graded", "grading"], ["I want my Charizard graded", "grading"], ["I need these slabbed", "grading"], ["can somebody grade my card", "grading"], ["where can I send a card to PSA", "grading"], ["I have a box from my grandfather, who buys that?", "grandfather box"],
    ]) expect({ ...ask(long), words: "" }, long).toEqual({ ...ask(short), words: "" });
    for (const q of ["graded Charizard", "where can I get a graded Charizard", "do you have Charizard graded", "who has charizard graded", "graded cards"]) expect(ask(q), q).toMatchObject({ spot: null, wishes: { graded: true } });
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
    // Was "lost" until the door times became an answer (judge 5, B1).
    expect(ask("when does it close")).toMatchObject({ lost: false, spot: { hours: true } });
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

describe("the kinds of Pokemon, said another way", () => {
  it("in whatever order", () => {
    for (const q of ["pokemon water", "water pokemon", "cards water", "pokemon cards water"]) expect(ask(q), q).toMatchObject({ words: "", wishes: { type: "water" } });
  });
  it("with an article, as a child says it", () => {
    expect(["a water pokemon", "A Dragon", "some fire type cards", "une water pokemon"].map(withoutArticle)).toEqual(["water pokemon", "Dragon", "fire type cards", "water pokemon"]);
    for (const q of ["a water energy", "The Ortegas", "a", "a ", "Dark Charizard", "a dark type charizard", "water"]) expect(withoutArticle(q)).toBe(q);
  });
  it("and two of them", () => {
    for (const q of ["water or fire", "water, fire pokemon", "pokemon water and fire"]) expect(ask(q), q).toMatchObject({ words: "", wishes: { type: "water" }, types: ["water", "fire"], lost: false });
    expect(ask("fire or bug")).toMatchObject({ wishes: { type: "fire" } });
    expect(ask("fire or bug").types).toBeUndefined();
    expect(ask("Charizard or fire").types).toBeUndefined();
  });
});

describe("the last thing tried: a name that is here", () => {
  it.each([
    ["Charizard, what can I get for 30 dollars?", { words: "Charizard", wishes: { max: 30 } }], ["she is turning 9 and loves Pikachu", { words: "Pikachu" }], ["My granddaughter is turning 9 and she is crazy about Pikachu and Charizard", { any: ["Pikachu", "Charizard"] }],
    ["what would a Gyarados cost me", { words: "Gyarados" }], ["Son Goku is what he wants", { words: "Son Goku" }],
  ])("%s", (q, right) => { expect(ask(q)).toMatchObject({ ...right, lost: false }); });
  it("says that only the name was used", () => {
    expect(ask("what would a Gyarados cost me").named).toBe(true);
    expect(ask("Gyarados").named).toBeUndefined();
  });
  it("only offers a name that is a word too, or when the rest is no talk", () => {
    const more = [...cards, card("Mew"), card("Lance"), card("Will")], text = more.map(cardSearchText), has = (s: string) => { const n = searchNeedles(s); return Boolean(n?.length) && text.some((t) => matchesNeedles(t, n)); };
    const there = (q: string) => understand(q, has(q), { ...at, finds: has, meant: (s) => meantAmong(s, more, text), names: scopeAmong(more).names });
    for (const [q, n] of [["she wants a Mew so what about it", "mew"], ["what about Lance then maybe", "lance"], ["charizard shadowless psa 3", "charizard"]]) { expect(there(q).named, q).toBeUndefined(); expect(there(q).maybe, q).toEqual([n]); }
    // Whole words, and names that are here.
    for (const q of ["the mewling thing she wants", "freelance work for me", "Blastoise, what can I get for 30 dollars?"]) { expect(there(q).named, q).toBeUndefined(); expect(there(q).maybe, q).toBeUndefined(); }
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
    const front = ["", "when are ", "where is ", "hi, ", "do you have ", "is ", "The vendor at B07 is not there, when are ", "who loves ", "Pikachu or "], middle = ["", "they", "it", "he", "B07", "the vendor", "Charizard", "my son", "a gift", "carte", "water type", "Charizard and Pikachu", "is 9 and loves", "Vintage Vault"];
    const end = ["", " back", " coming back", " back yet", " here", " please", " back please back", " for my son", ", $40", " back $40"], last = ["", "?", " ?!", ","];
    for (const a of front) for (const b of middle) for (const c of end) for (const d of last) asked(a + b + c + d);
    for (const q of ["The vendor at B07 is not there, when are they back?", "The man at booth B07 is not there, when is he coming back?", "when are they back?", "back", "back back back"]) expect(asked(q), q).toBeLessThan(25);
    // Two things are each looked up. The hall is in memory: this is no read of the database.
    for (const q of ["birthday gift for my grandson who loves Charizard and Pikachu", "or or or or", "a or b or c or d or e or f and g"]) expect(asked(q), q).toBeLessThan(45);
  });
});

describe("one known word in a whole sentence", () => {
  it.each([
    ["Is there somewhere to eat here?", "food"], ["we are hungry, where can we go", "food"], ["Where is the way out?", "exit"], ["how do I get out of here", "exit"],
    ["What time do you close today?", "door times"], ["how long are you open today", "hours"], ["when does the show end", "opening hours"],
    ["I want to sell my Pokemon cards, where do I go?", "sell my cards"], ["Who buys old baseball cards?", "sell my cards"], ["does anybody here buy old cards", "sell my cards"], ["we would like to sell some", "sell my cards"],
    ["we are new, where do we start?", "beginners"], ["Hello, we are new, where do we start?", "beginners"], ["this is my first card show", "beginners"],
  ])("%s is %s", (long, short) => {
    expect(ask(short).spot, short).not.toBeNull();
    expect({ ...ask(long), words: "" }).toEqual({ ...ask(short), words: "" });
  });
  it.each(["Where is the nearest emergency exit?", "the fire alarm is ringing, what do we do", "How do we evacuate the hall"])("knows that they have to leave: %s", (q) => expect(ask(q).spot).toMatchObject({ leave: true, mark: null }));
  it("still finds the fire cards", () => {
    expect([ask("fire energy").spot, ask("fire").spot]).toEqual([null, null]);
    expect(ask("fire").wishes ?? ask("fire").words).toBeTruthy();
  });
  it("says when the way out was asked for", () => expect(ask("Where is the way out?").spot).toMatchObject({ exit: true, mark: "entrance" }));
  it("shows what is there for the money when nothing else was said", () => {
    for (const q of ["what can I get for 20 dollars", "What can I get for $20?", "I only have 20 dollars to spend", "something nice under 20 dollars"]) expect(ask(q), q).toMatchObject({ words: "", wishes: { max: 20, buy: true }, lost: false });
  });
  it("leaves cards alone", () => {
    for (const q of ["who sells Charizard cards here", "who has new Pikachu cards", "is there a Charizard close to B07"]) { const p = ask(q).spot; expect(Boolean(p?.sell || p?.hours || (p?.kids && !p.whole)), q).toBe(false); }
    expect(ask("who has new Pikachu cards")).toMatchObject({ lost: false });
  });
  it("never says that nobody has listed a sentence", () => {
    for (const q of ["Somebody parked right behind my van", "Is there an ATM? The vendor only takes cash", "How much is a hotel worth here?", "where is the ATM", "nobody answers this telephone number today", "my friend and I got split up here"]) expect(ask(q), q).toMatchObject({ lost: true, spot: null });
  });
  it("knows a question about a sum from a card", () => {
    expect(ask("what is it worth")).toMatchObject({ lost: false, spot: { worth: true } });
    for (const q of ["somebody offered me money", "is this a fair offer", "what to say", "they offered me 200 dollars for the box"]) expect(ask(q), q).toMatchObject({ lost: false, spot: { worth: true, sum: true } });
  });
  it("still says it of a card, and of a short name", () => {
    for (const q of ["Slab City Hobby", "Blastoise", "2018 Topps Update Ronald Acuna rookie", "a Blastoise for my son and his friend", "Kylian Mbappe World Cup auto", "Wayne Gretzky"]) expect(ask(q), q).toMatchObject({ lost: false });
  });
});

describe("trouble, and a booth inside a sentence", () => {
  it.each(["Somebody stole my binder", "My wallet is gone", "I bought a card at D09 and it is damaged", "stolen", "fake", "the seller sold me a fake card"])("%s: the help page", (q) => expect(ask(q).spot).toMatchObject({ help: true }));
  it.each([["How do I get to booth D09 from here?", "D09"], ["where is the vendor at B07", "B07"], ["excuse me, who is the lady at booth A12", "A12"]])("%s", (q, booth) => expect(ask(q).spot).toMatchObject({ booth }));
  it("leaves a card that is asked for at a booth alone", () => expect(ask("Charizard at booth D09").spot?.booth ?? "").toBe(""));
  it("puts a missing child before a card of that name", () => expect(understand("lost child", true, at).spot).toMatchObject({ child: true }));
});

describe("at the help desk: people, things and ways", () => {
  it.each([
    ["My friend is waiting for me at booth B07", "B07"], ["Is somebody at table D9 now?", "D09"], ["How do I go from B07 to D09?", "D09"],
  ])("%s", (q, booth) => expect(ask(q).spot).toMatchObject({ booth }));
  it.each(["I am lost, how do I go back to the entrance?", "how far is it to the entrance"])("%s", (q) => expect(ask(q).spot).toMatchObject({ mark: "entrance" }));
  it.each(["I left my bag somewhere", "I dropped my keys", "The vendor at D09 gave me the wrong card", "I am lost"])("%s", (q) => expect(ask(q).spot).toMatchObject({ help: true }));
  it("still says that a card is not here, whatever booth stands beside it", () => {
    for (const q of ["mewtwo at D09", "psa 10 snorlax D09"]) expect(ask(q).spot?.whole, q).not.toBe(true);
  });
});

it("finds a shop or a card with a number word in its name before it reads a budget", () => {
  const hall = [...vendors, { id: 9, name: "Forty Dollar Slabs", booth: "C03" }, { id: 10, name: "Twenty Bucks Cards", booth: "C04" }], bill = [...cards, card("Ten Dollar Bill", "Non-sport")], lines = bill.map(cardSearchText);
  const has = (q: string) => { const n = searchNeedles(q); return Boolean(n?.length) && lines.some((t) => matchesNeedles(t, n)); };
  const here: Asking = { ...at, place: (q) => readPlace(q, map, hall), finds: has, vendors: hall }, read = (q: string) => understand(q, has(q), here);
  expect(read("Forty Dollar Slabs")).toMatchObject({ spot: { vendors: [{ id: 9 }] }, wishes: null });
  expect(read("twenty bucks cards")).toMatchObject({ spot: { vendors: [{ id: 10 }] }, wishes: null });
  expect(read("ten dollar bill")).toMatchObject({ words: "ten dollar bill", wishes: null });
  expect(read("pikachu forty dollars")).toMatchObject({ words: "pikachu", wishes: { max: 40 } });
  expect(read("what can I get for forty dollars")).toMatchObject({ words: "", wishes: { max: 40 } });
});

describe("as it is said and not as it is printed", () => {
  const more = [...cards, card("Pikachu", "Pokemon", "Promo", "Alternate Art"), card("Team Rocket's Meowth"), card("The Rock", "Wrestling"), card("The Boss's Way", "Magic"), card("A.J. Brown", "Football"), card("AJ Green", "Football"), card("Alex Rodriguez", "Baseball"), card("Aaron Rodgers", "Football"), card("Dragonite"), card("Blue-Eyes White Dragon", "Yu-Gi-Oh!", "Dragons of Legend"), card("Victor Wembanyama", "Basketball", "Prizm"), card("Jalen Johnson", "Basketball")];
  const text = more.map(cardSearchText), look = (q: string) => { const n = searchNeedles(q); return more.filter((_, i) => matchesNeedles(text[i], n)).map((c) => c.name); };
  it("an article in front of a name counts for nothing", () => {
    for (const q of ["pikachu", "charizard", "wembanyama", "zard", "dragonite"]) for (const a of ["a", "an", "the", "A", "une"]) expect(look(`${a} ${q}`), `${a} ${q}`).toEqual(look(q));
    expect(look("a pikachu")).toHaveLength(3);
    expect(look("a pikachu promo")).toHaveLength(1);
    expect(look("a pikachu\nthe charizard")).toHaveLength(4);
  });
  it("and one that is part of it stays", () => {
    expect(look("A.J. Brown")).toEqual(["A.J. Brown"]);
    expect(look("A J Brown")).toEqual(["A.J. Brown"]);
    // As typed it counts too, as ever: A… Rod….
    expect(look("a rod")).toEqual(["Alex Rodriguez", "Aaron Rodgers"]);
    expect(look("The Rock")).toEqual(["The Rock"]);
    expect(look("the boss's way")).toEqual(["The Boss's Way"]);
    expect(look("the boss")).toEqual(["The Boss's Way"]);
    expect(look("a")).toContain("A.J. Brown");
  });
  it("several of a kind are the kind", () => {
    for (const [many, one] of [["dragons", "dragon"], ["pikachus", "pikachu"], ["the pikachus", "pikachu"], ["charizards", "charizard"]]) expect(look(many), many).toEqual(look(one));
    expect(look("Gyarados")).toEqual(["Gyarados"]);
    expect(["dragons", "Ghosts", "fairies", "pokemon dragons", "some dragons"].map((q) => typeIn(withoutArticle(q))?.type)).toEqual(["dragon", "ghost", "fairy", "dragon", "dragon"]);
    expect(ask("fires and waters")).toMatchObject({ types: ["fire", "water"] });
    expect(meantAmong("wembanyamas", more, text)).toEqual({ q: "wembanyama", found: true });
    expect(meantAmong("evans", [...more, card("Evan Mobley", "Basketball")], [...text, cardSearchText(card("Evan Mobley", "Basketball"))])).toBeNull();
  });
  it("a budget in words, with its hyphen and at the end of a long sentence", () => {
    for (const q of ["Charizard under twenty-five dollars", "Charizard under twenty five dollars", "Charizard under twenty\u2011five dollars"]) expect(ask(q), q).toMatchObject({ words: "Charizard", wishes: { max: 25 } });
    expect(ask("Charizard under twenty-five dollars").wishes!.min).toBeUndefined();
    expect(ask("Charizard under a hundred twenty-five dollars").wishes).toMatchObject({ max: 125 });
    expect(ask("Charizard twenty-thirty dollars").wishes).toMatchObject({ min: 20, max: 30 });
    expect(ask("Charizard twenty-five to thirty dollars").wishes).toMatchObject({ min: 25, max: 30 });
    expect(ask("Charizard five-ten dollars").wishes).toMatchObject({ min: 5, max: 10 });
    const rosa = "I am looking for a Charizard card for my grandchild's birthday on Saturday, I have about forty dollars";
    expect(ask(searchText(rosa))).toMatchObject({ words: "Charizard", wishes: { max: 40 } });
    const longer = `${rosa.replace(", I", ", and we have never been to a show like this one before, so please be patient with the two of us and tell me where to go first, I")}`;
    expect(longer.length).toBeGreaterThan(200);
    expect(searchText(longer).length).toBeLessThanOrEqual(200);
    expect(searchText(longer)).toMatch(/^I am looking for a Charizard .* … .* about forty dollars$/);
    expect(ask(searchText(longer))).toMatchObject({ words: "Charizard", wishes: { max: 40 } });
  });
});

describe("how many somebody needs, in front of the name", () => {
  it("is left out when nothing else fits", () => {
    expect([shownFor("4 charizard"), shownFor("do you have 4 charizard")]).toEqual(["charizard", "charizard"]);
  });
  it("a year, a set and a number that is on the card stay", () => {
    expect([ask("151").meant, ask("1999 mewtwo").meant?.q, ask("151 charizard").meant?.q]).not.toContain("charizard");
    expect(understand("4 charizard", true, at).meant).toBeNull();
  });
});
function shownFor(q: string) { return searchFor(ask(q)); }

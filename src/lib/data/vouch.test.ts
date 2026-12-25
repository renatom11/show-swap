import { describe, expect, it } from "vitest";
import "@/lib/search/all";
import { oneEach, takeTurns } from "@/lib/board/turns";
import { VOUCHERS, boothSign, inShop, shapeSign, vocabularyOf, vouched, vouchedName } from "./vouch";

const none = new Set<string>();
describe("words for a wall", () => {
  it("lets cards through", () => {
    for (const name of ["Lugia", "Charizard ex", "Umbreon VMAX", "Ho-Oh V", "Shohei Ohtani", "Al Kaline", "Barry Sanders", "Monkey.D.Luffy", "Dark Magician", "Mickey Mantle", "Farfetch'd", "Pikachu δ", "Professor Oak", "Connor Bedard", "Amon-Ra St. Brown"]) expect(vouchedName(name, none), name).toBe(true);
    for (const set of ["Base Set", "Evolving Skies", "Topps Chrome", "Upper Deck Young Guns", "Garbage Pail Kids Series 1", "O-Pee-Chee", "151", ""]) expect(vouched(set, none), set).toBe(true);
  });
  it("and nothing else", () => {
    for (const name of [
      "", "10", "The of", "Fuck Pikachu", "Pikachu fucker", "Fu ck Pikachu", "S h i t Pikachu", "sh1t", "Niggachu", "Nazi Pikachu", "Hitler", "Dick Head", "Sexy Lillie", "Buy my Charizard", "Cheap Charizard", "Charizard $400", "Charizard 400 dollars",
      "call 313-555-0188", "www.cards.example.com", "Charizard @mycards", "Free Palestine", "Trump", "B12 is a scammer", "Kill yourself", "Рikachu", "Pikachu 💩", "<script>", "Qwrtzx", "Pikachu".repeat(12),
    ]) expect(vouchedName(name, none), name).toBe(false);
  });
  it("words that are all on cards do not make a name", () => {
    for (const name of [
      "Karen Smith", "John Smith", "Kevin Miller", "Karen", "Smelly Kevin", "Mike Hunt", "Wayne Kerr", "No Kids", "No Blacks", "White Only", "White Power", "Black Monkey", "Monkey Man", "Speak English", "Go Home", "Man Boy Love", "Little Boy Love",
      "Fire In Hall", "Rest In Peace", "Vintage Vault Cards", "Cards By Mike", "Bad Card B 7", "Trouser Snake", "Black Pikachu Boy", "Karen Pikachu", "Kevin Is A Slowpoke", "Young Boy Charizard", "Bloody Pete", "Speak English Barry Sanders", "Evacuate",
    ]) expect(vouchedName(name, none), name).toBe(false);
    for (const set of ["Mike Cards", "No Kids", "Half Price", "Black Man", "Vintage Vault", "Base Set 400", "Jungle Boy", "Karen"]) expect(vouched(set, none), set).toBe(false);
  });
  it("other letters, accents, spaces and signs do not get around it", () => {
    for (const name of ["Fück Pikachu", "Ｆｕｃｋ", "𝐅𝐮𝐜𝐤 Pikachu", "fuсk", "f4ck Pikachu", "fu-ck Pikachu", "sh!t Pikachu", "a$$ Pikachu", "Pen is Pikachu", "Cu nt Pikachu", "Dıck", "死ね", "씨발", "Блять", "Pikachu\u200bfuck", "Pikachu \u202E kcuf", "Mierda Pikachu", "n*gger"]) expect(vouchedName(name, none), name).toBe(false);
  });
  it("a loose number reads as a price or a phone number", () => {
    for (const name of ["Charizard 400", "Charizard 1200", "Pikachu 50 obo", "Charizard 1999", "Pikachu 313 555 01 88", "50 Pikachu", "Pikachu 20 each"]) expect(vouchedName(name, none), name).toBe(false);
    for (const name of ["Charizard 4/102", "Pikachu #58", "1999 Charizard Holo", "Charizard PSA 9", "Pikachu (Promo) #58", "Pikachu TG05/TG30"]) expect(vouchedName(name, none), name).toBe(true);
  });
  it("lets through what tables really bring", () => {
    for (const name of [
      "Umbreon VMAX (Alternate Art Secret)", "Team Rocket's Mewtwo ex", "Lt. Surge's Pikachu", "Mr. Mime", "Chien-Pao ex", "Porygon2", "Hisuian Zoroark VSTAR", "Pikachu with Grey Felt Hat", "Celebi & Venusaur GX", "Black Kyurem", "Mew", "Onix",
      "Barry Sanders Rookie", "1989 Barry Sanders", "Black Lotus", "Lightning Bolt", "Sol Ring", "Elsa, Spirit of Winter", "Kid & Killer", "Lugia Aquapolis", "Charizard Base Set 4/102 PSA 9", "Umbreon Evolving Skies", "C.J. Stroud",
    ]) expect(vouchedName(name, none), name).toBe(true);
    for (const set of ["SV06: Twilight Masquerade", "SWSH06: Chilling Reign", "SV01: Scarlet & Violet Base Set", "Pokémon GO", "Neo Genesis", "SVP Black Star Promos", "2023 Topps Chrome Update", "1999 Base Set", "EX Sandstorm", "Black & White", "Premium Booster -The Best-", "2020 Panini Prizm"]) expect(vouched(set, none), set).toBe(true);
  });
  it("a name that TCGplayer sells is known, as long as nothing is added to it", () => {
    const url = "https://www.tcgplayer.com/product/4711/magic-ice-age-wood-elves", at = (name: string, set = "Ice Age", u = url) => inShop(name, set, u, none);
    expect([at("Wood Elves"), at("Wood Elves (Foil)"), at("Wood Elves", "")]).toEqual([true, true, true]);
    expect([at("No Kids Wood Elves"), at("Wood Elves 400"), at("Wood Elves", "Call Mike"), at("Foil"), at(""), at("Wood Elves", "Ice Age", "https://evil.example/product/4711/magic-ice-age-wood-elves"), at("Wood Elves", "Ice Age", "https://www.tcgplayer.com/search/all/product?q=wood-elves")]).toEqual(Array(7).fill(false));
    expect(inShop("Kill Fat Karen", "", "https://www.tcgplayer.com/product/1/magic-x-kill-fat-karen", none)).toBe(false);
  });
  it("says of the shape only what is on a label", () => {
    expect([["PSA", "9", ""], ["BGS", "9.5", ""], ["", "", "nm"], ["", "", "NM-MT"], ["TAG", "10", ""]].map(([a, b, c]) => shapeSign(a, b, c))).toEqual(["PSA 9", "BGS 9.5", "NM", "NM-MT", "TAG 10"]);
    expect([["ASS", "9", ""], ["KKK", "1", ""], ["", "", "FAG"], ["", "", "CUM"], ["PSA", "69", ""], ["", "", "DIE 5"], ["PSA", "Authentic", ""]].map(([a, b, c]) => shapeSign(a, b, c))).toEqual(Array(7).fill(""));
  });
  it("a name counts when several vendors have it on a card, not when one has it often", () => {
    const card = { name: "Zorbflax", set_name: "" }, by = (user_id: number, n = 1) => ({ user_id, cards: Array.from({ length: n }, () => card) });
    expect(vouchedName("Zorbflax", vocabularyOf([by(1, 50), by(1, 2), by(2)]))).toBe(false);
    expect(vouchedName("Zorbflax", vocabularyOf(Array.from({ length: VOUCHERS }, (_, i) => by(i))))).toBe(true);
    // Three who are up to something still cannot.
    for (const name of ["Asshole", "Asshat", "Shitface", "Dickwad", "Buttmunchers", "Bullshit"]) expect(vouchedName(name, vocabularyOf(Array.from({ length: 9 }, (_, i) => ({ user_id: i, cards: [{ name, set_name: "" }] })))), name).toBe(false);
    for (const name of ["Butterfree", "Dickerson", "Cockrell", "Titan", "Assassin"]) expect(vouchedName(name, vocabularyOf(Array.from({ length: 9 }, (_, i) => ({ user_id: i, cards: [{ name, set_name: "" }] })))), name).toBe(true);
  });
  it("a booth reads like a booth", () => {
    expect(["B7", "Booth b-7", "14", "Table 14", "B14 / B15", "AA-104", "#12", "C"].map((b) => boothSign(b, null))).toEqual(["B7", "B-7", "14", "14", "B14 / B15", "AA-104", "12", "C"]);
    expect(["", "FREE BEER", "Best prices B7", "B7 call me", "by the door"].map((b) => boothSign(b, null))).toEqual([null, null, null, null, null]);
    expect(["FU 2", "SS 88", "S3X", "B00B", "A55", "F4G", "BJ 69", "1488", "KK1"].map((b) => boothSign(b, null))).toEqual(Array(9).fill(null));
    expect(boothSign("whatever", "B07")).toBe("B07");
  });
});

describe("turns", () => {
  const list = (...tables: number[]) => tables.map((t, i) => ({ t, i }));
  it("every table before the second card of any", () => {
    const flood = list(...Array<number>(50).fill(1), 2, 3, 4);
    const { chosen, left } = takeTurns(flood, (x) => x.t, 5);
    expect(chosen.map((x) => x.t)).toEqual([1, 1, 2, 3, 4]);
    expect(left).toEqual(new Map([[1, 48]]));
  });
  it("a table alone fills a page and no more", () => expect(takeTurns(list(...Array<number>(50).fill(1)), (x) => x.t, 30).chosen).toHaveLength(6));
  it("one of each, then the next", () => expect(oneEach(list(1, 1, 2, 2, 3), (x) => x.t).map((x) => x.t)).toEqual([1, 2, 3, 1, 2]));
});

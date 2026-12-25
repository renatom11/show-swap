import { describe, expect, it } from "vitest";
import { cardSearchText } from "@/lib/db/text";
import "./all";
import { codeIn, deckSearches, withoutOne } from "./deck";
import { matchesNeedles, searchNeedles } from "./match";

describe("the 1 in front of a card", () => {
  it.each([["1 Orcish Bowmasters LTR 103", "Orcish Bowmasters LTR 103"], ["1x Sol Ring", "Sol Ring"], ["1xOP01-016", "OP01-016"], ["1 1986 Fleer Jordan", "1986 Fleer Jordan"]])("%s: is a count", (line, card) => expect(withoutOne(line)).toBe(card));
  it.each(["1st Edition Charizard", "1986 Fleer Jordan", "10 Cloverfield Lane", "1 of 1 Jordan", "1/1 Tom Brady", "151", "1 Million Zeni", "11 Pikachu", "1999 Charizard"])("%s: belongs to the name", (line) => expect(withoutOne(line)).toBe(line));
});

describe("the code of a set", () => {
  it.each([["Counterspell (MMQ)", "Counterspell", "MMQ", ""], ["Allosaurus Shepherd (2X2) 135", "Allosaurus Shepherd", "2X2", "135"], ["[LTR] 103 Orcish Bowmasters", "Orcish Bowmasters", "LTR", "103"], ["Orcish Bowmasters LTR 103", "Orcish Bowmasters", "LTR", "103"], ["Iono PAL 185", "Iono", "PAL", "185"]])(
    "%s", (line, name, code, number) => expect(codeIn(line)).toEqual({ name, code, number }));
  it.each(["Pikachu (PSA 10)", "Mew (HOLO)", "Luka Doncic RPA 99", "Shohei Ohtani USA 12", "Kobe Bryant SPX 10", "Nami OP01-016", "Tom Brady 1/1", "KEN GRIFFEY JR FOX 1", "Umbreon VMAX 215", "Jordan (1986)", "(MMQ)"])("%s has none", (line) => expect(codeIn(line)).toBeNull());
  it("the number of a Pokemon card stays: another number is another card", () => expect(deckSearches("Charizard ex OBF 223")).toEqual([["Charizard ex OBF 223"], ["Charizard ex 223"]]));
});

describe("a card number without its dash", () => {
  const of = (name: string, set_name: string, card_number: string, over = {}) => cardSearchText({ name, set_name, card_number, variant: "", grader: "", grade: "", category: "", year: null, condition: "", cert_number: "", ...over });
  const cards = { nami: of("Nami", "Romance Dawn", "OP01-016"), glued: of("Nami", "", "OP01016"), luffy: of("Monkey.D.Luffy", "Ultra Deck", "ST01-012"), sv: of("Sprigatito", "", "SV01-025"), mmq: of("Counterspell", "Mercadian Masques", "69"), jordan: of("Michael Jordan", "Fleer", "57", { year: 1986, cert_number: "01025016" }), mew: of("Mew", "Promo", "10", { grader: "PSA", grade: "9" }), promo: of("Crobat", "Promos", "SWSH123"), swsh: of("Lapras", "SWSH", "123") };
  const found = (q: string) => Object.entries(cards).flatMap(([k, t]) => (matchesNeedles(t, searchNeedles(q)) ? [k] : []));
  it.each([["OP01-016", "nami,glued"], ["OP01016", "nami,glued"], ["op01 016", "nami,glued"], ["op 01 016", "nami,glued"], ["nami op01016", "nami,glued"], ["ST01012", "luffy"], ["st01 012", "luffy"], ["SV01-025", "sv"], ["sv01025", "sv"], ["MMQ69", "mmq"], ["mmq 69", "mmq"], ["SWSH123", "promo,swsh"], ["swsh 123", "promo,swsh"], ["crobat SWSH 123", "promo"], ["psa 9", "mew"]])("%s", (q, who) => expect(found(q).join()).toBe(who));
  it("a year, a cert number, a price and a grade are none", () => {
    expect([found("1986"), found("01025016"), found("$1016"), found("1016"), found("psa10")]).toEqual([["jordan"], ["jordan"], [], [], []]);
  });
});

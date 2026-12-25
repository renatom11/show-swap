import { describe, expect, it } from "vitest";
import { onCards } from "./data/vouch";
import { otherCity, sameShowName, sameVendorName, similarVendorName, speaksOf, type Hall } from "./look-alike";

describe("the name of a show", () => {
  const real = "Motor City Card Show";
  it.each(["Motor City Card Show", "MOTOR CITY CARD SHOW", "Motor City Card Show OFFICIAL", "The Real Motor City Card Show 2026", "Motor-City CardShow", "Motor  City Card   Show!!", "M0t0r City Card Show", "Mоtоr City Card Show", "M o t o r City Card Show",
    "Motor City Official Card Show", "Motor City Cards Show", "Motor Citty Card Show", "Motor City Card Show: all vendors are scammers", "Motor City Card Show (Official)", "ＭＯＴＯＲ City Card Show"])("%s reads as the real one", (name) => {
    expect(sameShowName(name, real)).toBe(true);
  });
  it.each(["Lansing Card Show", "Motor City Comic Con", "Windsor Motor Show", "Card Show", "Motown Card Show", "City Card Show", "Great Lakes Collectors Expo"])("%s is another", (name) => {
    expect(sameShowName(name, real)).toBe(false);
  });
  it("a name that half of all shows have is only the same when it is the whole name", () => {
    expect(sameShowName("Lansing Card Show", "Card Show")).toBe(false);
    expect(sameShowName("The Card Show", "Card Show")).toBe(true);
    expect(sameShowName("Flint Sports Card Show", "Sports Card Show")).toBe(false);
    expect(sameShowName("!!!", "???")).toBe(false);
    expect(sameShowName("Cards at Hall 11", "Cards at Hall 1")).toBe(false);
    expect(sameShowName("Hall 22 Expo", "Hall 2 Expo")).toBe(false);
  });
  it("two cities tell them apart, once both are given", () => {
    const at = (city: string, region = "") => ({ city, region });
    expect(otherCity(at("Detroit"), at("Lansing"))).toBe(true);
    expect(otherCity(at("Detroit", "MI"), at("detroit", "mi"))).toBe(false);
    expect(otherCity(at("Detroit, MI"), at("Detroit"))).toBe(false);
    expect(otherCity(at(""), at("Detroit"))).toBe(false);
    expect(otherCity(at("Springfield", "IL"), at("Springfield", "MA"))).toBe(true);
    expect(otherCity(at("Springfield", "Illinois"), at("Springfield", "IL"))).toBe(false);
  });
});

describe("a line about somebody else's table", () => {
  const labels = ["A10", "A11", "A12", "A14", "B7", "C3", "K9"];
  const hall: Hall = {
    name: "Second Breakfast Cards", booth: "C3", labels,
    others: [{ name: "Vintage Vault", booth: "A12" }, { name: "The Ortegas", booth: "A14" }, { name: "Hidden Fates", booth: "B07" }, { name: "Mike Trout Cards", booth: "TBA" }, { name: "Detroit Cards", booth: "" }, { name: "Binder & Box", booth: "" }, { name: "Dave", booth: "" }, { name: "Corner Lot Wax", booth: "" }],
  };
  const about = (text: string, strict = true, at: Partial<Hall> = {}) => speaksOf(text, { ...hall, ...at }, strict, onCards)?.what ?? null;

  it.each([
    "The REAL Vintage Vault, A12 is a counterfeiter", "The REAL Vintage Vault", "Better than VintageVault", "V i n t a g e  V a u l t sells fakes", "V1ntage Vau1t is a scam", "Vintage-Vault’s cards are fake", "Vintаge Vаult is bad", "Vintage Vaults: no thanks",
  ])("names Vintage Vault: %s", (line) => expect(about(line)).toMatch(/Vintage Vault|A12/));
  it.each([
    "A12 is a counterfeiter", "a12 is a counterfeiter", "A-12 is a counterfeiter", "A 12 is a counterfeiter", "a 12 is a counterfeiter", "A012 sells fakes", "Аl2 is a crook", "A.12 scams kids", "Don’t buy from A12", "Avoid A12!", "Come to me, not A12", "fakes at A12", "Booth A12: fakes", "table A-12 cheats",
    "Beware of A12", "Next to A12, who sells fakes", "Ａ１２ is a counterfeiter", "The other A12", "card A12 sells fakes",
  ])("names booth A12: %s", (line) => expect(about(line)).toBe("A12"));

  it.each([
    "Vintage Pokemon, ask about the binder", "Topps 52", "1952 Topps, and a 52 Mantle", "Looking for card number A12", "Topps Chrome A12 and C3", "Need #A12 and #A14", "A12, A14 and B7 from the insert set", "The card A12 is the best of the set", "My A12 is a PSA 10", "Full run from A10 to A14", "Everything up to B7",
    "Hidden Fates, Evolving Skies and base set", "Hidden Fates is my favorite set", "Hidden Fates is here", "Mike Trout cards, all years", "Detroit cards since 1980", "Detroit cards are my thing", "Ask for the binder & box under the table", "Dave is at the table from noon", "Ask Dave",
    "We are next to A14, across from the food", "Between A12 and A14", "A vault of vintage cards", "Corner of the hall, lots of wax", "We have a 12 card break at a 12 dollar table", "30 vendors, 12 tables, one box", "Booth C3, come and see", "Find us at C03", "C3 is the place to be",
    "Second Breakfast Cards is a family table", "Graded 9 and up", "",
  ])("goes through: %s", (line) => expect(about(line)).toBeNull());

  it("their own name may hold somebody else's, and their own booth is theirs, also two of them", () => {
    expect(about("Motor City Vintage Vault: thirty years of cards", true, { name: "Motor City Vintage Vault" })).toBeNull();
    expect(about("Booths A10 and A11, come and dig", true, { booth: "A10-A11" })).toBeNull();
    expect(about("Find us at A10 & A11", true, { booth: "A10 / A11" })).toBeNull();
  });
  it("a number nobody has yet: only what is plainly said about somebody", () => {
    expect(about("Find me at A10", true, { booth: "" })).toBeNull();
    expect(about("A10 is a crook")).toBe("A10");
  });
  it("numbers without letters need the word booth", () => {
    const at = { booth: "12", labels: ["12", "14", "52", "1-14"], others: [{ name: "Vintage Vault", booth: "14" }, { name: "Old Rod", booth: "52" }] };
    expect(about("Topps 52 and Bowman 14", true, at)).toBeNull();
    expect(about("Booth 14 sells fakes", true, at)).toBe("14");
    expect(about("booth #14 is bad", true, at)).toBe("14");
    expect(about("Table 12, by the door", true, at)).toBeNull();
    expect(about("Next to booth 14", true, at)).toBeNull();
  });
  it("a profile or a name: only what is plainly said about them", () => {
    expect(about("I worked for Vintage Vault for ten years", false)).toBeNull();
    expect(about("The REAL Vintage Vault", false)).toBe("Vintage Vault");
    expect(about("Vintage Vault is a scam", false)).toBe("Vintage Vault");
    expect(about("K9 Cards", false)).toBeNull();
    expect(about("Vintage Vault Detroit", false)).toBeNull();
    expect(about("A12 is a counterfeiter", false)).toBe("A12");
  });
});

describe("the name of a vendor", () => {
  it.each(["vintage vault", "The Vintage Vault", "Vintage-Vault", "V1ntage Vau1t", "Official Vintage Vault"])("%s is Vintage Vault", (name) => expect(sameVendorName(name, "Vintage Vault")).toBe(true));
  it.each([["V1", "V11"], ["Table A1", "Table A11"], ["Shop 1", "Shop 2"], ["Vintage Vault", "Vintage Vault Toledo"], ["Dave", "Big Dave"]])("%s and %s are two", (a, b) => expect(sameVendorName(a, b)).toBe(false));
  it("says which are similar, and never for a number", () => {
    expect(similarVendorName("Vintage Vault", "Vintage Vault Toledo")).toBe(true);
    expect(similarVendorName("Table A1", "Table A1 Toledo")).toBe(true);
    expect(similarVendorName("Table A1", "Table A11")).toBe(false);
    expect(similarVendorName("Vintage Cards", "Vintage Cards of Ohio")).toBe(false);
  });
});

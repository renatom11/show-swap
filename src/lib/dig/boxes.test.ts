import { describe, expect, it } from "vitest";
import { boxNameRefused } from "./dollar-box";
import { namesPrice, saysMoney } from "@/lib/sell/kinds";
import { NO_PRICE, cleanDigBoxes, fitOf, inBoxOrder, publicBox, readSays, saysFor, saysPrice, saysWords, sortWords, withoutPrice } from "./boxes";
import { asksForBoxes } from "./names";

const es = { key: "pokemon:evolving skies", name: "Evolving Skies" }, base = { key: "pokemon:base set", name: "Base Set" };
const score = { key: "football:1989:score", name: "1989 Score" }, prizm = { key: "basketball:2018:prizm", name: "2018 Prizm" };

describe("what is typed", () => {
  it("is taken apart at commas and and, but not inside a name", () => {
    expect(readSays("Evolving Skies, Neo Genesis and 90s basketball.")).toEqual(["Evolving Skies", "Neo Genesis", "90s basketball"]);
    expect(readSays("Sword & Shield, Black and White; XY\n1989 Score")).toEqual(["Sword & Shield", "Black & White", "XY", "1989 Score"]);
    expect(readSays(" , ")).toEqual([]);
  });
  it("is made whole", () => {
    expect(cleanDigBoxes([{ key: "a", says: ["Jungle", " jungle ", "", 4], sort: "price", kind: "case" }, { key: "b", says: [] }, null])).toEqual([{ key: "a", name: "", kind: "box", says: ["Jungle"], sort: "none", from: "" }]);
    expect(cleanDigBoxes("x")).toEqual([]);
  });
  it("may not say what a card costs, and a dollar box does", () => {
    for (const t of ["Dollar box", "$1 box", "five dollar cards", "quarter bin", "Dime box", "3 for 5", "50 cents", "1 each", "5 bucks", "99¢"]) expect(saysPrice(t), t).toBe(true);
    for (const t of ["White box", "90s basketball", "Milwaukee Bucks", "1990 Bucks", "Base Set to 2003", "151", "1 to 100", "Buckeyes"]) expect(saysPrice(t), t).toBe(false);
  });
});

describe("a line with a price in it", () => {
  it("is offered back in whole phrases only", () => {
    for (const t of ["4 long white boxes, a dollar a card", "4 long white boxes a dollar a card", "4 long white boxes, a dollar a", "4 long white boxes for a dollar each", "4 long white boxes, all at 50 cents", "4 long white boxes, $1 per card", "4 long white boxes, everything a dollar", "4 long white boxes, $2 and up", "4 long white boxes, 10 for a dollar", "a buck a card, 4 long white boxes", "4 long white boxes, cards are $1 each"]) expect(withoutPrice(t), t).toBe("4 long white boxes");
    for (const t of ["a dollar a card", "everything $1", "10 for a dollar", "all cards one dollar"]) expect(withoutPrice(t), t).toBe("");
    for (const t of ["4 long white boxes", "In the Clear, For Honor"]) expect(withoutPrice(t), t).toBe(t);
  });
  it("is told so in one sentence, without a scolding", () => {
    expect(NO_PRICE).toMatch(/^Not saved yet: [^.]+\.$/);
  });
  it("treats “dollar box” as each page did, from the one switch", () => {
    for (const t of ["Dollar boxes.", "Dollar box for kids", "quarter bins", "penny box"]) expect([saysPrice(t), namesPrice(t), saysMoney(t)], t).toEqual([true, false, false]);
    for (const t of ["$1 box", "5 dollar box", "50¢ box"]) expect([saysPrice(t), namesPrice(t)], t).toEqual([true, true]);
    expect([boxNameRefused("Dollar box", "boxes"), boxNameRefused("Dollar box", "lines"), boxNameRefused("5 dollar box", "boxes")]).toEqual([true, false, false]);
  });
});

describe("a dollar box", () => {
  it("is saved without its price, and nothing else of what they wrote is lost", () => {
    expect(withoutPrice("Dollar boxes, about 4000 cards: 1950s Topps, 1960s Topps")).toBe("about 4000 cards: 1950s Topps, 1960s Topps");
    expect(withoutPrice("Dollar boxes: 1950s Topps, Mars Attacks")).toBe("1950s Topps, Mars Attacks");
    expect(withoutPrice("dollar box of 90s basketball and Jungle $1 each")).toBe("90s basketball, Jungle");
    for (const t of ["Quarter bin Evolving Skies", "Evolving Skies 50 cents", "Evolving Skies, 3 for 5"]) expect(withoutPrice(t), t).toBe("Evolving Skies");
    for (const t of ["Dollar box", "$1 box", "dollar boxes", ""]) expect(withoutPrice(t), t).toBe("");
    expect(withoutPrice("1990 Bucks, White box")).toBe("1990 Bucks, White box");
  });
  it("is what people type when any box will do", () => {
    for (const t of ["dollar box", "Dollar Boxes", "a $1 box", "5 dollar box", "quarter bins", "bulk boxes", "boxes to dig through"]) expect(asksForBoxes(t), t).toBe(true);
    for (const t of ["monster box", "Monster Boxes", "a monster box?", "monster-box", "long box", "long white boxes", "row box", "5 row", "5-row box", "two row shoe box", "shoe box", "shoeboxes", "800 count box", "5k box", "bulk", "bulk cards", "commons", "commons box", "box of commons", "junk box", "50 cent box", "99c bin", "dig boxes", "monster boxes to dig through"]) expect(asksForBoxes(t), t).toBe(true);
    for (const t of ["box", "booster box", "dollar", "151 booster box", "dollar bill", "White box", "dollar box Jungle", "monster", "Monster Reborn", "Bulk Up", "long", "row", "elite trainer box", "hobby box", "mystery box", "Topps monster box", "5", "commons Jungle", "Dig"]) expect(asksForBoxes(t), t).toBe(false);
  });
  it("may leave open how it is sorted, and nobody is told that it is not", () => {
    expect(cleanDigBoxes([{ key: "a", says: ["Jungle"], sort: "" }])).toMatchObject([{ sort: "" }]);
    expect([sortWords({ sort: "" }), sortWords({ sort: "none" })]).toEqual(["ask how it is sorted", "not sorted"]);
  });
});

describe("which set it is something for", () => {
  it("knows a set however it is written", () => {
    for (const s of ["Evolving Skies", "evolving skies commons", "SWSH07: Evolving Skies", "Pokemon Evolving Skies reverse holos"]) expect(fitOf(s, es), s).toBe("set");
    expect(fitOf("Base", base)).toBe("set");
    expect(fitOf("Base Set 2", base)).toBe("");
    expect(fitOf("Evolving Skies", { key: "pokemon:evolving skies~tg", name: "" })).toBe("set");
    expect(fitOf("Prismatic Evolutions", es)).toBe("");
  });
  it("does not take one language for the other", () => {
    expect(fitOf("Evolving Skies", { key: "pokemon-japanese:evolving skies", name: "" })).toBe("");
    expect(fitOf("Japanese Evolving Skies", { key: "pokemon-japanese:evolving skies", name: "" })).toBe("set");
    expect(fitOf("Japanese Evolving Skies", es)).toBe("");
  });
  it("wants the year of a sports set, and nothing left over", () => {
    expect(fitOf("1989 Score", score)).toBe("set");
    expect(fitOf("1989 Score Football", score)).toBe("set");
    expect(fitOf("1990 Score", score)).toBe("");
    expect(fitOf("Score football", score)).toBe("kind");
    expect(fitOf("2018-19 Panini Prizm", prizm)).toBe("set");
    expect(fitOf("2018 Prizm Draft Picks", prizm)).toBe("");
    expect(fitOf("1989 Score baseball", score)).toBe("");
  });
  it("calls the time a set is from only that", () => {
    expect(fitOf("80s football", score)).toBe("kind");
    expect(fitOf("1986 to 1992 football", score)).toBe("kind");
    expect(fitOf("90s football", score)).toBe("");
    expect(fitOf("football", score)).toBe("");
    expect(fitOf("Sword & Shield era", es)).toBe("kind");
    expect(fitOf("WOTC", base)).toBe("kind");
    expect(fitOf("Neo", { key: "pokemon:neo genesis", name: "" })).toBe("kind");
    expect(fitOf("Neo", base)).toBe("");
    expect(fitOf("Pokemon commons", base)).toBe("");
  });
  it("knows other games by the name of the set", () => {
    const op = { key: "one piece:romance dawn", name: "Romance Dawn" };
    expect(fitOf("One Piece Romance Dawn", op)).toBe("set");
    expect(fitOf("Romance Dawn", op)).toBe("set");
    expect(fitOf("One Piece", op)).toBe("");
  });
});

it("answers a search only for what it names", () => {
  const says = ["Evolving Skies", "90s basketball", "151", "1989 Score", "Pokemon commons", "Vintage"];
  expect(saysFor(says, "rattata evolving skies")).toEqual(["Evolving Skies"]);
  expect(saysFor(says, "skies")).toEqual([]);
  expect(saysFor(says, "1996 topps basketball")).toEqual(["90s basketball"]);
  expect(saysFor(says, "basketball")).toEqual([]);
  expect(saysFor(says, "mew 151")).toEqual(["151"]);
  expect(saysFor(says, "mew 151/165")).toEqual([]);
  expect(saysFor(says, "1989 score barry sanders")).toEqual(["1989 Score"]);
  expect(saysFor(says, "pokemon")).toEqual([]);
  expect(saysFor(says, "")).toEqual([]);
});

it("makes a private box public without its price", () => {
  const rule = { form: "raw" as const, game: "", part: "", min: 100, max: 500, behind: false };
  const cards = [{ set_name: "Neo Genesis", category: "Pokemon", year: 2000 }, { set_name: "Jungle", category: "Pokemon", year: 1999 }, { set_name: "Neo Genesis", category: "Pokemon", year: 2000 }];
  expect(publicBox({ key: "k", name: "Dollar box", kind: "box", sort: "set", rule }, cards)).toEqual({ name: "", kind: "box", says: ["Jungle", "Neo Genesis"], sort: "set", from: "k" });
  expect(publicBox({ key: "k", name: "White box", kind: "box", sort: "price", rule }, cards)).toMatchObject({ name: "White box", sort: "none" });
  expect(publicBox({ key: "k", name: "Case", kind: "case", sort: "set", rule }, cards)).toBeNull();
  // The same words are said once, also from two sports.
  const topps = ["Football", "Baseball"].map((category) => ({ set_name: "Topps Chrome", category, year: 2018 }));
  expect(publicBox({ key: "k", name: "Mix", kind: "box", sort: "name", rule }, topps)).toMatchObject({ says: ["2018 Topps Chrome"] });
  expect(publicBox({ key: "k", name: "Empty", kind: "box", sort: "set", rule }, [])).toBeNull();
});

it("puts the numbers in the order of the box", () => {
  const set = { slots: ["17", "4", "tg2", "23"], names: { 17: "Abra", 4: "Zubat", tg2: "Mew" } as Record<string, string> };
  expect(inBoxOrder(set, "set")).toEqual(["4", "17", "23", "tg2"]);
  expect(inBoxOrder(set, "name")).toEqual(["17", "tg2", "4", "23"]);
  expect(saysWords(["a", "b", "c", "d", "e"])).toBe("a, b, c and 2 more");
});

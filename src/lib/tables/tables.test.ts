import { describe, expect, it } from "vitest";
import { lineHasPrice, readLine } from "./line";
import { cardsShown, hallLine, isFull, lookedForLine } from "./hall";
import { kindCards, knockLine } from "./words";
import { KINDS } from "@/lib/sell/kinds";

const parts = (text: string) => Object.fromEntries(Object.entries(readLine(text)).filter(([, v]) => v));

describe("a line typed behind a table", () => {
  it.each([
    ["charizard base psa 6", { name: "Charizard Base", grader: "PSA", grade: "6" }],
    ["Charizard Base Set 4/102 PSA 9", { name: "Charizard Base Set", card_number: "4/102", grader: "PSA", grade: "9" }],
    ["1986 fleer michael jordan #57 sgc 5.5", { name: "Fleer Michael Jordan", year: 1986, card_number: "57", grader: "SGC", grade: "5.5" }],
    ["charizard p s a six", { name: "Charizard", grader: "PSA", grade: "6" }],
    ["Barry Sanders Score number 257 bgs nine point five", { name: "Barry Sanders Score", card_number: "257", grader: "BGS", grade: "9.5" }],
    ["umbreon vmax tg23/tg30 near mint", { name: "Umbreon VMAX", card_number: "TG23/TG30", condition: "NM" }],
    ["blastoise lp", { name: "Blastoise", condition: "LP" }],
    ["PSA 10 Luka Doncic Prizm 2018-19", { name: "Luka Doncic Prizm", year: 2018, grader: "PSA", grade: "10" }],
    ["lugia psa 6.", { name: "Lugia", grader: "PSA", grade: "6" }],
    ["one piece luffy", { name: "One Piece Luffy" }],
    // Not a grade out of ten.
    ["psa 100 jordan", { name: "PSA 100 Jordan" }],
    ["1999", { name: "1999" }],
    ["psa 6", { grader: "PSA", grade: "6" }],
    ["   ", {}],
  ])("%s", (text, want) => expect(parts(text)).toEqual(want));
  it("knows a price when it sees one, and a card number is none", () => {
    for (const t of ["charizard $400", "jordan 50 dollars", "lugia 90€"]) expect(lineHasPrice(t), t).toBe(true);
    for (const t of ["charizard 4/102", "Topps 100", "prizm 280 psa 10"]) expect(lineHasPrice(t), t).toBe(false);
  });
});

describe("what is said about the hall", () => {
  it("never sounds certain while tables are missing", () => {
    expect(hallLine({ joined: 8, tables: 150 }, "live")).toBe("8 of about 150 tables are on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 1, tables: 150 }, "live")).toBe("1 of about 150 tables is on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 0, tables: 150 }, "live")).toBe("None of about 150 tables are on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 30, tables: 40 }, "live")).toBe("30 of about 40 tables are on ShowSwap, so one of the others may have it.");
    expect(hallLine({ joined: 8, tables: 150 }, "past")).toBe("8 of about 150 tables were on ShowSwap, so it may well have been there.");
    expect(hallLine({ joined: 8, tables: 1200 }, "upcoming")).toBe("8 of about 1,200 tables are on ShowSwap so far, so it may well turn up.");
  });
  it("makes up no number when nobody gave one, or when it cannot be right", () => {
    expect(hallLine({ joined: 8, tables: 0 }, "live")).toBe("8 tables are on ShowSwap. Others may have it, so it is worth asking.");
    expect(hallLine({ joined: 0, tables: 0 }, "live")).not.toMatch(/\d/);
    expect(hallLine({ joined: 33, tables: 24 }, "live")).not.toMatch(/\d/);
    expect(isFull({ joined: 33, tables: 24 })).toBe(true);
    expect(isFull({ joined: 33, tables: 0 })).toBe(false);
  });
  it("says of a case that lists only part that there is more", () => {
    expect([cardsShown(10, 1), cardsShown(1, 1), cardsShown(10, 0), cardsShown(0, 1), cardsShown(1200, undefined)]).toEqual(["10 cards shown, more at the table", "1 card shown, more at the table", "10 cards", "0 cards", "1,200 cards"]);
  });
});

describe("the sentence for a table that is not here", () => {
  const say = (people: number, today = people) => knockLine({ kind: "hockey", people, today }, "live");
  it("has no number for 0 or 2 people, words for 3 and 11, digits for 40", () => {
    const plain = "Visitors look up a card on ShowSwap and walk to the table that has it.";
    expect(knockLine(null, "live")).toBe(plain);
    expect([say(0), say(2)]).toEqual([plain, plain]);
    expect(say(3)).toBe("Three people looked for hockey cards at this show today, and no table on ShowSwap has what they want.");
    expect(say(11)).toMatch(/^Eleven people /);
    expect(say(12)).toMatch(/^Twelve people /);
    expect(say(40)).toMatch(/^40 people /);
  });
  it("says today only of people who asked today", () => {
    expect(say(5, 0)).toBe("Five people looked for hockey cards at this show, and no table on ShowSwap has what they want.");
    expect(say(9, 4)).toMatch(/^Four people .* today,/);
  });
  it("has words for every kind", () => {
    for (const [k] of KINDS) expect(kindCards(k)).toMatch(/cards/);
    expect(kindCards("pokemon")).toBe("Pokémon cards");
  });
  it("says afterwards what was looked for, or nothing", () => {
    expect([lookedForLine(0, 5), lookedForLine(1, 1), lookedForLine(1, 4), lookedForLine(2, 4), lookedForLine(11, 14)]).toEqual([
      "", "People here looked for it today.", "One of these was looked for here today.", "Two of these were looked for here today.", "11 of these were looked for here today.",
    ]);
  });
});

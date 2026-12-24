import { describe, expect, it } from "vitest";
import { eyeWords, leanOf, offWords, rawCardWords, spreadOf, type Guess } from "./eye";
import { joinGuesses, readGuesses, writeGuesses } from "./kept";
import { COMPANIES, cardOnTable, fairGrade, gradesOf, unlabelled } from "./scale";

const g = (i: number, guess: number, grade: number, table = i): Guess => ({ key: `slab000${i}`.slice(-8), guess, grade, company: "PSA", table, counted: true });
const list = (pairs: [number, number][], tables = 4) => pairs.map(([a, b], i) => g(i, a, b, i % tables));

describe("which slabs can be guessed", () => {
  it("takes a plain number from a company whose scale is known", () => {
    expect(fairGrade({ grader: "PSA", grade: "8" })).toEqual({ company: "PSA", grade: 8 });
    expect(fairGrade({ grader: "PSA", grade: "8.5" })?.grade).toBe(8.5);
    expect(fairGrade({ grader: "BGS", grade: "9.5" })).toEqual({ company: "BGS", grade: 9.5 });
    expect(fairGrade({ grader: "CGC", grade: "Pristine 10" })?.grade).toBe(10);
    expect(fairGrade({ grader: "PSA", grade: "GEM MT 10" })?.grade).toBe(10);
  });
  it("leaves out what nobody could guess", () => {
    for (const [grader, grade] of [["PSA", "Authentic"], ["PSA", "8 (OC)"], ["PSA", "7 MK"], ["PSA", "Auto 10"], ["PSA", "9 Auto 10"], ["PSA", "Altered"], ["", "9"], ["", ""], ["PSA", ""], ["GMA", "9"],
      ["ACE", "10"], ["PSA", "9.5"], ["PSA", "11"], ["PSA", "0"], ["BGS", "9.5 10 9 9.5"], ["PSA/DNA", "9"], ["BCCG", "10"]]) expect([grader, grade, fairGrade({ grader, grade })]).toEqual([grader, grade, null]);
  });
  it("offers the same grades whatever the label says", () => {
    expect(gradesOf("PSA")).not.toContain(9.5);
    for (const c of COMPANIES) { expect(gradesOf(c)[0]).toBe(10); expect(gradesOf(c).at(-1)).toBe(1); }
  });
  it("takes the grade out of a name and leaves the rest", () => {
    for (const s of ["Charizard PSA 8", "Charizard - PSA 8 NM-MT", "PSA 10 Charizard", "Charizard (PSA GEM MT 10)", "Charizard BGS 9.5", "Charizard Mint 9", "CGC Pristine 10 Charizard", "Charizard [Gem Mint 10]", "Charizard psa8", "Charizard Beckett Black Label 10"])
      expect([s, unlabelled(s)]).toEqual([s, "Charizard"]);
    for (const s of ["Pikachu & Zekrom GX Tag Team", "Topps Pristine", "Mewtwo 10/102", "Mint Condition Vol. 2", "Goodrich", "Porygon2", "Team Rocket", "Zygarde 10%", "2003 Upper Deck"]) expect(unlabelled(s)).toBe(s);
    expect(cardOnTable({ name: "PSA 9", set_name: "Base Set", card_number: "4/102", variant: "Holo", year: 1999 })).toEqual({ name: "The card in the slab", line: "1999 Base Set #4/102 Holo" });
  });
});

it("no way of writing the grade beside the name gets through", () => {
  for (const said of ["8", "(8)", "P8", "PSA-8", "8 PSA", "8 (PSA)", "NM-MT 8", "nm-mt 8", "8/10", "PSA graded 8", "graded eight", "Slab: PSA 8 NM/MT", "Near Mint-Mint 8", "PSA 8 cert 87654321", "#87654321", "PSA 8 Pop 12"]) {
    const { name, line } = cardOnTable({ name: `Charizard ${said}`, set_name: `Base Set (PSA 8)`, card_number: "4/102 PSA 8", variant: `Holo ${said}`, year: 1999, grade: "8" });
    expect(`${said}: ${name} | ${line}`.replace("Slab:", "Slab").replaceAll("Slab ", "")).toMatch(/: Charizard( Slab)? \| 1999 Base Set #4\/102 Holo( Slab)?$/);
  }
  // What only looks like it stays: the number of the card, a set that has one in its name.
  expect(cardOnTable({ name: "Porygon2", set_name: "Base Set 2", card_number: "2", variant: "", year: 2000, grade: "2" })).toEqual({ name: "Porygon2", line: "2000 Base Set 2 #2" });
});

describe("your eye", () => {
  it("says nothing before five slabs", () => {
    expect(eyeWords([])).toBe("");
    expect(eyeWords(list([[10, 8], [10, 8]]))).toBe("Two slabs so far. After five you hear whether you tend to guess high or low.");
    expect(leanOf(list([[10, 8], [10, 8], [10, 8], [10, 8]]))).toBeNull();
  });
  it("names a lean that the numbers bear, and what it rests on", () => {
    expect(eyeWords(list([[9, 8], [10, 9], [8, 7], [9, 8], [9, 8]]))).toBe("Five slabs, four tables: you tend to say a grade too high.");
    expect(eyeWords(list([[7, 8], [8, 9], [6, 7], [6, 8], [7, 8]]))).toBe("Five slabs, four tables: you tend to say a grade too low.");
    expect(eyeWords(list([[9, 8], [9, 8], [9, 9], [8, 8], [9, 8], [10, 9]]))).toMatch(/half a grade too high/);
  });
  it("does not take one wild guess for a habit", () => {
    expect(leanOf(list([[8, 8], [8, 8], [9, 9], [7, 7], [9, 4]]))).toBeNull();
    expect(leanOf(list([[10, 8], [7, 9], [9, 8], [8, 9], [9, 8]]))).toBeNull();
    expect(eyeWords(list([[10, 8], [7, 9], [9, 8], [8, 9], [9, 8]]))).toBe("Five slabs, four tables: no habit of guessing high or low shows yet.");
  });
  it("knows that a 10 can only be missed one way", () => {
    expect(leanOf(list([[9, 10], [9, 10], [9, 10], [9, 10], [9, 10]]))).toBeNull();
    expect(leanOf(list([[9, 10], [9, 10], [7, 8], [7, 8], [6, 7], [7, 8]]))).toBeNull();
    expect(leanOf(list([[9, 10], [7, 8], [7, 8], [6, 7], [7, 8], [8, 9]]))).toMatchObject({ way: "low", by: 1, slabs: 5 });
  });
  it("calls it close only when it is", () => {
    expect(eyeWords(list([[8, 8], [9, 9], [9, 9], [7.5, 7], [8, 8]]))).toBe("Five slabs, four tables: every guess was within half a grade.");
  });
  /** Somebody without any lean hears of one in about one time of ten at five slabs, and of half a grade less often later. */
  it("is rarely wrong about somebody who has no lean", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const n of [5, 8, 15]) {
      let said = 0;
      for (let k = 0; k < 4000; k++) if (leanOf(Array.from({ length: n }, (_, i) => { const t = 7, r = rnd(); return g(i, t + (r < 0.25 ? 1 : r < 0.5 ? -1 : r < 0.55 ? 2 : r < 0.6 ? -2 : 0), t); }))) said++;
      expect(said / 4000).toBeLessThan(0.11);
    }
  });
  it("has plain words for one guess", () => {
    expect([[8, 8], [9, 8], [8.5, 8], [6, 8], [9.5, 8], [10, 7.5]].map(([a, b]) => offWords(a, b))).toEqual(["Right on the label.", "A grade too high.", "Half a grade too high.", "Two grades too low.", "A grade and a half too high.", "Two and a half grades too high."]);
  });
  it("tells the owner of a raw card about their eye, never about the card", () => {
    expect(rawCardWords(list([[9, 8], [10, 9], [8, 7], [9, 8], [9, 8]]))).toBe("Thinking of having it graded? On five slabs with a covered label you guessed about a grade too high. That is about your eye, not about this card.");
    expect(rawCardWords(list([[8, 8], [9, 9], [9, 9], [7, 7], [8, 8]]))).toBe("");
  });
});

describe("how others guessed", () => {
  const steps = gradesOf("PSA");
  it("is only shown from three others on, and never counts the reader", () => {
    expect(spreadOf({ 8: 2, 9: 1 }, steps, 8, 9)).toBeNull();
    expect(spreadOf({ 8: 2, 9: 2 }, steps, 8, 9)).toMatchObject({ people: 3, words: "Three others guessed this one, from 8 to 9. The most common guess was 8." });
    expect(spreadOf({ 9: 4 }, steps, 7, 9)).toMatchObject({ words: "Three others guessed this one, and all of them said 9.", bars: [{ grade: 9, people: 3 }, { grade: 8, people: 0 }, { grade: 7, people: 0 }] });
  });
});

describe("how guesses are kept", () => {
  it("comes back as it went in, and takes nothing else", () => {
    const all = [g(1, 8.5, 8), { ...g(2, 10, 9.5), company: "BGS" as const, counted: false }];
    expect(readGuesses(writeGuesses(all, 40), 40)).toEqual(all);
    for (const bad of [undefined, "", "x", "slab0001-99-16-0-1-1", "slab0001-19-16-0-1-1", "slab0001-16-16-9-1-1", "<script>-16-16-0-1-1", "slab0001-16-16-0-1-1-1"]) expect(readGuesses(bad, 40)).toEqual([]);
    expect(readGuesses("slab0001-16-16-0-1-1.slab0001-18-16-0-1-1", 40)).toHaveLength(1);
  });
  it("keeps the first guess when two lists meet", () => {
    expect(joinGuesses([g(1, 8, 8)], [g(1, 9, 8), g(2, 9, 9)]).map((x) => x.guess)).toEqual([8, 9]);
  });
});

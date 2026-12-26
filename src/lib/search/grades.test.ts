import { describe, expect, it } from "vitest";
import { fitsGrades, gradeParam, gradeWords, gradesIn, readGrades } from "./grades";
import { wishesIn, wishWords } from "./wishes";

const read = (q: string) => { const g = gradesIn(q); return g && gradeWords(g.grades); };

describe("several grades in one search", () => {
  it.each([
    ...["psa 9 or 10", "psa 9 10", "psa 10 9", "psa 9/10", "PSA 9, 10", "psa 9 and 10", "psa9 or psa10", "psa-9/10", "Jordan psa 9 or 10 under $50"].map((q) => [q, "PSA 9 or 10"]),
    ...["psa 9+", "psa 9 +", "psa9+", "psa 9 and up", "psa 9 & up", "psa 9 or better", "psa 9 or higher", "psa 9 up"].map((q) => [q, "PSA 9 and up"]),
    ["beckett 9 to 10", "BGS 9, 9.5 or 10"], ["bgs 9-10", "BGS 9, 9.5 or 10"], ["bgs 9.5+", "BGS 9.5 and up"], ["psa 8, 9 or 10", "PSA 8, 9 or 10"], ["psa 10+", "PSA 10"],
    ["9+", "graded 9 and up"], ["jordan 9 and up", "graded 9 and up"], ["graded 8 or better", "graded 8 and up"], ["graded 9 or 10", "graded 9 or 10"], ["graded 10", "graded 10"],
  ])("%s", (q, said) => expect(read(q)).toBe(said));
  it.each([
    "psa 9", "psa 10", "9/10", "mew 9/10", "charizard 4/102 psa 9", "psa 9 4/102", "psa 10 9/108", "psa 9/102", "charizard psa 9 4", "griffey psa 10 89", "psa 9 or bgs 9.5", "pikachu or charizard",
    "psa 9 up to $40", "psa 9 over $500", "$9+", "$9 and up", "9 and up dollars", "50+", "cards for 8 and up", "ages 9 and up", "bin 9+", "graded charizard", "graded 4/102", "team tag 151", "9 or 10",
  ])("%s is none", (q) => expect(read(q)).toBeNull());
  it("stands beside the other wishes, and is no sum", () => {
    const say = (q: string) => { const r = wishesIn(q, ["Basketball", "Football"])!; return [r.q, ...wishWords(r.wishes)].filter(Boolean).join(" | "); };
    expect(say("basketball football psa 9 or 10")).toBe("Basketball or Football | PSA 9 or 10");
    expect(say("jordan psa 9+ under $500")).toBe("jordan | PSA 9 and up | $500 or less | for sale here");
    expect(say("graded jordan psa 9 and up")).toBe("jordan | PSA 9 and up");
  });
  it("goes into the address and comes back, and nonsense does not", () => {
    for (const q of ["psa 9 or 10", "9+", "graded 10", "bgs 9.5+"]) { const { grades } = gradesIn(q)!; expect(readGrades(gradeParam(grades)), q).toEqual(grades); }
    for (const p of ["1", "", "yes", "11", "9;up", "abc-9"]) expect(readGrades(p), p).toBeUndefined();
  });
  it("holds a card against them", () => {
    const fits = (q: string, grader: string, grade: string) => fitsGrades(gradesIn(q)!.grades, { grader, grade });
    expect([fits("psa 9+", "PSA", "10"), fits("psa 9+", "BGS", "9.5"), fits("9+", "BGS", "9.5"), fits("9+", "", ""), fits("9+", "PSA", "Authentic")]).toEqual([true, false, true, false, false]);
    expect([fits("9+", "SGC", "96"), fits("9+", "SGC", "84"), fits("beckett 9 or 10", "BGS", "9"), fits("psa 9 or 10", "PSA", "8")]).toEqual([true, false, true, false]);
  });
});

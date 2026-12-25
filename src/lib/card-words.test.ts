import { describe, expect, it } from "vitest";
import { certCheck, wordsOn } from "./card-words";

const card = (over = {}) => ({ category: "Pokemon", set_name: "Jungle", variant: "", condition: "", grader: "", grade: "", cert_number: "", intent: "for_sale" as const, ...over });
const words = (over = {}) => wordsOn(card(over)).map((w) => w.word);

describe("the words on one card", () => {
  it("explains only what is on it", () => {
    expect(words()).toEqual([]);
    expect(words({ condition: "NM" })).toEqual(["NM"]);
    expect(words({ condition: "LP", variant: "Japanese Reverse Holo", intent: "pc" })).toEqual(["LP", "PC, personal collection", "Japanese", "Reverse Holo"]);
    expect(words({ grader: "PSA", grade: "9", cert_number: "49430966", category: "Pokemon Japan" })).toEqual(["PSA 9", "Cert number", "Japanese"]);
  });
  it("says what a grade is out of, and nothing about a number that is none", () => {
    expect(wordsOn(card({ grader: "PSA", grade: "9" }))[0].means).toMatch(/slab\. 9 is out of 10: almost perfect\.$/);
    expect(wordsOn(card({ grader: "PSA", grade: "Authentic" }))[0].means).toMatch(/real and give it no number/);
    expect(wordsOn(card({ grader: "TAG", grade: "" }))[0].means).toMatch(/^TAG is a company.*slab\.$/);
  });
});
describe("the grader's own check", () => {
  it("opens the number where the page takes it, and the page where it does not", () => {
    expect(certCheck("PSA", " 49430966 ")).toEqual({ href: "https://www.psacard.com/cert/49430966", exact: true });
    expect(certCheck("CGC", "4013234001")).toEqual({ href: "https://www.cgccards.com/certlookup/4013234001/", exact: true });
    expect(certCheck("SGC", "1234567-001")).toMatchObject({ exact: false });
    expect(certCheck("BGS", "0012345678")).toMatchObject({ exact: false });
  });
  it("never puts anything but a number in an address", () => {
    expect(certCheck("PSA", "12/../../x")).toBeNull();
    expect(certCheck("PSA", "")).toBeNull();
    expect(certCheck("TAG", "A1234567")).toBeNull();
  });
});

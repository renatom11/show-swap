import { describe, expect, it } from "vitest";
import { readWants } from "@/lib/wants/paste";
import { oneForEach, saidSet, unsureSet } from "./said";

const read = (text: string) => { const r = readWants(text); return r.skipped.length ? { read: r.wants.map((w) => w.query), skipped: r.skipped } : r.wants.map((w) => w.query); };

describe("the name of a set in a notebook", () => {
  it.each([
    ["65 Topps FB", "1965 Topps football", "football"], ["76 Topps football", "1976 Topps football", "football"], ["1976 Topps football", "1976 Topps football", "football"], ["'71 Topps baseball", "1971 Topps baseball", "baseball"],
    ["Topps 1976 Football", "1976 Topps Football", "football"], ["Topps 65 FB", "1965 Topps football", "football"], ["86-87 Fleer bk", "1986-87 Fleer basketball", "basketball"], ["71 Topps", "1971 Topps", ""], ["71 Topps BB", "1971 Topps BB", ""], ["03 Topps Chrome NBA", "2003 Topps Chrome NBA", "basketball"],
  ])("%s", (said, name, sport) => { expect(saidSet(said)).toMatchObject({ name, sport, sports: true, only: true }); });
  it("leaves every other name as it is", () => {
    for (const s of ["Evolving Skies", "151", "Base Set 2", "BB-8", "Uncle Bob’s cards", "Topps Chrome"]) expect(saidSet(s)).toMatchObject({ name: s, sports: false });
    expect(saidSet("1986 Fleer Michael Jordan").only).toBe(false);
  });
});

describe("a set with its numbers, pasted on the want list", () => {
  it("is one want for each number, below the name or beside it", () => {
    expect(read("1971 Topps baseball\n5, 100, 250, 341\n65 Topps FB\n#122, 69 and 155")).toEqual(["1971 Topps baseball #5", "1971 Topps baseball #100", "1971 Topps baseball #250", "1971 Topps baseball #341", "1965 Topps football #122", "1965 Topps football #69", "1965 Topps football #155"]);
    for (const line of ["71 Topps baseball: 5, 100, 250", "71 Topps baseball 5, 100, 250", "71 Topps baseball - 5, 100, 250", "71 Topps baseball:\n5 100\n250", "71 Topps baseball\n5\n100\n250", "71 Topps baseball need:\n5, 100, 250."]) expect(read(line)).toEqual(["1971 Topps baseball #5", "1971 Topps baseball #100", "1971 Topps baseball #250"]);
    expect(read("Evolving Skies: 215, TG12, 23-25")).toEqual(["215", "TG12", "23", "24", "25"].map((n) => `Evolving Skies #${n}`));
  });
  it("takes a name behind the number as a reminder", () => {
    const { wants } = readWants("Dana:\n65 Topps FB\n122 Namath\n69 Jim Brown, 94\nLugia 9/111");
    expect(wants.map((w) => [w.query, w.shape, w.whom])).toEqual([["1965 Topps football #122", "Namath", "Dana"], ["1965 Topps football #69", "Jim Brown", "Dana"], ["1965 Topps football #94", "", "Dana"], ["Lugia 9/111", "", "Dana"]]);
  });
  it("reads the same from what the way back to the text gives", () => {
    const { wants } = readWants("71 Topps baseball: 5, 100\nEvolving Skies: 215, TG12");
    expect(readWants(wants.map((w) => w.raw).join("\n")).wants.map((w) => [w.query, w.copies])).toEqual(wants.map((w) => [w.query, 1]));
  });
  it("does not touch decks, counts, 151 and cards", () => {
    for (const [text, out] of [
      ["Deck\n4 Lightning Bolt\n1 Orcish Bowmasters (LTR) 103\n\nSideboard\n2 Duress", 3], ["Pokémon: 12\n4 Iono PAL 185\n3 Pikachu ex 238/191", 2], ["151\nCharizard ex 199/165 151", 2], ["2x Pikachu 58/102\n3 Eevee 133/165", 2],
      ["1986 Fleer Michael Jordan 57\n1971 Topps 5", 2], ["1971 Topps baseball Hank Aaron 400, PSA 5", 1], ["Evolving Skies\nLost Origin", 2],
    ] as [string, number][]) {
      const { wants, skipped } = readWants(text);
      expect([text, wants.some((w) => w.ofSet), wants.length + skipped.length]).toEqual([text, false, out]);
    }
    // A whole set is not a want list.
    expect(readWants("1971 Topps baseball\n1-752").wants.some((w) => w.ofSet)).toBe(false);
  });
});

describe("a set that may be none", () => {
  it("is asked about, with what it probably is", () => {
    const [w] = readWants("65 Topps footbal 69, 87").wants;
    expect(unsureSet(w.query, w.ofSet)).toEqual({ set: "1965 Topps footbal", meant: "1965 Topps football", numbers: ["69", "87"] });
    expect(unsureSet("71 Tops basebal 5, 100")?.meant).toBe("1971 Topps baseball");
    expect(readWants("65 Topps footbal: 69, 87").wants.map((x) => unsureSet(x.query, x.ofSet)?.meant)).toEqual(["1965 Topps football", "1965 Topps football"]);
    expect(unsureSet("1971 Topps Supers 5, 6")).toMatchObject({ set: "1971 Topps Supers", meant: "" });
  });
  it("is not asked about a card or a set we know", () => {
    for (const q of ["1986 Fleer Michael Jordan 57", "1986 Fleer Michael Jordan #57", "1971 Topps baseball Hank Aaron 400, PSA 5", "Lugia 9/111, Neo Genesis", "65 Topps football 69, 87"]) expect([q, unsureSet(q)]).toEqual([q, null]);
    expect(unsureSet("1971 Topps baseball #5", true)).toBeNull();
  });
  it("is one line for each number once it is put right by hand", () => {
    expect(oneForEach("65 Topps football 69, 87")).toEqual(["1965 Topps football #69", "1965 Topps football #87"]);
    expect(oneForEach("Lugia 9/111")).toEqual(["Lugia 9/111"]);
  });
});

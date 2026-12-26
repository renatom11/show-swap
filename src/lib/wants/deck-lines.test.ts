// A deck pasted as it stands: headings and notes left out, main deck and sideboard one want, and what is the same card and what is not.
import { describe, expect, it } from "vitest";
import { readWants } from "./paste";
import { alike, besideOf, copiesAfter } from "./same";

const read = (t: string) => readWants(t).wants.map((w) => [w.query, w.copies]);

describe("one card in several lines", () => {
  it("main deck and sideboard are added up, and every line is kept for the field", () => {
    const r = readWants("Deck\n2 Thoughtseize\n4 Counterspell (MMQ)\n\nSideboard\n1 Thoughtseize\n1 Counterspell MMQ 69");
    expect(r.wants.map((w) => [w.query, w.copies, w.parts, w.raw])).toEqual([["Thoughtseize", 3, [2, 1], "2 Thoughtseize\n1 Thoughtseize"], ["Counterspell MMQ 69", 5, [4, 1], "4 Counterspell (MMQ)\n1 Counterspell MMQ 69"]]);
    expect([r.lines, r.left]).toEqual([4, ["Deck", "Sideboard"]]);
  });
  it("is not for another customer, nor for slabs beside any", () => {
    expect(readWants("Dana:\n2 Lugia 9/111\nTheo:\n1 Lugia 9/111").wants.map((w) => [w.whom, w.copies])).toEqual([["Dana", 2], ["Theo", 1]]);
    expect(read("2 Nami OP01-016\n1 Nami OP01-016 no slabs")).toEqual([["Nami OP01-016", 2], ["Nami OP01-016", 1]]);
  });
  it("a number written twice under a set is one card", () => expect(read("71 Topps baseball: 5, 100, 5")).toEqual([["1971 Topps baseball #5", 1], ["1971 Topps baseball #100", 1]]));
  it.each([
    ["Counterspell (MMQ)", "Counterspell (MMQ) 69", "same"], ["Counterspell mmq 069", "Counterspell (MMQ) 69", "same"], ["1 Orcish Bowmasters LTR 103", "Orcish Bowmasters (LTR) 103", "same"],
    ["OP01-025", "Roronoa Zoro OP01025", "same"], ["Boa Hancock (OP14-041)", "Boa Hancock OP14-041", "same"],
    ["Counterspell", "Counterspell (MMQ)", "near"], ["Orcish Bowmasters (LTR) 103 *F*", "Orcish Bowmasters (LTR) 103", "near"], ["Zoro OP01-025", "Roronoa Zoro OP01-025", "near"], ["Nami", "Nami OP01-016", "near"],
    ["Counterspell (MMQ)", "Counterspell (ICE)", ""], ["Counterspell (MMQ) 69", "Counterspell (MMQ) 70", ""], ["Nami OP01-016", "Nami OP02-036", ""], ["Counterspell", "Spell Pierce", ""], ["Lugia 9/111", "Lugia 249/264", ""], ["Mew PSA 9", "Mew PSA 10", ""],
  ])("%s and %s: %s", (a, b, is) => { expect(alike(a, b)).toBe(is); expect(alike(b, a)).toBe(is); });
  it("one that can be either of two is neither", () => {
    const w = (query: string, copies = 1) => ({ query, note: "", form: "any", copies });
    expect(besideOf(w("Fury (2X2)"), [w("Fury (2X2) 48"), w("Fury (2X2) 365")])?.is).toBe("near");
    expect(besideOf(w("Fury (2X2)"), [w("Fury (2X2) 48", 1), w("Fury (2X2)", 3)])).toMatchObject({ is: "same", want: { copies: 3 } });
  });
  it("the higher number, or both", () => expect([copiesAfter("higher", 2, 1), copiesAfter("higher", 2, 4), copiesAfter("add", 2, 1), copiesAfter("higher", 2, 4, 2), copiesAfter("add", 98, 4)]).toEqual([2, 4, 3, 2, 99]));
});

describe("what is no card", () => {
  it("headings and notes are left out and named", () => {
    const r = readWants("// One Piece, red zoro\n#deck red\nLeader: 1 OP01-001 Roronoa Zoro\nCharacters (12)\n4xOP01-025\n\nCreatures (12)\n2 Fury\nLands\n17 Island\nMain deck 60\n== Sideboard ==\n1 Duress\nLeader");
    expect(r.wants.map((w) => [w.query, w.copies])).toEqual([["OP01-001 Roronoa Zoro", 1], ["OP01-025", 4], ["Fury", 2], ["Duress", 1]]);
    expect(r.basics.map((w) => [w.query, w.copies])).toEqual([["Island", 17]]);
    expect(r.left).toEqual(["// One Piece, red zoro", "#deck red", "Characters (12)", "Creatures (12)", "Lands", "Main deck 60", "== Sideboard ==", "Leader"]);
    expect([r.lines, r.skipped]).toEqual([4, []]);
  });
  it.each(["Creature Feature", "Leader's Stakes", "Land Tax", "Events Horizon", "Stage 2 Charizard", "Main Event Elvis", "Monster Reborn", "Trap Hole", "Lands End 12", "Character Rare Pikachu", "Unit 01", "#122 Namath", "#RC12 Mahomes", "#5 Bench", "Spell Pierce", "Battle of Wits", "#Lugia 9/111"])("%s stays a line", (l) => expect(readWants(`${l}\nMew 5/64`).left).toEqual([]));
  it.each([["17 Island", ["Island", 17]], ["10 Fire Energy", ["Fire Energy", 10]], ["12 Snow-Covered Forest", ["Snow-Covered Forest", 12]], ["10 Cloverfield", ["10 Cloverfield", 1]], ["71 Topps Clemente", ["71 Topps Clemente", 1]], ["12 Island of Wak-Wak", ["12 Island of Wak-Wak", 1]]])("%s", (l, is) => expect(read(l)).toEqual([is]));
  it("many of one card in a deck, and a year stays a year", () => expect(read("Main deck 60\n20 Relentless Rats\n86 Fleer Jordan")).toEqual([["Relentless Rats", 20], ["86 Fleer Jordan", 1]]));
  it("the notebook is read as before", () => {
    expect(read("71 Topps baseball: 5, 100")).toEqual([["1971 Topps baseball #5", 1], ["1971 Topps baseball #100", 1]]);
    expect(read("65 Topps FB\n#122 Namath")).toEqual([["1965 Topps football #122", 1]]);
  });
});

import { describe, expect, it } from "vitest";
import { cardSearchText } from "@/lib/db/text";
import "./all";
import { meantBy, scopeOf, type Scope } from "./correct";
import { EN } from "./data/species";
import { matchesNeedles, searchNeedles, tokenize } from "./match";
import { HALL, HELD_OUT, QUERIES } from "./queries.fixture";

const texts = Object.entries(HALL).map(([key, c]) => ({ key, text: cardSearchText(c) }));
const cards = Object.values(HALL);
const exact = (q: string) => { const n = searchNeedles(q); return n?.length ? texts.filter((t) => matchesNeedles(t.text, n)).map((t) => t.key) : []; };
const scope: Scope = {
  ...scopeOf(cards.flatMap((c) => [c.name, c.set_name]), cards.flatMap((c) => [c.variant, c.category])),
  finds: (q) => exact(q).length > 0,
};
const ask = (q: string) => { const found = exact(q); if (found.length) return found; const m = meantBy(q, scope); return m?.found ? exact(m.q) : []; };
/** The rules before nicknames and corrections: every word starts a word of the card. */
const before = (q: string) => {
  const words = tokenize(q).map((t) => (/^\d+(\.\d+)?$/.test(t) ? ` ${t} ` : ` ${t}`));
  return words.length ? texts.filter((t) => words.every((w) => t.text.includes(w))).map((t) => t.key) : [];
};
const same = (keys: string[], answer: string) => [...keys].sort().join(" ") === answer.split(" ").filter(Boolean).sort().join(" ");
const all = Object.values(QUERIES).flat();
const wrong = (list: [string, string][], how: (q: string) => string[]) => list.filter(([q, answer]) => !same(how(q), answer)).map(([q]) => q);

describe("what people type at a card show", () => {
  it("is understood, apart from these", () => {
    expect(all.length - wrong(all, before).length).toBe(99);
    // Every one of them finds nothing, or too much because of the words in the name of the set. None shows a wrong card for a slip.
    expect(wrong(all, ask)).toEqual([
      "evie", "evolving skys", "mesi", "blue eyes white dragn", "blueeyes white dragon", "shanx", "bewd", "bewd lob",
      // As before: "bryan" is how Bryant starts, and both words "eyes white dragon" are in the name of the set.
      "bryan", "red eyes white dragon",
    ]);
  });
  it("is understood on queries the rules were not made for", () => {
    const missed = wrong(HELD_OUT, ask);
    expect(missed).toEqual([
      "pikachoo", "snorlacks", "steven curry", "caitlyn clark", "joe burrough", "jordan luv", "micky mantle", "conor mcdavid", "erling haland", "romance dwan zoro", "mewtwo dri", "luke doncic", "ronald",
    ]);
    // Missing is the honest way to be wrong.
    for (const q of missed.filter((x) => x !== "ronald")) expect([q, ask(q)]).toEqual([q, []]);
  });
  it("never corrects what is right", () => {
    for (const [q, answer] of [...QUERIES.leave, ...HELD_OUT]) if (!answer) expect([q, meantBy(q, scope)?.found ?? false]).toEqual([q, false]);
  });
  it("never corrects one Pokemon into another", () => {
    const names = EN.split("|");
    expect(names.length).toBeGreaterThan(1000);
    // Not even one that nobody here has.
    expect(names.filter((name) => meantBy(name, scope) !== null)).toEqual([]);
  });
  it("adds to what was found before and takes nothing away", () => {
    for (const [q] of [...all, ...HELD_OUT]) expect(exact(q), q).toEqual(expect.arrayContaining(before(q)));
  });
});

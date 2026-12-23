import { describe, expect, it } from "vitest";
import { normalizeText } from "@/lib/db/text";
import { spansOf } from "./meaning";
import { tokenize } from "./match";
import { BRANDS, GROUPS, INITIALS, JAPANESE_FORMS, MISSPELLED, NICKNAMES, SETS, SETS_WITH_NUMBER, SHORTHAND } from "./words";

const TABLES = { NICKNAMES, GROUPS, SHORTHAND, SETS, SETS_WITH_NUMBER };
const isAsian = (s: string) => /[^\x00-\x7f]/.test(s);

describe("the table of words", () => {
  for (const [name, table] of Object.entries(TABLES)) {
    it(`${name}: every line is in the form a search has`, () => {
      for (const [said, printed] of Object.entries(table)) {
        if (!isAsian(said)) expect(normalizeText(said), `write "${normalizeText(said)}" for "${said}"`).toBe(said);
        expect(said.split(" ").length, `"${said}" is longer than three words`).toBeLessThanOrEqual(3);
        for (const way of printed.split(" | ")) {
          expect(way, `"${said}"`).toMatch(/^[a-z0-9]+\*?( [a-z0-9]+\*?)*$/);
          expect(way.split(" ").length, `"${said}"`).toBeLessThanOrEqual(6);
        }
        // Every word is a value for the database, and one search has room for 48.
        expect(printed.split(/ \| | /).length, `"${said}"`).toBeLessThanOrEqual(16);
      }
    });
  }
  it("has every word in one place only", () => {
    const seen = new Map<string, string>();
    for (const [name, table] of [...Object.entries(TABLES), ["INITIALS", Object.fromEntries(INITIALS.split(" ").map((i) => [i, i]))] as const]) {
      for (const said of Object.keys(table)) {
        expect(seen.get(said), `"${said}" is in ${name} and ${seen.get(said)}`).toBeUndefined();
        seen.set(said, name);
      }
    }
  });
  it("is understood, line by line", () => {
    for (const table of [NICKNAMES, GROUPS, SHORTHAND, SETS]) {
      for (const said of Object.keys(table)) expect(spansOf(tokenize(said)).some((s) => s.ways.length > 0), said).toBe(true);
    }
    for (const said of Object.keys(SETS_WITH_NUMBER)) {
      expect(spansOf([said])[0].ways, said).toEqual([]);
      expect(spansOf([said, "12"])[0].ways.length, said).toBeGreaterThan(0);
    }
  });
  it("keeps the other lists in form", () => {
    for (const w of [...BRANDS.split(" "), ...INITIALS.split(" ")]) expect(w).toMatch(/^[a-z]+$/);
    for (const [wrong, right] of Object.entries(MISSPELLED)) for (const s of [wrong, right]) expect(s).toMatch(/^[a-z]+( [a-z]+)?$/);
    for (const en of Object.values(JAPANESE_FORMS)) expect(en).toMatch(/^[a-z]+$/);
  });
});

import { describe, expect, it } from "vitest";
import { parseAsk } from "@/lib/data/ask-text";
import { cardSearchText } from "@/lib/db/text";
import { meantBy } from "./correct";
import { lookIn } from "./look";

// Words that every JavaScript object knows by itself.
describe("a search for a word that every object has", () => {
  const scope = { names: ["charizard"], words: new Set(["charizard"]), finds: () => false };
  it.each(["constructor", "constructor 1999", "charizard constructor", "constructor charizard"])("%s", (q) => {
    expect(() => meantBy(q, scope)).not.toThrow();
    expect(parseAsk(q)).toMatchObject({ key: expect.stringMatching(/^[a-z0-9 ]+$/), words: q });
  });
});

// A dealer writes "Clemente"; whoever stands at the table asks for Roberto Clemente.
describe("one's own cards that say only the surname", () => {
  const card = (name: string, set_name = "Topps", category = "Baseball") => ({ name, set_name, category, variant: "", language: "" });
  const mine = [card("Clemente"), card("Sandy Koufax"), card("Koufax"), card("Yastrzemski"), card("Puig"), card("Alex Clemente"), card("Umbreon", "Evolving Skies", "Pokemon")];
  const look = (q: string) => lookIn(mine, (c) => cardSearchText({ ...c, card_number: "", year: null, condition: "", grader: "", grade: "" } as never), q);
  it("are found by the whole name, also for a player no list knows", () => {
    expect(look("roberto clemente")).toMatchObject({ found: [{ name: "Clemente" }], surname: "clemente", nothing: false });
    expect(look("carl yastrzemski").found.map((c) => c.name)).toEqual(["Yastrzemski"]);
    expect(look("yasiel puig").found.map((c) => c.name)).toEqual(["Puig"]);
  });
  it("come after those with the whole name, and need no word about it then", () => {
    expect(look("sandy koufax").found.map((c) => c.name)).toEqual(["Sandy Koufax", "Koufax"]);
    expect(look("sandy koufax").surname).toBeUndefined();
  });
  it("are nothing for another set, or a word that is no name", () => {
    expect(look("roberto clemente bowman").found).toEqual([]);
    // No surname. The word that no card has is left out, and named.
    expect(look("shiny umbreon")).toMatchObject({ found: [{ name: "Umbreon" }], meant: "umbreon", nothing: true });
    expect(look("shiny umbreon").surname).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { parseAsk } from "@/lib/data/ask-text";
import { meantBy } from "./correct";

// Words that every JavaScript object knows by itself.
describe("a search for a word that every object has", () => {
  const scope = { names: ["charizard"], words: new Set(["charizard"]), finds: () => false };
  it.each(["constructor", "constructor 1999", "charizard constructor", "constructor charizard"])("%s", (q) => {
    expect(() => meantBy(q, scope)).not.toThrow();
    expect(parseAsk(q)).toMatchObject({ key: expect.stringMatching(/^[a-z0-9 ]+$/), words: q });
  });
});

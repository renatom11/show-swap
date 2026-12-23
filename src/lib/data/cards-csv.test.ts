import { beforeEach, expect, it } from "vitest";
import { importCsv } from "@/lib/importers";
import { cardsCsv, createCard, listMyCards, saveImport } from "./index";
import { freshDb, makeUser } from "./testkit";

beforeEach(freshDb);

it("downloads only your own cards, and the import reads every field back", () => {
  const me = makeUser(), you = makeUser();
  createCard(you.id, { name: "Not mine" });
  createCard(me.id, { name: 'Charizard, "Holo"', category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "1st Edition", grader: "PSA", grade: "9", cert_number: "00123456", market_cents: 123456, notes: "Two\nlines, one card", intent: "pc", image_url: "https://tcgplayer.com/a.jpg" });
  createCard(me.id, { name: "=HYPERLINK(1)", condition: "LP", quantity: 3, intent: "for_trade", notes: "-5 and @me", set_name: "+1" });
  createCard(me.id, { name: "Pokémon Pikachu", intent: "sale_or_trade" });
  const csv = cardsCsv(me.id);
  expect(csv).not.toContain("Not mine");
  expect(csv).not.toMatch(/(^|,|\n)"?[=+@-]/); // nothing a spreadsheet app would run
  const { cards, warnings, source } = importCsv(csv);
  expect([source, warnings]).toEqual(["generic", []]);
  const again = makeUser();
  saveImport(again.id, source, cards);
  const plain = (id: number) => listMyCards(id).map(({ id: _i, owner_id: _o, source: _s, dedupe_key: _d, created_at: _c, updated_at: _u, ...c }) => { void [_i, _o, _s, _d, _c, _u]; return c; });
  expect(plain(again.id)).toEqual(plain(me.id));
  // The same file twice adds nothing.
  expect(saveImport(again.id, source, importCsv(csv).cards)).toMatchObject({ created: 0 });
});

it("goes on past what one page lists", () => {
  const me = makeUser();
  saveImport(me.id, "generic", Array.from({ length: 2100 }, (_, i) => ({ name: `Card ${i}`, category: "", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "", cert_number: "", quantity: 1, market_cents: null, image_url: "", notes: "", external_id: "", dedupe_key: `k${i}` })));
  expect(cardsCsv(me.id).trim().split("\r\n")).toHaveLength(2101);
});

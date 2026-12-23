import { expect, it } from "vitest";
import { packRows, unpackRows } from "./rows";

it("gives back the rows it was given, in far fewer bytes", () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({
    id: i, name: `Card ${i % 90}`, set_name: "Neo Genesis", image_url: `https://images.pokemontcg.io/base1/${i % 90}.png`, year: i % 3 ? 1999 : null, back: i % 7 === 0,
    reasons: i % 5 ? [] : [`${i} want lists match`], value: i % 2 ? { cents: 100 * (i % 4), source: "tcgplayer" } : null, ...(i % 11 ? {} : { lot: { lot_id: 4, name: "Binder" } }),
  }));
  const packed = packRows(rows);
  expect(unpackRows(JSON.parse(JSON.stringify(packed)) as typeof packed)).toEqual(rows);
  expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(rows).length / 4);
  expect(unpackRows(packRows([]))).toEqual([]);
  // A text that looks like a list is not one, nor is a number a text.
  const odd = [{ a: "[]" }, { a: [] }, { a: 1 }, { a: "1" }, { a: null }, { a: "null" }, { a: "[]" }];
  expect(unpackRows(packRows<{ a: unknown }>(odd))).toEqual(odd);
});

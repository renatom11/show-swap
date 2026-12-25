// A shop's own number for a card: "SKU-10003" is found by all of it, and by the number at its end. Never by a piece, so that "psa 10" stays a
// search for a grade. Only the vendor and whoever helps at the table search this way (src/lib/data/shop-marks.ts).

const plain = (s: string) => s.normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The two ways to say a SKU, in capitals and without dashes. The second is "" when it has no number of its own at the end. */
export const skuKeys = (sku: string): [whole: string, tail: string] => [plain(sku), /(?:^|[^\d])(\d{3,})\D?$/.exec(sku)?.[1] ?? ""];
/** What a search would be as a SKU. "" for words, for "4/102" and for "charizard 151". */
export function askedSku(q: string): string {
  const s = q.trim();
  return s.length <= 60 && s.length > 1 && /\d/.test(s) && !s.includes("/") && s.split(/\s+/).length <= 2 ? plain(s) : "";
}
export const isSku = (sku: string | undefined, asked: string): boolean => Boolean(sku && asked) && skuKeys(sku!).includes(asked);
/** Those of a list with this SKU first, then what the words found. "E02", "Binder 1" and "E02, Binder 1" are what lies there, for a vendor with several tables. */
export function skuFirst<T extends { sku?: string; table?: string; place?: string }>(items: readonly T[], q: string, found: readonly T[]): { hits: number; found: T[] } {
  const asked = askedSku(q), said = plain(q.trim().replace(/^(?:table|booth)\s+/i, "")), at = (i: T) => said.length > 1 && [i.table, i.place, i.table && i.place && i.table + i.place].some((s) => s && plain(s) === said);
  const hits = asked || said ? items.filter((i) => isSku(i.sku, asked) || at(i)) : [];
  return hits.length ? { hits: hits.length, found: [...hits, ...found.filter((f) => !hits.includes(f))] } : { hits: 0, found: [...found] };
}

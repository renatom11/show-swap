// A shop's own number for a card: "SKU-10003" is found by all of it, and by the number at its end. Never by a piece, so that "psa 10" stays a
// search for a grade. Only the vendor and whoever helps at the table search this way (src/lib/data/shop-marks.ts).

import { askedFor } from "./spoken";

const plain = (s: string) => s.normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The two ways to say a SKU, in capitals and without dashes. The second is "" when it has no number of its own at the end. */
export const skuKeys = (sku: string): [whole: string, tail: string] => [plain(sku), /(?:^|[^\d])(\d{3,})\D?$/.exec(sku)?.[1] ?? ""];
/** What a search would be as a SKU. "" for words, for "4/102" and for "charizard 151". */
export function askedSku(q: string): string {
  const s = q.trim();
  return s.length <= 60 && s.length > 1 && /\d/.test(s) && !s.includes("/") && s.split(/\s+/).length <= 2 ? plain(s) : "";
}
export const isSku = (sku: string | undefined, asked: string): boolean => Boolean(sku && asked) && skuKeys(sku!).includes(asked);
// Where a shop keeps a card, as its file says it: "Bin 12", "Case A", "B2", "Binder 1, Bin 4" for copies in two places.
const KIND = "bin|box|case|binder|shelf|drawer|tray|row|location|loc|place", CODE = "[a-z]{0,2}\\d{1,4}[a-z]?|[a-z]";
const PLACE = new RegExp(`^(?:(${KIND})(?:[\\s#-]+|(?=\\d)))?(${CODE})$`, "i"), ASKS = new RegExp(`^(${KIND})(?:e?s)?(?:[\\s#-]+|(?=\\d))(.+)$`, "i");
const anywhere = (kind: string | undefined) => !kind || /^(loc|location|place)$/i.test(kind);
const code = (s: string) => s.toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, "$1");
/** "12" under the heading "bin" is "Bin 12", and so is "bin 12". Words stay as they are. */
export function placeName(heading: string, cell: string): string {
  const said = cell.replace(/\s+/g, " ").replace(/^(\d+)\.0+$/, "$1"), m = PLACE.exec(said);
  if (!m || (!m[1] && !/^(\d+[a-z]?|[a-z])$/i.test(m[2]))) return said;
  const kind = (m[1] ?? new RegExp(`\\b(${KIND})\\b`).exec(heading)?.[1] ?? "location").toLowerCase().replace(/^loc$/, "location");
  return `${kind[0].toUpperCase()}${kind.slice(1)} ${m[2].toUpperCase()}`;
}
/** "bin 12", "bins 10 to 13", "what's in bin 4 and 7?": whether a place is one of those. Null when nobody asks for a place. */
export function askedPlace(q: string): ((place: string | undefined) => boolean) | null {
  const m = ASKS.exec(q.slice(0, 200).trim().replace(/[?!.]+$/, "").replace(/^what(?:['’]?s| is) in (?:my |the )?/i, ""));
  if (!m) return null;
  // "bin 10 11 12"
  const parts = m[2].replace(/(?<=\d)\s+(?=\d)/g, ",").split(/\s*(?:[,&+]|\band\b)\s*/i).filter(Boolean), one = new RegExp(`^(?:${CODE})$`, "i");
  const tests = parts.map((p) => {
    const r = /^(\d{1,4})\s*(?:-|–|to|through)\s*(\d{1,4})$/i.exec(p);
    return r ? (c: string) => /^\d+$/.test(c) && Number(c) >= Number(r[1]) && Number(c) <= Number(r[2]) : one.test(p) ? (c: string) => c === code(p) : null;
  });
  if (!tests.length || tests.includes(null)) return null;
  return (place) => Boolean(place) && place!.split(", ").some((p) => {
    const at = PLACE.exec(p);
    return at !== null && (anywhere(at[1]) || anywhere(m[1]) || at[1].toLowerCase() === m[1].toLowerCase()) && tests.some((t) => t!(code(at[2])));
  });
}
const ONE = `(?:\\d{1,4}\\s*(?:-|–|to|through)\\s*\\d{1,4}|${CODE})(?![\\p{L}\\d])`;
/** One place or several. Without a comma a second number can be a year, "bin 12 89 griffey": before a name it takes three of them. */
const PUT = (spaced: string) => `(?:${KIND})(?:e?s)?(?:[\\s#-]+|(?=\\d))${ONE}(?:(?:\\s*[,&+]\\s*(?:and\\s+)?|\\s+and\\s+)${ONE}|${spaced})*`;
const NAMED = [new RegExp(`^(.*\\p{L}{2}.*?)[\\s,]+(?:(?:in|from)\\s+)?(?:(?:my|the)\\s+)?(${PUT("\\s+\\d{1,3}(?!\\d)")})$`, "iu"), new RegExp(`^(${PUT("(?:\\s+\\d{1,3}(?![\\p{L}\\d])){2,}")})[\\s,:]+(.*\\p{L}{2}.*)$`, "iu")];
/** "griffey bin 12", "griffey in bins 10 to 13", "bin 12 griffey": the words, and the place. Null without both. */
export function placeIn(q: string): { rest: string; there: (place: string | undefined) => boolean } | null {
  const said = q.slice(0, 200).trim().replace(/[?!.]+$/, "");
  if (askedPlace(said)) return null;
  const end = NAMED[0].exec(said), front = end ? null : NAMED[1].exec(said), there = askedPlace(end?.[2] ?? front?.[1] ?? "");
  return there && { rest: end?.[1] ?? front![2], there };
}
/** For a place such as "Bin 12", what somebody can type to see what is there: "Bin 12" and "Bin 12 to 15". */
export function placeWays(places: readonly string[]): string[] {
  const all = places.flatMap((p) => p.split(", ")).filter((p) => ASKS.test(p)), n = all.map((p) => /^(\D+ )(\d+)$/.exec(p)).find(Boolean);
  return n ? [n[0], `${n[1]}${n[2]} to ${Number(n[2]) + 3}`] : all.slice(0, 1);
}
/** Those of a list with this SKU first, then what the words found. "E02", "Binder 1" and "E02, Binder 1" are what lies there. Who asks for "bin 12" gets that and nothing else. `look`: the search by words, for "griffey bin 12". */
export function skuFirst<T extends { sku?: string; table?: string; place?: string }>(items: readonly T[], q: string, found: readonly T[], look?: (these: T[], words: string) => readonly T[]): { hits: number; found: T[] } {
  const there = askedPlace(q), named = there || !look ? null : placeIn(q), at1 = there ?? named?.there, here = at1 ? items.filter((i) => at1(i.place)) : [], lies = named && here.length ? [...look!(here, askedFor(named.rest))] : here;
  if (lies.length) return { hits: lies.length, found: lies };
  const asked = askedSku(q), said = plain(q.trim().replace(/^(?:table|booth)\s+/i, "")), at = (i: T) => said.length > 1 && [i.table, i.place, i.table && i.place && i.table + i.place].some((s) => s && plain(s) === said);
  const hits = asked || said ? items.filter((i) => isSku(i.sku, asked) || at(i)) : [];
  return hits.length ? { hits: hits.length, found: [...hits, ...found.filter((f) => !hits.includes(f))] } : { hits: 0, found: [...found] };
}

// The list of every case: which cards are in it, and of each what a show is searched, filtered, sorted and counted by. Nearly every page
// about a show asks for that, and asking the tables costs three or four rows read for each card, 4,000 cards at a big show. So each case
// has its list kept (src/lib/db/kept.ts), and a hold or a sale only makes the list of that one case be read again.
//
// What a page prints about a card is always read from the tables, by the ids found here.
import { isSoldCopy } from "./handed";
import { getDb, kept, keptWork, type Changed } from "@/lib/db";
import { boothName, copiesIn, linesOff, namesOff } from "./old-names";
import { cameLater, type CameLater } from "@/lib/fresh/rule";
import type { Card, CardLocation, Intent, ShowCardStatus, ShowVendor } from "@/lib/types";

const STATUSES: readonly ShowCardStatus[] = ["available", "reserved", "sold", "traded"];
const PLACES: readonly CardLocation[] = ["on_floor", "behind_case", "off_site"];
const INTENTS: readonly Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];

/** One card in a case. */
export interface Listed {
  id: number; // of the show card
  card_id: number;
  show_vendor_id: number;
  /** The vendor's user id. */
  owner_id: number;
  status: ShowCardStatus;
  location: CardLocation;
  intent: Intent;
  name: string;
  set_name: string;
  card_number: string;
  variant: string;
  category: string;
  grader: string;
  grade: string;
  /** The set and pocket it belongs to (card_slots), "" when that cannot be told. */
  set_key: string;
  slot: string;
  total: number | null;
  /** Not 0: somebody else's card (./lent.ts). */
  lent: number;
  /** Which of the vendor's tables it is on, "" when that was not said or there is only one (src/lib/booths.ts). */
  table: string;
  /** Of the card, or the one its set is named after. null: nobody said. */
  year: number | null;
  /** One of several copies, sold (./copies.ts). Only the vendor's own pages list it: visitors see the line it came from. */
  copy: boolean;
  /** Several copies: put aside by hand (./copies.ts). For the vendor's own pages. */
  held: number;
  /** Not 0: so many of the copies are here (./part.ts). */
  part: number;
  /** On hold for another show on the same day (./same-day.ts). */
  away: number;
}
export interface OpenCase extends ShowVendor { name: string; /** What its owner calls it, where visitors read something else (./old-names.ts). */ typed?: string; /** Why visitors do not read one of its lines, for its owner. */ off?: string; /** Another table had this name first, and this one has neither a number nor cards: in no list that visitors read (listedCases). */ unlisted?: true; bio: string; cards: readonly Listed[] }

/** As it is stored: names of sets and the like once, and the three words as one number. */
interface Packed { words: string[]; rows: [id: number, card: number, how: number, name: number, set: number, number: string, variant: number, category: number, grader: number, grade: number, key: number, slot: string, total: number | null, /** Put in, in ms. */ at: number, year: number | null, /** 0 is left out, unless there is a table after it. */ lent?: number, table?: string, /** Both, or neither. */ part?: number, away?: number][]; /** Cards that were no part of setting the case up, for ./fresh. */ late: CameLater[] }

/** The cards these writes were about. An entry that is in no case any more names none: taking one out is a change of everything (kept.ts). */
const cardsOf = ({ cards, entries }: Changed): number[] => [...new Set([...cards, ...(!entries.length ? [] : getDb().prepare("SELECT card_id FROM show_cards WHERE id IN (SELECT value FROM json_each(?))")
  .all(JSON.stringify(entries)) as { card_id: number }[]).map((r) => r.card_id)])];
/** SQL for some cards of the case that the query before it is about: a row or two for each, by the index. */
const ONLY = " AND sc.card_id IN (SELECT value FROM json_each(?))";
/**
 * What is printed on the cards of one case, for one purpose: a row for each card, kept until a card comes in, goes out or is written over.
 * Then only that card is read again. `sql` ends with "WHERE sc.show_vendor_id = ?" and may say more after it, but nothing that a hold, a move
 * or a sale changes. `cardOf` finds the card of a row, `order` puts them in order.
 */
export function rowsOfCase<T>(name: string, showVendorId: number, sql: string, cardOf: (row: T) => number, order?: (a: T, b: T) => number): readonly T[] {
  const read = (some: string, ...more: string[]) => { const rows = getDb().prepare(sql + some).all(showVendorId, ...more) as T[]; return order ? rows.sort(order) : rows; };
  return keptWork(`${name} ${showVendorId}`, [`print ${showVendorId}`], () => read(""), {
    worth: 30,
    patch: (had, changed) => {
      const ids = new Set(cardsOf(changed));
      if (!ids.size) return had;
      const rows = [...had.filter((r) => !ids.has(cardOf(r))), ...read(ONLY, JSON.stringify([...ids]))];
      return order ? rows.sort(order) : rows;
    },
  });
}

/** Cards by the sets they are from, first made first: `sql` joins card_slots (k) and cards (c) and ends in its WHERE. One card more or less and only that one is read again. */
export function slotRows<T extends { id: number }>(name: string, sql: string, ...params: string[]): readonly T[] {
  return keptWork(`${name} ${params.join(" ")}`, ["cards", "card_slots", "show_cards"], () => getDb().prepare(`${sql} ORDER BY c.id`).all(...params) as T[], {
    patch: (had, changed) => {
      const ids = new Set(cardsOf(changed));
      if (!ids.size) return had;
      // +: by the card, not by the set.
      const now = getDb().prepare(`${sql.replace(/\bk\.set_key (?==|IN)|\bc\.owner_id (?==|IN)/g, "+$&")} AND c.id IN (SELECT value FROM json_each(?))`).all(...params, JSON.stringify([...ids])) as T[];
      return now.length || had.some((c) => ids.has(c.id)) ? [...had.filter((c) => !ids.has(c.id)), ...now].sort((a, b) => a.id - b.id) : had;
    },
  });
}

/** Everything written on the cards of a case, by card id. A hold, a move or a sale does not change it, and a day has hundreds of those. */
export const cardsIn = (showVendorId: number): ReadonlyMap<number, Card> => {
  const rows = rowsOfCase<Card>("cards", showVendorId, "SELECT c.* FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ?", (c) => c.id);
  let by = byCard.get(rows);
  if (!by) byCard.set(rows, (by = new Map(rows.map((c) => [c.id, c]))));
  return by;
};
const byCard = new WeakMap<readonly Card[], Map<number, Card>>();

/** `had`: what it was before `changed`. */
function pack(showVendorId: number, had?: Packed, changed?: Changed): Packed {
  const ids = had && changed && new Set(cardsOf(changed)), words: string[] = had ? [...had.words] : [], at = new Map(words.map((w, i) => [w, i]));
  if (had && !ids?.size) return had;
  const word = (w: string) => {
    let i = at.get(w);
    if (i === undefined) { at.set(w, (i = words.length)); words.push(w); }
    return i;
  };
  const print = cardsIn(showVendorId);
  const rows: Packed["rows"] = (getDb().prepare(
    `SELECT sc.id AS id, sc.card_id AS card_id, sc.status AS status, sc.location AS location, COALESCE(k.set_key, '') AS set_key, COALESCE(k.slot, '') AS slot, k.total AS total, sc.added_at AS added_at, sc.lent AS lent, sc.at_table AS at_table, sc.held AS held, sc.part AS part, sc.away AS away
     FROM show_cards sc LEFT JOIN card_slots k ON k.card_id = sc.card_id WHERE sc.show_vendor_id = ?${ids ? ONLY : ""} ORDER BY sc.id`,
  ).all(showVendorId, ...(ids ? [JSON.stringify([...ids])] : [])) as Pick<Listed & { added_at: string; at_table: string }, "id" | "card_id" | "status" | "location" | "set_key" | "slot" | "total" | "added_at" | "lent" | "at_table" | "held" | "part" | "away">[]).map((r) => {
    const c = print.get(r.card_id)!;
    return [
      r.id, r.card_id, (c.quantity > 1 ? r.held * 128 : 0) + (isSoldCopy(c) || (c.gone_qty && r.status === "sold") ? 64 : 0) + STATUSES.indexOf(r.status) * 16 + PLACES.indexOf(r.location) * 4 + INTENTS.indexOf(c.intent), word(c.name), word(c.set_name), c.card_number, word(c.variant), word(c.category), word(c.grader), word(c.grade), word(r.set_key), r.slot, r.total,
      r.added_at ? Date.parse(r.added_at) : 0, c.year || Number(/\b(?:19|20)\d\d\b/.exec(c.set_name)?.[0]) || null, ...(r.part || r.away ? [r.lent, r.at_table, r.part, r.away] : r.at_table ? [r.lent, r.at_table] : r.lent ? [r.lent] : []) as [number?, string?, number?, number?],
    ];
  });
  const all = had && ids ? [...had.rows.filter((r) => !ids.has(r[1])), ...rows].sort((a, b) => a[0] - b[0]) : rows;
  return { words, late: cameLater(all.map((r) => ({ id: r[0], added_at: r[13] }))), rows: all };
}

/** Small tables too: a show has dozens, and they are read together. */
const packed = (showVendorId: number) => keptWork(`case ${showVendorId}`, [`case ${showVendorId}`], () => pack(showVendorId), { worth: 30, patch: (had, changed) => pack(showVendorId, had, changed) });

// Unpacked and sorted for as long as the lists it was made from are the ones in force.
const open = new WeakMap<Packed, { user: number; cards: Listed[] }>();
function unpack(p: Packed, showVendorId: number, userId: number): Listed[] {
  const had = open.get(p);
  if (had?.user === userId) return had.cards;
  const w = p.words;
  const cards = p.rows.map(([id, card_id, how, name, set, card_number, variant, category, grader, grade, key, slot, total, , year, lent, table, part, away]): Listed => ({
    id, card_id, show_vendor_id: showVendorId, owner_id: userId, status: STATUSES[(how >> 4) & 3], location: PLACES[(how >> 2) & 3], intent: INTENTS[how & 3],
    name: w[name], set_name: w[set], card_number, variant: w[variant], category: w[category], grader: w[grader], grade: w[grade], set_key: w[key], slot, total, year, lent: lent ?? 0, table: table ?? "", copy: (how & 64) > 0, held: how >> 7, part: part ?? 0, away: away ?? 0,
  }));
  open.set(p, { user: userId, cards });
  return cards;
}

/** Every case at a show that has not been taken down, by registration. */
export function openCases(showId: number): OpenCase[] {
  const regs = kept<ShowVendor & { name: string; bio: string }>(
    "SELECT sv.*, u.name AS name, u.bio AS bio FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id", showId);
  const off = namesOff(regs), copies = copiesIn(regs), lines = linesOff(regs);
  return regs.map((r) => {
    const cards = withoutCopies(unpack(packed(r.id), r.id, r.user_id));
    return { ...r, ...(off.has(r.user_id) && { name: boothName(r.booth), typed: r.name }), ...lines.get(r.id), ...(!cards.length && copies.has(r.id) && { unlisted: true as const }), cards };
  });
}
/** Those that visitors find in a list, on the map or by name. */
export const listedCases = (showId: number): OpenCase[] => openCases(showId).filter((c) => !c.unlisted);
// The same list for as long as it was made from the same one: see listedAt.
const lines = new WeakMap<readonly Listed[], readonly Listed[]>();
function withoutCopies(cards: readonly Listed[]): readonly Listed[] {
  let had = lines.get(cards);
  if (!had) lines.set(cards, (had = cards.some((c) => c.copy) ? cards.filter((c) => !c.copy) : cards));
  return had;
}

/** The cards of a case that came after it had been set up, as far as that can be told without the show's doors (src/lib/fresh/rule.ts). */
export const cameLaterIn = (showVendorId: number): readonly CameLater[] => packed(showVendorId).late;

/** How each card of a case is, and when it was put in, in ms. 0: before that was written down. */
export const howIn = (showVendorId: number): { card_id: number; status: ShowCardStatus; location: CardLocation; intent: Intent; at: number }[] =>
  packed(showVendorId).rows.map((r) => ({ card_id: r[1], status: STATUSES[(r[2] >> 4) & 3], location: PLACES[(r[2] >> 2) & 3], intent: INTENTS[r[2] & 3], at: r[13] }));

/** The cards of one case, whether or not it was taken down. */
export function listedIn(showVendorId: number, userId: number): Listed[] {
  return unpack(packed(showVendorId), showVendorId, userId);
}

/** SQLite's NOCASE: only A to Z, and by code point. */
const lower = (s: string) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase());
export const sameNocase = (a: string, b: string) => a === b || lower(a) === lower(b);
export function compareNocase(a: string, b: string): number {
  const x = lower(a), y = lower(b);
  return compareText(x, y);
}
function compareText(x: string, y: string): number {
  if (x === y) return 0;
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    let p = x.charCodeAt(i), q = y.charCodeAt(i);
    if (p === q) continue;
    // Halves of a character above U+FFFF come after everything below it.
    if (p >= 0xd800 && q >= 0xd800) { p += p >= 0xe000 ? -0x800 : 0x2000; q += q >= 0xe000 ? -0x800 : 0x2000; }
    return p - q;
  }
  return x.length - y.length;
}

/** The same cards, first put in first. */
export const listedById = (showId: number): Listed[] => openCases(showId).flatMap((c) => c.cards).sort((a, b) => a.id - b.id);

/** What somebody can walk up to first, then what is on hold, then what the vendor has at home, then gone; by name in each group. */
export const inOrder = (cards: readonly Listed[]): Listed[] =>
  // Lower case once per card, not once per comparison.
  cards.map((l) => ({ l, gone: isThere(l) && l.location === "off_site" ? 2 : isGone(l.status), name: lower(l.name), set: lower(l.set_name) }))
    .sort((a, b) => a.gone - b.gone || compareText(a.name, b.name) || compareText(a.set, b.set) || a.l.id - b.l.id).map((x) => x.l);
const isGone = (s: ShowCardStatus) => (s === "available" ? 0 : s === "reserved" ? 1 : 3);
const MAX_SORTED = 6;
const sorted = new Map<number, { cases: readonly (readonly Listed[])[]; all: Listed[] }>();
/** Every card at a show, inOrder(). */
export function listedAt(showId: number): readonly Listed[] {
  const cases = openCases(showId).map((c) => c.cards), had = sorted.get(showId);
  if (had && had.cases.length === cases.length && had.cases.every((c, i) => c === cases[i])) return had.all;
  const all = inOrder(cases.flat());
  sorted.delete(showId);
  sorted.set(showId, { cases, all });
  if (sorted.size > MAX_SORTED) sorted.delete(sorted.keys().next().value!);
  return all;
}

export const isThere = (l: Pick<Listed, "status">) => l.status === "available" || l.status === "reserved";
/** Not sold, and at the vendor's table. */
export const isAtTable = (l: Pick<Listed, "status" | "location">) => isThere(l) && l.location !== "off_site";

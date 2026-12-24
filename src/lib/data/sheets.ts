// The list of every case: which cards are in it, and of each what a show is searched, filtered, sorted and counted by. Nearly every page
// about a show asks for that, and asking the tables costs three or four rows read for each card, 4,000 cards at a big show. So each case
// has its list kept (src/lib/db/kept.ts), and a hold or a sale only makes the list of that one case be read again.
//
// What a page prints about a card is always read from the tables, by the ids found here.
import { getDb, kept, keptWork } from "@/lib/db";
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
}
export interface OpenCase extends ShowVendor { name: string; bio: string; cards: readonly Listed[] }

/** As it is stored: names of sets and the like once, and the three words as one number. */
interface Packed { words: string[]; rows: [id: number, card: number, how: number, name: number, set: number, number: string, variant: number, category: number, grader: number, grade: number, key: number, slot: string, total: number | null][]; /** Cards that were no part of setting the case up, for ./fresh. */ late: CameLater[] }

/** Everything written on the cards of a case, by card id. A hold, a move or a sale does not change it, and a day has hundreds of those. */
export const cardsIn = (showVendorId: number): ReadonlyMap<number, Card> => {
  const rows = keptWork(`cards ${showVendorId}`, [`print ${showVendorId}`], () => getDb().prepare("SELECT c.* FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ?").all(showVendorId) as Card[], { worth: 30 });
  let by = byCard.get(rows);
  if (!by) byCard.set(rows, (by = new Map(rows.map((c) => [c.id, c]))));
  return by;
};
const byCard = new WeakMap<readonly Card[], Map<number, Card>>();

function pack(showVendorId: number): Packed {
  const words: string[] = [], at = new Map<string, number>();
  const word = (w: string) => {
    let i = at.get(w);
    if (i === undefined) { at.set(w, (i = words.length)); words.push(w); }
    return i;
  };
  const print = cardsIn(showVendorId);
  const rows = (getDb().prepare(
    `SELECT sc.id AS id, sc.card_id AS card_id, sc.status AS status, sc.location AS location, COALESCE(k.set_key, '') AS set_key, COALESCE(k.slot, '') AS slot, k.total AS total, sc.added_at AS added_at
     FROM show_cards sc LEFT JOIN card_slots k ON k.card_id = sc.card_id WHERE sc.show_vendor_id = ? ORDER BY sc.id`,
  ).all(showVendorId) as Pick<Listed & { added_at: string }, "id" | "card_id" | "status" | "location" | "set_key" | "slot" | "total" | "added_at">[]).map((r) => {
    const { intent, name, set_name, card_number, variant, category, grader, grade } = print.get(r.card_id)!;
    return { ...r, intent, name, set_name, card_number, variant, category, grader, grade };
  });
  return {
    words,
    late: cameLater(rows),
    rows: rows.map((r) => [
      r.id, r.card_id, STATUSES.indexOf(r.status) * 16 + PLACES.indexOf(r.location) * 4 + INTENTS.indexOf(r.intent), word(r.name), word(r.set_name), r.card_number, word(r.variant), word(r.category), word(r.grader), word(r.grade), word(r.set_key), r.slot, r.total,
    ]),
  };
}

/** Small tables too: a show has dozens, and they are read together. */
const packed = (showVendorId: number) => keptWork(`case ${showVendorId}`, [`case ${showVendorId}`], () => pack(showVendorId), { worth: 30 });

// Unpacked and sorted for as long as the lists it was made from are the ones in force.
const open = new WeakMap<Packed, { user: number; cards: Listed[] }>();
function unpack(p: Packed, showVendorId: number, userId: number): Listed[] {
  const had = open.get(p);
  if (had?.user === userId) return had.cards;
  const w = p.words;
  const cards = p.rows.map(([id, card_id, how, name, set, card_number, variant, category, grader, grade, key, slot, total]): Listed => ({
    id, card_id, show_vendor_id: showVendorId, owner_id: userId, status: STATUSES[how >> 4], location: PLACES[(how >> 2) & 3], intent: INTENTS[how & 3],
    name: w[name], set_name: w[set], card_number, variant: w[variant], category: w[category], grader: w[grader], grade: w[grade], set_key: w[key], slot, total,
  }));
  open.set(p, { user: userId, cards });
  return cards;
}

/** Every case at a show that has not been taken down, by registration. */
export function openCases(showId: number): OpenCase[] {
  const regs = kept<ShowVendor & { name: string; bio: string }>(
    "SELECT sv.*, u.name AS name, u.bio AS bio FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id", showId);
  return regs.map((r) => ({ ...r, cards: unpack(packed(r.id), r.id, r.user_id) }));
}

/** The cards of a case that came after it had been set up, as far as that can be told without the show's doors (src/lib/fresh/rule.ts). */
export const cameLaterIn = (showVendorId: number): readonly CameLater[] => packed(showVendorId).late;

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

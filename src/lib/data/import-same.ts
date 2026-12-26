// The same collection from two apps, or from an app and a sheet: the import knows a card again by its key, and every app has keys of its
// own. Here the cards of a file that are not known yet are compared with everything the person has, by what is printed on the card.
import { getDb } from "@/lib/db";
import { sportIn } from "@/lib/tables/line";
import type { ImportedCard } from "@/lib/importers/types";
import type { Card, CardSource } from "@/lib/types";
import { updateCard } from "./cards";
import { HANDED, handedKeys } from "./handed";
import { lentLocked } from "./lent-settle";
import { markKeeper } from "./shop-marks";
import { assertActive } from "./standing";
import { tx } from "./util";
import { followPlaces } from "./which-table";
import { goneCards, type OwnedRow } from "./import-match";
import { fits, look, type Look, type Text } from "@/lib/same-card";

/** A card of the file and the one that is here, which may be it. */
export interface Pair { id: number; source: CardSource; /** What only one of them says: 0 is the same card. */ open: number; /** What "yes" writes into the card here. */ adds: Partial<ImportedCard>; has: Text }
const EMPTY_ONLY = ["category", "set_name", "card_number", "year", "variant", "condition", "grader", "cert_number"] as const;
/** "Bradshaw football" was read before a sport left the name. */
const calledBetter = (had: Text, c: ImportedCard) => sportIn(had.name)?.name.toLowerCase() === c.name.toLowerCase();
const addsTo = (had: Text, c: ImportedCard): Partial<ImportedCard> => Object.fromEntries([...(calledBetter(had, c) ? [["name", c.name]] : []), ...EMPTY_ONLY.filter((f) => !had[f] && c[f] && !(f === "condition" && (had.grader || had.grade))).map((f) => [f, c[f]])]);
/** Nobody can say for them: something would be written into a card of theirs, or a line they typed would be left out for one that says more or less. */
const doubtful = (p: Pair, typed: boolean) => Object.keys(p.adds).length > 0 || (typed && p.open > 0);

/**
 * The keys of the cards in a file that the person has already, from somewhere else. `cards` as matchImport returned them, `owned` as
 * rowsByKey did. A card here stands for one entry of the file. What was sold or handed over does not count: this one is another copy.
 * One that contradicts the card here is another card (@/lib/same-card). `typed`: lines of their own.
 */
export function sameCards(userId: number, source: CardSource, owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[], typed = false): { keys: Set<string>; from: CardSource | null; /** Key -> cards.id of the one that is here. */ rows: Map<string, number>; pairs: Map<string, Pair>; /** Those that need a yes or a no. */ asks: Set<string> } {
  const pairs = new Map<string, Pair>();
  const done = () => {
    const from = new Map<CardSource, number>();
    for (const p of pairs.values()) from.set(p.source, (from.get(p.source) ?? 0) + 1);
    return { keys: new Set(pairs.keys()), from: [...from].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, rows: new Map([...pairs].map(([k, p]) => [k, p.id])), pairs, asks: new Set([...pairs].filter(([, p]) => doubtful(p, typed)).map(([k]) => k)) };
  };
  const inFile = new Set(cards.map((c) => c.dedupe_key)), handed = handedKeys(userId, source);
  const fresh = cards.filter((c) => !owned.has(c.dedupe_key) && !handed.has(c.dedupe_key));
  if (!fresh.length) return done();
  const rows = (getDb().prepare(
    `SELECT c.id, c.source, c.dedupe_key, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.cert_number
     FROM cards c WHERE c.owner_id = ? AND c.quantity > 0 AND NOT ${HANDED("c")} AND (c.source <> ? OR c.source = 'generic') ORDER BY c.id`,
  ).all(userId, source) as (Text & { id: number; source: CardSource; dedupe_key: string })[]).filter((r) => r.source !== source || !inFile.has(r.dedupe_key));
  if (!rows.length) return done();
  const gone = goneCards(userId);
  // By a word of the name and by the cert, so that not every card is compared with every other.
  const at = new Map<string, { look: Look; row: (typeof rows)[number] }[]>();
  const places = (l: Look) => [...new Set([l.cert && `#${l.cert}`, ...l.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => (l.number ? `${w} ${l.number}` : w))])].filter(Boolean);
  for (const row of rows) {
    if (gone.has(row.id)) continue;
    const l = look(row);
    for (const p of [...places(l), ...(l.number ? places({ ...l, number: "" }) : [])]) { const have = at.get(p); if (have) have.push({ look: l, row }); else at.set(p, [{ look: l, row }]); }
  }
  const used = new Set<number>(), looks = fresh.map(look);
  // Those that are the same in everything first, so that no other line takes their card. Then the one that fits best.
  for (const sure of [true, false]) fresh.forEach((c, i) => {
    if (pairs.has(c.dedupe_key)) return;
    const l = looks[i], can: { open: number; o: { look: Look; row: (typeof rows)[number] } }[] = [], seen = new Set<number>();
    for (const p of [...places(l), ...(l.number ? places({ ...l, number: "" }) : [])]) for (const o of (at.get(p) ?? []).slice(0, 200)) {
      if (used.has(o.row.id) || seen.has(o.row.id)) continue;
      seen.add(o.row.id);
      const open = fits(l, o.look, !typed);
      if (open === null || (sure && open)) continue;
      can.push({ open, o });
      if (sure) break;
    }
    if (!can.length) return;
    const best = can.reduce((a, b) => (b.open < a.open ? b : a));
    // "Topps Largent" fits a 1977 and a 1978 alike. Which one is meant nobody can say, so a line is a card of its own.
    if (typed && best.open && can.some((x) => x !== best && fits(x.o.look, best.o.look) === null)) return;
    used.add(best.o.row.id);
    pairs.set(c.dedupe_key, { id: best.o.row.id, source: best.o.row.source, open: best.open, adds: addsTo(best.o.row, c), has: best.o.row });
  });
  return done();
}
/**
 * What becomes of them. Not answered: only what changes no card is the same card, and `asks` waits. "No" is about those that were asked about,
 * and about all of them where nobody had to be asked.
 */
export function settled(found: ReturnType<typeof sameCards>, answer: string | undefined): { /** The cards that are here already: not saved again. */ rows: Map<string, number>; waits: boolean } {
  const asked = found.asks.size > 0, no = answer === "add";
  return { waits: asked && answer !== "same" && !no, rows: new Map([...found.rows].filter(([k]) => !no || (asked && !found.asks.has(k)))) };
}

/** "Yes, the same cards": what the file knows and the card here does not say yet is written in. Nothing that is filled in changes, but a name that still has the sport in it. */
export function fillSame(userId: number, cards: readonly ImportedCard[], rows: ReadonlyMap<string, number>): number {
  assertActive(userId);
  if (!rows.size) return 0;
  const db = getDb(), own = db.prepare("SELECT * FROM cards WHERE id = ? AND owner_id = ?"), lent = lentLocked(userId);
  return tx(() => {
    const keepMark = markKeeper(userId), moved: number[] = [];
    let n = 0;
    for (const c of cards) {
      const id = rows.get(c.dedupe_key), had = id !== undefined && !lent.has(id) ? (own.get(id, userId) as Card | undefined) : undefined;
      if (!had) continue;
      if ((c.sku || c.place) && keepMark(had.id, { sku: c.sku ?? "", place: c.place ?? "" })) moved.push(had.id);
      const add = addsTo(had, c);
      if (!Object.keys(add).length) continue;
      updateCard(userId, had.id, add);
      n++;
    }
    followPlaces(userId, moved);
    return n;
  });
}

/**
 * The cards of the last import from this app that the new file does not have. `cards` as matchImport returned them, `here`: the rows that
 * sameCards found for others of them. Nothing is said when the two files have little in common.
 */
export function notInFile(owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[], here: Iterable<number> = []): { rows: OwnedRow[]; /** More than one in five: the file may be only a part of what they have. */ part: boolean } {
  const inFile = new Set(cards.map((c) => c.dedupe_key)), known = new Set(here);
  const rows = [...owned.values()].filter((r) => !r.handed && !r.gone && r.quantity !== 0);
  const out = rows.filter((r) => !inFile.has(r.dedupe_key) && !known.has(r.id));
  return { rows: out.length * 2 > rows.length ? [] : out, part: out.length * 5 > rows.length };
}

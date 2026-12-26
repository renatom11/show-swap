// The same sheet a week later, with three lines more: which card came of which line of a pasted list, by its words. Whatever was answered or put
// right since (a brand, a sport, the whole name), the line is that card and is neither asked about nor added again. The owner's alone.
import { getDb } from "@/lib/db";
import { MARKED_GONE, isHandedOver } from "./handed";
import { goneCards } from "./import-match";
import { assertActive } from "./standing";
import { tx } from "./util";
import type { Card } from "@/lib/types";
import type { ImportedCard } from "@/lib/importers/types";
import { betterOwn } from "@/lib/tables/better";
import { deleteCard, updateCard, type CardInput } from "./cards";
import { NotAllowedError, ValidationError } from "./errors";
import { fits, look } from "@/lib/same-card";
import { hangsOn } from "./twice";

export interface KnownLine { id: number; name: string; about: string; /** Copies here now. */ have: number; /** Sold, traded or given away since. */ gone: boolean; /** It was saved before lines were read as they are now, and is put right with saving. */ old?: true; /** That it has a sport already. */ category: string }
const flat = (words: string) => words.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);

type Row = Card & { away: number };
/** By the number of the line. `cards`: what each line says today, for those that were saved before lines were noted down. */
export function knownLines(userId: number, words: ReadonlyMap<number, string>, cards: ReadonlyMap<number, ImportedCard> = new Map()): Map<number, KnownLine> {
  const out = new Map<number, KnownLine>();
  if (!words.size) return out;
  const gone = goneCards(userId);
  const known = (c: Row, more: Partial<Card> = {}): KnownLine => { const r = { ...c, ...more }; return {
    id: c.id, name: r.name, about: [r.year, r.set_name, r.card_number && `#${r.card_number.replace(/^#/, "")}`, r.variant, `${r.grader} ${r.grade}`.trim() || r.condition].filter(Boolean).join(" "),
    have: c.quantity, gone: !c.quantity || c.away > 0 || gone.has(c.id) || isHandedOver(c.id), category: c.category,
  }; };
  const rows = getDb().prepare(`SELECT l.words, c.*, ${MARKED_GONE("c")} AS away FROM list_lines l JOIN cards c ON c.id = l.card_id WHERE l.user_id = ? AND c.owner_id = l.user_id AND l.words IN (SELECT value FROM json_each(?))`)
    .all(userId, JSON.stringify([...new Set([...words.values()].map(flat))])) as (Row & { words: string })[];
  const by = new Map(rows.map((c): [string, KnownLine] => [c.words, known(c)]));
  for (const [at, w] of words) { const k = by.get(flat(w)); if (k) out.set(at, k); }
  const left = new Map([...cards].filter(([at]) => words.has(at) && !out.has(at)));
  for (const [at, { row, better }] of left.size ? before(userId, left) : []) out.set(at, better ? { ...known(row, { ...better, ...emptyOnly({ ...row, ...better }, left.get(at)!) }), old: true } : known(row));
  return out;
}
const EMPTY = ["set_name", "card_number", "year", "variant", "condition", "category"] as const;
/** What the line says and the card does not. */
const emptyOnly = (row: Partial<Card>, line: ImportedCard) => Object.fromEntries(EMPTY.filter((f) => !row[f] && line[f] && !(f === "condition" && (row.grade || row.grader))).map((f) => [f, line[f]])) as Partial<CardInput>;
/**
 * "75 Yount" of a list from before is the Yount of 1975 on this one: the name still has the words of the line, so it is read again and compared.
 * One that says all the same is that card, too. Where only an old name leaves something open, a line without a brand say, it still is the card.
 */
function before(userId: number, lines: ReadonlyMap<number, ImportedCard>): Map<number, { row: Row; better: ReturnType<typeof betterOwn> }> {
  const out = new Map<number, { row: Row; better: ReturnType<typeof betterOwn> }>(), used = new Set<number>(), word = (name: string) => name.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const wanted = new Set([...lines.values()].flatMap((c) => word(c.name))), at = new Map<string, { row: Row; better: ReturnType<typeof betterOwn>; look: ReturnType<typeof look> }[]>();
  const rows = getDb().prepare(`SELECT c.*, ${MARKED_GONE("c")} AS away FROM cards c WHERE c.owner_id = ? AND c.source IN ('generic', 'manual') AND c.copy_of IS NULL AND NOT EXISTS (SELECT 1 FROM list_lines l WHERE l.card_id = c.id) ORDER BY c.id`).all(userId) as Row[];
  for (const row of rows) {
    if (!word(row.name).some((w) => wanted.has(w))) continue;
    const better = betterOwn(row), r = { row, better, look: look({ ...row, ...better }) };
    for (const w of new Set(word(r.better?.name ?? row.name))) { const have = at.get(w); if (have) have.push(r); else at.set(w, [r]); }
  }
  for (const sure of [true, false]) for (const [n, card] of lines) {
    if (out.has(n)) continue;
    const l = look(card), can = [...new Set(word(card.name).flatMap((w) => at.get(w) ?? []))].flatMap((r) => { const open = used.has(r.row.id) ? null : fits(l, r.look); return open === null || (open > 0 && (sure || !r.better)) ? [] : [{ r, open }]; });
    // One they still have before one that was sold.
    const best = can.sort((a, b) => a.open - b.open || Number(a.r.row.away > 0 || !a.r.row.quantity) - Number(b.r.row.away > 0 || !b.r.row.quantity))[0];
    if (!best) continue;
    used.add(best.r.row.id);
    out.set(n, { row: best.r.row, better: best.r.better });
  }
  return out;
}
/** Those are put right where they stand, with what was answered about the line. Returns how many. */
export function readLines(userId: number, lines: Iterable<readonly [cardId: number, line: ImportedCard]>): number {
  assertActive(userId);
  const get = getDb().prepare("SELECT * FROM cards WHERE id = ? AND owner_id = ?");
  return tx(() => {
    let n = 0;
    for (const [id, line] of lines) {
      const row = get.get(id, userId) as Card | undefined, better = row && betterOwn(row);
      if (!row || !better) continue;
      try { updateCard(userId, id, { ...better, ...emptyOnly({ ...row, ...better }, line) }); n++; } catch (e) { if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e; } // in somebody else's case just now
    }
    return n;
  });
}
/** "Monster Boxes Card": a line about a box that was saved as a card once. Only what nothing hangs on. `words`: of the lines that are boxes now. */
export function boxesAsCards(userId: number, words: readonly string[]): { id: number; name: string }[] {
  if (!words.length) return [];
  const word = (s: string) => (s.toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => !/^(?:cards?|each|per|an?)$/.test(w)), lines = words.map((w) => new Set(word(w))), hangs = hangsOn();
  const rows = getDb().prepare("SELECT id, name FROM cards WHERE owner_id = ? AND source = 'generic' AND copy_of IS NULL AND quantity > 0 AND year IS NULL AND set_name = '' AND card_number = '' AND cert_number = '' AND (name LIKE '%box%' OR name LIKE '%bin%') ORDER BY id").all(userId) as { id: number; name: string }[];
  return rows.filter((c) => { const said = word(c.name); return said.length > 1 && lines.some((l) => said.every((w) => l.has(w))) && !hangs(c.id); });
}
export function dropBoxesAsCards(userId: number, words: readonly string[]): number {
  assertActive(userId);
  const cards = boxesAsCards(userId, words);
  let n = 0;
  for (const c of cards) try { deleteCard(userId, c.id); n++; } catch (e) { if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e; }
  return n;
}
/** Once they are saved. */
export function noteLines(userId: number, lines: Iterable<readonly [words: string, cardId: number]>): void {
  assertActive(userId);
  const put = getDb().prepare("INSERT INTO list_lines (user_id, words, card_id) VALUES (?, ?, ?) ON CONFLICT (user_id, words) DO UPDATE SET card_id = excluded.card_id");
  tx(() => { for (const [words, id] of lines) if (flat(words)) put.run(userId, flat(words), id); });
}

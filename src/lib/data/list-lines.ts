// The same sheet a week later, with three lines more: which card came of which line of a pasted list, by its words. Whatever was answered or put
// right since (a brand, a sport, the whole name), the line is that card and is neither asked about nor added again. The owner's alone.
import { getDb } from "@/lib/db";
import { MARKED_GONE, isHandedOver } from "./handed";
import { goneCards } from "./import-match";
import { assertActive } from "./standing";
import { tx } from "./util";
import type { Card } from "@/lib/types";

export interface KnownLine { id: number; name: string; about: string; /** Copies here now. */ have: number; /** Sold, traded or given away since. */ gone: boolean }
const flat = (words: string) => words.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);

/** By the number of the line. */
export function knownLines(userId: number, words: ReadonlyMap<number, string>): Map<number, KnownLine> {
  const out = new Map<number, KnownLine>();
  if (!words.size) return out;
  const rows = getDb().prepare(`SELECT l.words, c.*, ${MARKED_GONE("c")} AS away FROM list_lines l JOIN cards c ON c.id = l.card_id WHERE l.user_id = ? AND c.owner_id = l.user_id AND l.words IN (SELECT value FROM json_each(?))`)
    .all(userId, JSON.stringify([...new Set([...words.values()].map(flat))])) as (Card & { words: string; away: number })[];
  if (!rows.length) return out;
  const gone = goneCards(userId), by = new Map(rows.map((c): [string, KnownLine] => [c.words, {
    id: c.id, name: c.name, about: [c.year, c.set_name, c.card_number && `#${c.card_number.replace(/^#/, "")}`, c.variant, `${c.grader} ${c.grade}`.trim() || c.condition].filter(Boolean).join(" "),
    have: c.quantity, gone: !c.quantity || c.away > 0 || gone.has(c.id) || isHandedOver(c.id),
  }]));
  for (const [at, w] of words) { const k = by.get(flat(w)); if (k) out.set(at, k); }
  return out;
}
/** Once they are saved. */
export function noteLines(userId: number, lines: Iterable<readonly [words: string, cardId: number]>): void {
  assertActive(userId);
  const put = getDb().prepare("INSERT INTO list_lines (user_id, words, card_id) VALUES (?, ?, ?) ON CONFLICT (user_id, words) DO UPDATE SET card_id = excluded.card_id");
  tx(() => { for (const [words, id] of lines) if (flat(words)) put.run(userId, flat(words), id); });
}

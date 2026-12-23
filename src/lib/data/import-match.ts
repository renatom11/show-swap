// Which row of a collection each card in an imported file stands for. Shared by the import and its preview.
//
// A file can hold several entries under one key: an NM and an LP copy with the platform's one id for that card. The importer
// numbers them in file order (key, key#2), so their numbers trade places when the app sorts its export another way. Here each
// entry finds its own row again by what it says, and only then by its number.
import { getDb } from "@/lib/db";
import type { SearchableCard } from "@/lib/db/text";
import { normalizeKeyPart } from "@/lib/importers/normalize";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardSource, Intent } from "@/lib/types";
import { HANDED } from "./handed";

export interface OwnedRow extends SearchableCard { id: number; dedupe_key: string; intent: Intent; handed: number }

/** The person's rows from this source by key, oldest first. One that was handed over is only here when nothing else has its key. */
export function rowsByKey(userId: number, source: CardSource): Map<string, OwnedRow> {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.dedupe_key, c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.category, c.year, c.condition, c.cert_number, c.intent,
              ${HANDED("c")} AS handed
       FROM cards c WHERE c.owner_id = ? AND c.source = ? ORDER BY c.id`,
    )
    .all(userId, source) as OwnedRow[];
  const out = new Map<string, OwnedRow>();
  for (const r of rows) {
    const have = out.get(r.dedupe_key);
    if (!have || (have.handed && !r.handed)) out.set(r.dedupe_key, r);
  }
  return out;
}

type Entry = Pick<ImportedCard, "name" | "set_name" | "card_number" | "condition" | "intent" | "dedupe_key">;
/** The keys the importers make for cards that several entries can share (dedupeKey in src/lib/importers/engine.ts). */
const NUMBERED = /^((?:id|card):[0-9a-f]+)(?:#\d+)?$/;
const which = (c: Entry) => [c.name, c.set_name, c.card_number].map((v) => normalizeKeyPart(v ?? "")).join("|");
/** What to agree on, strictest first. */
const AGREE: ((c: Entry) => string)[] = [
  (c) => `${which(c)}|${c.condition}|${c.intent}`,
  (c) => `${which(c)}|${c.condition}`,
  (c) => `${which(c)}|${c.dedupe_key}`,
  which,
];

/** The same cards, each under the key of the row it belongs to. A card with no row yet gets a key nobody else has. */
export function matchImport<T extends Entry>(owned: ReadonlyMap<string, OwnedRow>, cards: readonly T[]): T[] {
  const groups = new Map<string, { cards: number[]; rows: OwnedRow[] }>();
  cards.forEach((c, i) => {
    const base = NUMBERED.exec(c.dedupe_key)?.[1];
    if (!base) return;
    const g = groups.get(base);
    if (g) g.cards.push(i);
    else groups.set(base, { cards: [i], rows: [] });
  });
  for (const [key, row] of owned) groups.get(NUMBERED.exec(key)?.[1] ?? "")?.rows.push(row);

  const out = [...cards];
  for (const [base, g] of groups) {
    // One entry and at most the row of that name: nothing to tell apart, and a card that was renamed in the app stays itself.
    if (g.cards.length === 1 && (g.rows.length === 0 || (g.rows.length === 1 && g.rows[0].dedupe_key === cards[g.cards[0]].dedupe_key))) continue;
    let left = g.cards;
    let free = g.rows;
    for (const agree of AGREE) {
      if (!left.length || !free.length) break;
      const by = new Map<string, OwnedRow[]>();
      for (const r of [...free].reverse()) { const k = agree(r); const at = by.get(k); if (at) at.push(r); else by.set(k, [r]); }
      const used = new Set<OwnedRow>();
      left = left.filter((i) => {
        const row = by.get(agree(cards[i]))?.pop();
        if (!row) return true;
        used.add(row);
        out[i] = { ...cards[i], dedupe_key: row.dedupe_key };
        return false;
      });
      free = free.filter((r) => !used.has(r));
    }
    const taken = new Set(g.rows.map((r) => r.dedupe_key));
    let n = 1;
    for (const i of left) {
      let key = cards[i].dedupe_key;
      while (taken.has(key)) key = n++ === 1 ? base : `${base}#${n - 1}`;
      taken.add(key);
      out[i] = { ...cards[i], dedupe_key: key };
    }
  }
  return out;
}

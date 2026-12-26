// "I bought it" (./quick.ts) makes a card of its own, also when there are four of the same already. An app that both were put into since says
// 5, and the import would write 5 on the four and leave the fifth beside them. So a file that says more than there is of a card is held
// against the ones they bought at a show, and they are asked once: is that one of the 5?
//
// "Yes": the file's number is right for all of them together. A bought one that nothing hangs on becomes one of the copies (fold in ./twice.ts,
// with Undo). One with a hold, a trade or a sale on it stays as it is, and the line counts so many fewer than the file. "No" is as it was.
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import { isBought } from "@/lib/tables/line";
import type { Card } from "@/lib/types";
import { soldCopies } from "./copies";
import { HANDED } from "./handed";
import { goneCards, type OwnedRow } from "./import-match";
import { lentLocked } from "./lent-settle";
import { fits, look } from "@/lib/same-card";
import { assertActive } from "./standing";
import { fold, hangsOn } from "./twice";
import { tx } from "./util";

export interface BoughtToo {
  /** The line that the file knows, how many it had, and what the file says. */
  id: number; was: number; file: number;
  /** Bought ones that are here, and those that were sold again. */
  here: number; sold: number;
  /** Where. "" for several shows. */
  show: string;
  /** Become copies of the line with a yes. */
  joins: number[];
  /** The line's own number then, as if the file had said it. */
  own: number;
}
export interface FoundBought { asks: Map<string, BoughtToo>; /** Sold, and the file has caught up with it: nobody is asked about these again. */ over: number[]; /** Of `asks`: sold, for a no. */ sold: number[] }

type Loose = Card & { show: string; sold: boolean };
/** What they bought with one tap at a show and is still a card of its own. */
function looseOf(userId: number): Loose[] {
  const db = getDb(), at = new Map<number, string>();
  for (const q of db.prepare("SELECT q.lines AS lines, s.name AS show FROM quick_tables q JOIN show_vendors sv ON sv.id = q.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? ORDER BY s.starts_on, s.id").all(userId) as { lines: string; show: string }[])
    for (const [key, id] of Object.entries(JSON.parse(q.lines) as Record<string, number>)) if (id > 0 && isBought({ key })) at.set(id, q.show);
  if (!at.size) return [];
  const gone = goneCards(userId);
  return (db.prepare(`SELECT c.*, ${HANDED("c")} AS away FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ? AND c.source = 'manual' AND c.cert_number = '' AND c.copy_filed = 0 ORDER BY c.id`).all(JSON.stringify([...at.keys()]), userId) as (Card & { away: number })[])
    .map((c) => ({ ...c, show: at.get(c.id)!, sold: c.away > 0 || gone.has(c.id) || c.quantity < 1 }));
}

/** `cards` as matchImport returned them, `taken`: rows that stand for another entry of the file already (sameCards). */
export function boughtToo(userId: number, owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[], taken: Iterable<number>): FoundBought {
  const out: FoundBought = { asks: new Map(), over: [], sold: [] }, not = new Set(taken), loose = looseOf(userId).filter((c) => !not.has(c.id));
  if (!loose.length) return out;
  const lent = lentLocked(userId), hangs = hangsOn(), copies = soldCopies(userId), names = new Set(loose.flatMap((c) => c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u)));
  const lines = cards.flatMap((c) => {
    const row = owned.get(c.dedupe_key);
    return row && !row.handed && !row.gone && !c.unsure && !lent.has(row.id) && c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => names.has(w)) ? [{ c, row, look: look(c), mine: [] as Loose[] }] : [];
  });
  for (const l of loose) {
    const said = look(l);
    // The one that it fits best, and of those the one that grew.
    const [best] = lines.flatMap((x) => { const open = x.row.id === l.id ? null : fits(x.look, said); return open === null ? [] : [{ x, open, grew: x.c.quantity > (x.row.quantity ?? 1) }]; }).sort((a, b) => Number(b.grew) - Number(a.grew) || a.open - b.open);
    best?.x.mine.push(l);
  }
  for (const { c, row, mine } of lines) {
    if (!mine.length || out.asks.has(c.dedupe_key)) continue;
    const was = row.quantity ?? 1, file = c.quantity, sold = mine.filter((l) => l.sold), here = mine.filter((l) => !l.sold), count = (of: Loose[]) => of.reduce((n, l) => n + Math.max(1, l.quantity), 0);
    // As many as there were before the sales at the table: an older file, that knows of nothing since.
    if (file <= was || file === was + (copies.get(row.id) ?? 0)) { if (file <= was) out.over.push(...sold.map((l) => l.id)); continue; }
    const joins = here.filter((l) => !hangs(l.id) && !lent.has(l.id)), stay = mine.filter((l) => !joins.includes(l)), shows = new Set(mine.map((l) => l.show));
    out.sold.push(...sold.map((l) => l.id));
    out.asks.set(c.dedupe_key, { id: row.id, was, file, here: count(here), sold: count(sold), show: shows.size === 1 ? mine[0].show : "", joins: joins.map((l) => l.id), own: Math.max(Math.min(was, 1), file - count(stay)) });
  }
  return out;
}
/** "4 here, 2 you bought at Motor City and 1 more that you bought and sold again". */
export function boughtWords({ was, here, sold, show }: BoughtToo): string {
  const at = show ? ` at ${show}` : "";
  return [[`${was} here`, here > 0 && sold > 0 && `${here} you bought${at}`].filter(Boolean).join(", "), sold ? (here ? `${sold} more that you bought and sold again` : `${sold} you bought${at} and sold again`) : `${here} you bought${at}`].join(" and ");
}
/** The file as it is meant after a yes. */
export const asMeant = <C extends ImportedCard>(cards: readonly C[], found: FoundBought, keyOf: (c: C, i: number) => string = (c) => c.dedupe_key): C[] =>
  cards.map((c, i) => { const own = found.asks.get(keyOf(c, i))?.own; return own === undefined || own === c.quantity ? c : { ...c, quantity: own }; });
/** After the file was saved: with a yes, the bought ones become copies of their line. */
export function settleBought(userId: number, found: FoundBought, yes: boolean): void {
  assertActive(userId);
  const db = getDb(), over = yes ? found.over : [...found.over, ...found.sold];
  tx(() => {
    if (over.length) db.prepare("UPDATE cards SET copy_filed = 1 WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?))").run(userId, JSON.stringify(over));
    if (yes) for (const b of found.asks.values()) {
      let more = (db.prepare("SELECT quantity AS n FROM cards WHERE id = ?").get(b.id) as { n: number }).n - b.was;
      for (const id of b.joins) { fold(userId, b.id, id, more); more = 0; }
    }
  });
}

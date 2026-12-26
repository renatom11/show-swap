// How many copies are left after a new file, when the table sells as well. A shop's register does not know what went at the table, and somebody
// else writes every sale of the table into their sheet: the file cannot tell which it is, so its owner is asked, once, and only when it matters.
//
// The copies sold here that no file has accounted for are "open" (soldCopies, cards.copy_filed = 0). A file that says as many as are left and open
// together is the old one: the open ones are taken off, and nobody is asked. After "yes" the file's number counts and they are settled. After "no"
// they are taken off, and stay open: the register will not know of them the next time either.
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardSource } from "@/lib/types";
import { removeManyFromCase } from "./case";
import { getMyCard, updateCard } from "./cards";
import { countedOut, filed, soldCopies } from "./copies";
import { ValidationError } from "./errors";
import { fileListsOf } from "./file-lists";
import { HANDED, MARKED_GONE, handedKeys } from "./handed";
import type { OwnedRow } from "./import-match";
import { assertNotLent, lentLocked } from "./lent-settle";
import { IN_LOT } from "./lot-guard";
import { assertActive } from "./standing";
import { holdsAcross } from "./same-day";
import { holdsToday } from "./trades";
import { nowIso, tx } from "./util";

/** Are the sales at the table taken off in this file already? "": they are not sure. */
export type SalesSaid = "yes" | "no" | "";
export const SALES_SAID = ["yes", "no", ""] as const;
export interface Count {
  id: number; was: number;
  /** By what they say. */
  now: Record<SalesSaid, number>;
  /** What the file says, and how many were sold here that it may not know of. */
  file: number; sold: number;
  /** Yes and no are not the same number. */
  asks: boolean;
  /** The file says which copies are left, so it knows what was sold. */
  named?: true;
  /** Of what is left, promised to somebody: never fewer than these. */
  promised: number;
}

/** A card whose sales nobody could settle, for its owner to count. */
export interface Uncounted { name: string; about: string; quantity: number; words: string }

/** On hold, put aside, in an agreed trade or in a standing lot, by card. A lot is its one copy, or all there are of the line. */
function promisedOf(userId: number, cardIds: readonly number[]): Map<number, number> {
  if (!cardIds.length) return new Map();
  const ids = JSON.stringify(cardIds);
  const rows = getDb().prepare(
    `SELECT sc.card_id AS id, MAX(CASE WHEN ${IN_LOT} THEN c.quantity ELSE 0 END, CASE WHEN c.quantity > 1 THEN sc.held ELSE sc.status = 'reserved' END + CASE WHEN c.quantity > 1 OR sc.status <> 'reserved' THEN (SELECT COALESCE(SUM(r.copies), 0) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') ELSE 0 END) AS n
       FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone)
     UNION ALL SELECT tc.card_id, 1 FROM json_each(?) j CROSS JOIN trade_cards tc ON tc.card_id = j.value JOIN trades t ON t.id = tc.trade_id WHERE t.status = 'accepted' AND tc.reservation_id IS NULL
     UNION ALL SELECT g.card_id, 1 FROM json_each(?) j CROSS JOIN loop_legs g ON g.card_id = j.value JOIN loops l ON l.id = g.loop_id WHERE l.status = 'agreed' AND g.reservation_id IS NULL`,
  ).all(ids, userId, holdsToday(), ids, ids) as { id: number; n: number }[];
  const out = new Map<number, number>();
  for (const r of rows) if (r.n) out.set(r.id, (out.get(r.id) ?? 0) + r.n);
  return out;
}

/**
 * What a file does to the number of copies of each card that is here, by key. `cards` as matchImport returned them. Left out: what went altogether,
 * what somebody else has, and a quantity that nobody can read. The import and its preview both ask here, so that they say the same.
 */
export function countsIn(userId: number, source: CardSource, owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[]): Map<string, Count> {
  const known = cards.filter((c) => { const r = owned.get(c.dedupe_key); return r && !r.handed && !c.unsure && !(r.gone && r.gone_qty); });
  if (!known.length) return new Map();
  const open = soldCopies(userId), handed = handedKeys(userId, source), lent = lentLocked(userId);
  const went = new Set((getDb().prepare(`SELECT c.id FROM cards c WHERE c.owner_id = ? AND c.quantity <= 1 AND NOT ${HANDED("c")} AND ${MARKED_GONE("c")}`).all(userId) as { id: number }[]).map((r) => r.id));
  const out = new Map<string, Count>();
  for (const c of known) {
    const row = owned.get(c.dedupe_key)!, was = row.quantity ?? 1, sold = open.get(row.id) ?? 0, file = c.quantity;
    if (handed.has(c.dedupe_key) || lent.has(row.id) || went.has(row.id) || out.has(c.dedupe_key)) continue;
    // Slabs that are one entry here, by their numbers (asOne in ./import-match.ts): the file names the ones that are left.
    const old = sold > 0 && file === was + sold, named = sold > 0 && "bare_key" in c && !c.bare_key && file <= was || undefined;
    out.set(c.dedupe_key, { id: row.id, was, file, sold, asks: false, promised: 0, ...(named && { named }), now: named ? { yes: file, no: file, "": file } : old ? { yes: was, no: was, "": was } : { yes: file, no: Math.max(0, file - sold), "": countedOut(was, sold, file) } });
  }
  const fewer = [...out.values()].filter((c) => SALES_SAID.some((s) => c.now[s] < c.was)), promised = promisedOf(userId, fewer.map((c) => c.id));
  for (const c of fewer) {
    c.promised = Math.min(c.was, promised.get(c.id) ?? 0);
    for (const s of SALES_SAID) c.now[s] = Math.max(c.now[s], c.promised);
  }
  for (const c of out.values()) c.asks = c.now.yes !== c.now.no;
  return out;
}

/** Of these cards of theirs none is left, or only what is promised to somebody: `left`. What none is left of comes out of the case, and stays in My cards. `knows`: the file says 0, so it knows of every sale. */
export function noneLeft(userId: number, counts: readonly { id: number; left: number }[], knows: boolean): void {
  assertActive(userId);
  if (!counts.length) return;
  tx(() => {
    const db = getDb(), now = nowIso();
    for (const [left, of] of Map.groupBy(counts, (c) => c.left)) db.prepare("UPDATE cards SET quantity = ?, updated_at = ? WHERE quantity > ? AND owner_id = ? AND id IN (SELECT value FROM json_each(?))").run(left, now, left, userId, JSON.stringify(of.map((c) => c.id)));
    if (knows) filed(counts.map((c) => c.id));
    const entries = db.prepare(
      `SELECT sc.id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone)`,
    ).all(JSON.stringify(counts.filter((c) => !c.left).map((c) => c.id)), userId, holdsToday()) as { id: number }[];
    if (entries.length) removeManyFromCase(userId, entries.map((e) => e.id));
    holdsAcross(counts.map((c) => c.id));
  });
}

/** What the import writes next to a card when they were not sure: "Needs a look" in My cards asks how many there are. */
export const soldWords = (file: number, sold: number, saved: number) => `Your file: ${file}. Sold at your table: ${sold}. Saved as ${saved}.`;
/** They counted that card at the table. As many as the file says: it knew of the sales. */
export function counted(userId: number, cardId: number, n: number): void {
  assertActive(userId);
  const words = fileListsOf(userId).look.get(cardId), file = words && /^Your file: (\d+)\. Sold at your table: /.exec(words)?.[1];
  if (n < 1 && !file) throw new ValidationError("Type how many you have, 1 or more");
  if (n < 1) {
    if (promisedOf(userId, [cardId]).size) throw new ValidationError("1 is promised to somebody. Answer that first");
    assertNotLent(userId, [cardId]);
    noneLeft(userId, [{ id: cardId, left: 0 }], false);
  } else updateCard(userId, cardId, { quantity: n });
  if (file && Number(file) === n) filed([cardId]);
}

/**
 * One copy fewer, and nothing was sold here: it went in the shop, or it was a slip. In no list of sales, so no file is asked about it.
 * `saw`: how many the page said, so that a second tap on an old page takes no second one.
 */
export function oneFewer(userId: number, cardId: number, saw: number): void {
  assertActive(userId);
  const { quantity } = getMyCard(userId, cardId);
  if (quantity !== saw) throw new ValidationError("That changed since. Look again");
  if (quantity < 2) throw new ValidationError("There is only one");
  assertNotLent(userId, [cardId]);
  if ((promisedOf(userId, [cardId]).get(cardId) ?? 0) >= quantity) throw new ValidationError("Every copy is promised to somebody. Answer that first");
  updateCard(userId, cardId, { quantity: quantity - 1 });
}
export function oneMore(userId: number, cardId: number, saw: number): void {
  assertActive(userId);
  const { quantity } = getMyCard(userId, cardId);
  if (quantity !== saw) throw new ValidationError("That changed since. Look again");
  assertNotLent(userId, [cardId]);
  updateCard(userId, cardId, { quantity: quantity + 1 });
}

/** What they said about their last file, for the next one. */
export const salesSaid = (userId: number): SalesSaid => (getDb().prepare("SELECT sales_said AS said FROM users WHERE id = ?").get(userId) as { said: SalesSaid } | undefined)?.said ?? "";
export function noteSalesSaid(userId: number, said: SalesSaid): void {
  assertActive(userId);
  if (said !== salesSaid(userId)) getDb().prepare("UPDATE users SET sales_said = ? WHERE id = ?").run(said, userId);
}

// The end of a missing notice, whoever or whatever ends it, and what a report about one needs. Kept apart from ./missing.ts, so that
// selling, deleting, importing and the desk can use it without a cycle.
import { getDb } from "@/lib/db";
import { nowIso } from "@/lib/format";
import { missingWords, slabKey } from "@/lib/scan/missing";
import { HANDED } from "./handed";
import { notify, rowKey } from "./notifications";
import type { Shown } from "./reports";
import { cleanIds } from "./util";

export type MissingStatus = "open" | "paused" | "found" | "ended" | "expired" | "removed";
export interface MissingRow {
  id: number; owner_id: number; card_id: number | null; grader: string; cert: string; title: string; show_id: number | null; place: string; last_on: string;
  police: string; tell: number; status: MissingStatus; until: string; created_at: string; ended_at: string;
}
export const slabName = (r: Pick<MissingRow, "title" | "cert">) => `${r.title} (cert ${r.cert})`;
export const missingById = (id: number) => getDb().prepare("SELECT * FROM missing_slabs WHERE id = ?").get(id) as MissingRow | undefined;

const OVER: Record<Exclude<MissingStatus, "open" | "paused">, string> = {
  found: "Its owner has it again, so the notice is over.",
  ended: "Its owner ended the notice.",
  expired: "The notice has run out.",
  removed: "The people who run ShowSwap took the notice down.",
};
/** Everybody who was told hears that it is over. The alert that said "missing" goes: only the good news stays in their list. */
export function endMissing(r: MissingRow, how: keyof typeof OVER): void {
  const db = getDb();
  if (!db.prepare("UPDATE missing_slabs SET status = ?, ended_at = ? WHERE id = ? AND status IN ('open','paused')").run(how, nowIso(), r.id).changes) return;
  const key = rowKey(r);
  const told = db.prepare("SELECT user_id AS id FROM missing_told WHERE missing_id = ?").all(r.id) as { id: number }[];
  for (const { id } of told) {
    db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(id, `missing:${key}`);
    if (db.prepare("SELECT 1 FROM accounts_off WHERE user_id = ? AND why = 'gone'").get(id)) continue;
    notify(id, { kind: "missing", dedupeKey: `missing-over:${key}`, href: "", text: `${slabName(r)} is not being looked for any more. ${OVER[how]} There is nothing you need to do.` });
  }
  // The desk can put one back. Otherwise what was private has no use now.
  if (how !== "removed") {
    db.prepare("DELETE FROM missing_photos WHERE missing_id = ?").run(r.id);
    db.prepare("UPDATE missing_slabs SET police = '' WHERE id = ?").run(r.id);
    db.prepare("DELETE FROM missing_told WHERE missing_id = ?").run(r.id);
  }
}

/** SQL, alias c: somebody else has this card now, or its owner said that it went. */
export const LET_GO = `(c.quantity < 1 OR ${HANDED("c")} OR EXISTS (SELECT 1 FROM show_cards x WHERE x.card_id = c.id AND x.status IN ('sold','traded'))
  OR EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.card_id = c.id AND t.status = 'completed')
  OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.card_id = c.id AND l.status = 'done'))`;

/** Something happened to these cards. A notice about one that was sold, given away, or is another slab by now, ends. */
export function settleMissing(cardIds: readonly number[]): void {
  const ids = cleanIds(cardIds);
  if (!ids.length) return;
  const rows = getDb()
    .prepare(
      `SELECT m.*, c.cert_number AS now_cert, c.grader AS now_grader, ${LET_GO} AS gone FROM missing_slabs m JOIN cards c ON c.id = m.card_id
       WHERE m.status IN ('open','paused') AND m.card_id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(ids)) as (MissingRow & { now_cert: string; now_grader: string; gone: number })[];
  for (const r of rows) if (r.gone || slabKey({ cert: r.now_cert, grader: r.now_grader }) !== `${r.grader} ${r.cert}`) endMissing(r, "ended");
}
/** These cards are about to be deleted. */
export function missingLeaves(cardIds: readonly number[]): void {
  const rows = getDb().prepare("SELECT * FROM missing_slabs WHERE status IN ('open','paused') AND card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(cardIds)) as MissingRow[];
  for (const r of rows) endMissing(r, "ended");
}

/** Of these case entries, the slabs marked sold or traded: kept in mind before the row goes or is put back (see slabs_let_go). */
export function rememberLetGo(showCardIds: readonly number[]): void {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.owner_id, c.grader, c.cert_number AS cert FROM show_cards sc JOIN cards c ON c.id = sc.card_id
       WHERE sc.status IN ('sold','traded') AND c.quantity <= 1 AND c.cert_number <> '' AND sc.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(showCardIds)) as { owner_id: number; grader: string; cert: string }[];
  const put = db.prepare("INSERT INTO slabs_let_go (owner_id, grader, cert, at) VALUES (?, ?, ?, ?) ON CONFLICT (owner_id, cert, grader) DO UPDATE SET at = excluded.at");
  for (const r of rows) {
    const [grader, cert] = slabKey(r).split(" ");
    if (cert) put.run(r.owner_id, grader, cert, nowIso());
  }
}

/** Cards of other people with this grader and number, that they still have. */
export function othersWith(ownerId: number, grader: string, cert: string): number {
  const rows = getDb()
    .prepare(
      `SELECT c.owner_id, c.grader, c.cert_number AS cert FROM cards c WHERE c.cert_number <> '' AND c.owner_id <> ? AND NOT ${LET_GO}
         AND instr(replace(replace(upper(c.cert_number), ' ', ''), '-', ''), ?) > 0 AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = c.owner_id AND o.why = 'gone')`,
    )
    .all(ownerId, cert) as { owner_id: number; grader: string; cert: string }[];
  return new Set(rows.filter((r) => slabKey(r) === `${grader} ${cert}`).map((r) => r.owner_id)).size;
}

// ---------------------------------------------------------------- the desk

/** What the desk reads. That another account has the same number is said here and nowhere else, without a name. */
export function missingShown(r: MissingRow): Shown {
  const others = othersWith(r.owner_id, r.grader, r.cert);
  const twice = others ? `\n\n${others === 1 ? "Another account has" : `${others} other accounts have`} a card with this grader and number too. That can be a typing mistake, a sale, or something else.` : "";
  return { title: slabName(r), where: "A missing notice", text: missingWords(r) + twice };
}
/** For ./reports: a notice this person has had in front of them. */
export function missingTarget(userId: number, id: number): { about: number; shown: Shown } | null {
  const r = missingById(id);
  if (!r || (r.status !== "open" && r.status !== "paused") || !knowsOf(userId, r)) return null;
  return { about: r.owner_id, shown: missingShown(r) };
}
/** They were told of it, or have a card with that number. */
export function knowsOf(userId: number, r: MissingRow): boolean {
  return r.owner_id === userId || getDb().prepare("SELECT 1 FROM missing_told WHERE missing_id = ? AND user_id = ?").get(r.id, userId) !== undefined || holds(userId, r);
}
/** There is a card with this grader and number among theirs. */
export function holds(userId: number, r: Pick<MissingRow, "grader" | "cert">): boolean {
  const mine = getDb()
    .prepare(`SELECT c.grader, c.cert_number AS cert FROM cards c WHERE c.owner_id = ? AND c.cert_number <> '' AND NOT ${HANDED("c")} AND instr(replace(replace(upper(c.cert_number), ' ', ''), '-', ''), ?) > 0`)
    .all(userId, r.cert) as { grader: string; cert: string }[];
  return mine.some((c) => slabKey(c) === `${r.grader} ${r.cert}`);
}
export const missingHidden = (id: number) => ["paused", "removed"].includes(missingById(id)?.status ?? "");

/** The desk looked and left it, or takes a decision back. `paused`: it was disputed when it came down, so it goes back to waiting. Returns whether it is shown again. */
export function resumeMissing(id: number, paused = false): boolean {
  const db = getDb();
  const r = missingById(id);
  if (!r || (r.status !== "paused" && r.status !== "removed") || r.until <= nowIso()) return false;
  if (r.status === "removed") {
    // Somebody else may have put one up meanwhile, or the card has left.
    if (r.card_id === null || db.prepare("SELECT 1 FROM missing_slabs WHERE grader = ? AND cert = ? AND status IN ('open','paused')").get(r.grader, r.cert)) return false;
    // Whoever was told that it is over hears of it again (sweepMissing).
    db.prepare("DELETE FROM missing_told WHERE missing_id = ?").run(id);
    db.prepare("DELETE FROM notifications WHERE dedupe_key = ?").run(`missing-over:${rowKey(r)}`);
  }
  db.prepare("UPDATE missing_slabs SET status = ?, ended_at = '' WHERE id = ?").run(paused ? "paused" : "open", id);
  settleMissing(r.card_id === null ? [] : [r.card_id]);
  // The desk tells its owner that it is back (./reports).
  return missingById(id)?.status === "open";
}

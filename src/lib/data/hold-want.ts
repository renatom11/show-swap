// The want behind a hold for several copies: "I need 4". The hold starts with that number, and once the vendor has marked them sold or traded to
// this person the want counts down by what they took. Taken back, it counts up again. Only for wants for two or more: any other hold leaves the
// list alone, as before. The vendor never learns of the want, only of the number that was asked for.
// Not from ./bought, which needs ./reservations, which needs this.
import { getDb, keptHere } from "@/lib/db";
import type { CaseEntry, Want } from "@/lib/types";
import { withdrawSightingAsks } from "./sightings";
import { nowIso } from "./util";
import { caseMatcher } from "./want-match";

type Held = { person: number; want: number; took: number };
const heldFor = (reservationId: number) => getDb().prepare("SELECT requester_id AS person, want_id AS want, want_took AS took FROM reservations WHERE id = ?").get(reservationId) as Held | undefined;

/** The want for several that this card is one of: which one, and how many they still need. */
export function severalWanted(userId: number, entry: Pick<CaseEntry, "id" | "owner_id" | "grader" | "grade" | "show_id">): { id: number; copies: number } | null {
  // As wantsMet, but most people have no such want, and then the card is not looked at.
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND copies > 1 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, entry.show_id);
  if (!wants.length) return null;
  const find = caseMatcher([{ card_id: entry.id, owner_id: entry.owner_id, grader: entry.grader, grade: entry.grade }]), w = wants.find((x) => find(x).length > 0);
  return w ? { id: w.id, copies: w.copies } : null;
}
/** Of what they are said to have taken now, what "I bought it" took off this want before, and no earlier "Sold" was about: the rest of a hold goes on after that. */
function countedByBuying(reservationId: number, r: Held): number {
  const db = getDb(), line = (db.prepare("SELECT COALESCE(NULLIF(c.copy_of, 0), c.id) AS id FROM reservations r JOIN show_cards e ON e.id = r.show_card_id JOIN cards c ON c.id = e.card_id WHERE r.id = ?").get(reservationId) as { id: number }).id;
  const { n } = db.prepare(`SELECT COALESCE(SUM(COALESCE(json_extract(NULLIF(b.facts, ''), '$.off'), 1)), 0) AS n FROM bought b JOIN show_cards e ON e.id = b.show_card_id JOIN cards c ON c.id = e.card_id
    WHERE b.user_id = ? AND b.want_id = ? AND b.took <> '' AND (c.id = ? OR c.copy_of = ?)`).get(r.person, r.want, line, line) as { n: number };
  const { had } = db.prepare(`SELECT COALESCE(SUM(o.copies - o.want_took), 0) AS had FROM reservations o JOIN show_cards e ON e.id = o.show_card_id JOIN cards c ON c.id = e.card_id
    WHERE o.requester_id = ? AND o.want_id = ? AND o.id <> ? AND o.status = 'completed' AND o.outcome IN ('sold','traded') AND (c.id = ? OR c.copy_of = ?)`).get(r.person, r.want, reservationId, line, line) as { had: number };
  return Math.max(0, n - had);
}
/** They took `n`. */
export function takeOffWant(reservationId: number, n: number): void {
  const db = getDb(), r = heldFor(reservationId);
  const w = r?.want && !r.took ? (db.prepare("SELECT * FROM wants WHERE id = ? AND user_id = ? AND paused < 2").get(r.want, r.person) as Want | undefined) : undefined;
  if (!r || !w) return;
  const took = Math.min(n - countedByBuying(reservationId, r), w.copies);
  if (took < 1) return;
  if (took < w.copies) db.prepare("UPDATE wants SET copies = copies - ?, updated_at = ? WHERE id = ?").run(took, nowIso(), w.id);
  else {
    withdrawSightingAsks(r.person, { wantId: w.id });
    db.prepare("UPDATE wants SET paused = 2, updated_at = ? WHERE id = ?").run(nowIso(), w.id);
  }
  db.prepare("UPDATE reservations SET want_took = ? WHERE id = ?").run(took, reservationId);
}
/** They did not, or `n` fewer. */
export function backOnWant(reservationId: number, n = Infinity): void {
  const db = getDb(), r = heldFor(reservationId), back = Math.min(n, r?.took ?? 0);
  if (!r || !back) return;
  // One that was done starts again with what came back.
  db.prepare("UPDATE wants SET copies = CASE paused WHEN 2 THEN ? ELSE copies + ? END, paused = CASE paused WHEN 2 THEN 0 ELSE paused END, updated_at = ? WHERE id = ? AND user_id = ?").run(back, back, nowIso(), r.want, r.person);
  db.prepare("UPDATE reservations SET want_took = want_took - ? WHERE id = ?").run(back, reservationId);
}
/** Of this want, what a vendor's "Sold" for this card has counted already and "I bought it" has not: the same copies are not taken off twice. */
export function countedBySale(userId: number, wantId: number, showCardId: number): number {
  const { n } = getDb().prepare(
    `SELECT COALESCE(SUM(r.want_took), 0) AS n FROM reservations r JOIN show_cards e ON e.id = r.show_card_id JOIN cards c ON c.id = e.card_id JOIN show_cards l ON l.id = ?
     WHERE r.requester_id = ? AND r.want_id = ? AND r.want_took > 0 AND (e.id = l.id OR c.copy_of = l.card_id)`).get(showCardId, userId, wantId) as { n: number };
  const { had } = getDb().prepare("SELECT COALESCE(SUM(json_extract(facts, '$.sale')), 0) AS had FROM bought WHERE user_id = ? AND show_card_id = ? AND facts <> ''").get(userId, showCardId) as { had: number };
  return Math.max(0, n - had);
}

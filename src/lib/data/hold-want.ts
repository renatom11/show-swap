// The want behind a hold for several copies: "I need 4". The hold starts with that number, and once the vendor has marked them sold or traded to
// this person the want counts down by what they took. Taken back, it counts up again. Only for wants for two or more: any other hold leaves the
// list alone, as before. The vendor never learns of the want, only of the number that was asked for.
// Not from ./bought, which needs ./reservations, which needs this.
import { getDb, keptHere } from "@/lib/db";
import type { CaseEntry, Want } from "@/lib/types";
import { withdrawSightingAsks } from "./sightings";
import { nowIso } from "./util";
import { alsoWanted, lessOf, moreOf, readAlso } from "./want-also";
import { caseMatcher } from "./want-match";

type Held = { person: number; want: number; took: number; also: string; card: number };
const heldFor = (reservationId: number) => getDb().prepare("SELECT requester_id AS person, want_id AS want, want_took AS took, want_also AS also, show_card_id AS card FROM reservations WHERE id = ?").get(reservationId) as Held | undefined;

/** The want for several that this card is one of: which one, and how many they still need. */
export function severalWanted(userId: number, entry: Pick<CaseEntry, "id" | "owner_id" | "grader" | "grade" | "show_id">): { id: number; copies: number } | null {
  // As wantsMet, but most people have no such want, and then the card is not looked at.
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND copies > 1 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, entry.show_id);
  if (!wants.length) return null;
  const find = caseMatcher([{ card_id: entry.id, owner_id: entry.owner_id, grader: entry.grader, grade: entry.grade }]), w = wants.find((x) => find(x).length > 0);
  return w ? { id: w.id, copies: w.copies } : null;
}
/** How many went off this want with a purchase, or with a hold that was sold to them. */
const offIn = (main: number, off: number, also: string, wantId: number): number => (main === wantId ? off : 0) + readAlso(also).filter((x) => x[0] === wantId).reduce((n, x) => n + x[1], 0);
interface Bought { want: number; off: number; sale: number; also: string }
const BOUGHT = "SELECT COALESCE(b.want_id, 0) AS want, CASE b.took WHEN '' THEN 0 ELSE COALESCE(json_extract(NULLIF(b.facts, ''), '$.off'), 1) END AS off, COALESCE(json_extract(NULLIF(b.facts, ''), '$.sale'), 0) AS sale, COALESCE(json_extract(NULLIF(b.facts, ''), '$.also'), '') AS also FROM bought b";
/** Of what they are said to have taken now, what "I bought it" took off this want before, and no earlier "Sold" was about: the rest of a hold goes on after that. */
function countedByBuying(reservationId: number, person: number, want: number): number {
  const db = getDb(), line = (db.prepare("SELECT COALESCE(NULLIF(c.copy_of, 0), c.id) AS id FROM reservations r JOIN show_cards e ON e.id = r.show_card_id JOIN cards c ON c.id = e.card_id WHERE r.id = ?").get(reservationId) as { id: number }).id;
  const n = (db.prepare(`${BOUGHT} JOIN show_cards e ON e.id = b.show_card_id JOIN cards c ON c.id = e.card_id WHERE b.user_id = ? AND (c.id = ? OR c.copy_of = ?)`).all(person, line, line) as Bought[]).reduce((n, b) => n + offIn(b.want, b.off, b.also, want), 0);
  if (!n) return 0;
  const had = (db.prepare(`SELECT o.want_id AS want, o.want_took AS off, o.want_also AS also, o.copies FROM reservations o JOIN show_cards e ON e.id = o.show_card_id JOIN cards c ON c.id = e.card_id
    WHERE o.requester_id = ? AND o.want_id > 0 AND o.id <> ? AND o.status = 'completed' AND o.outcome IN ('sold','traded') AND (c.id = ? OR c.copy_of = ?)`).all(person, reservationId, line, line) as { want: number; off: number; also: string; copies: number }[])
    .reduce((n, o) => n + (o.want === want || readAlso(o.also).some((x) => x[0] === want) ? o.copies - offIn(o.want, o.off, o.also, want) : 0), 0);
  return Math.max(0, n - had);
}
/** They took `n`. */
export function takeOffWant(reservationId: number, n: number): void {
  const db = getDb(), r = heldFor(reservationId);
  const w = r?.want && !r.took && !r.also ? (db.prepare("SELECT * FROM wants WHERE id = ? AND user_id = ? AND paused < 2").get(r.want, r.person) as Want | undefined) : undefined;
  if (!r || !w) return;
  // Every other want that the card answers goes down with it.
  const also = alsoWanted(r.person, w, r.card).map((x) => lessOf(x, n - countedByBuying(reservationId, r.person, x.id))).filter((x) => x !== null);
  if (also.length) db.prepare("UPDATE reservations SET want_also = ? WHERE id = ?").run(JSON.stringify(also), reservationId);
  const took = Math.min(n - countedByBuying(reservationId, r.person, w.id), w.copies);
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
  if (r?.also) { const left = moreOf(r.person, readAlso(r.also), n); db.prepare("UPDATE reservations SET want_also = ? WHERE id = ?").run(left.length ? JSON.stringify(left) : "", reservationId); }
  if (!r || !back) return;
  // One that was done starts again with what came back.
  db.prepare("UPDATE wants SET copies = CASE paused WHEN 2 THEN ? ELSE copies + ? END, paused = CASE paused WHEN 2 THEN 0 ELSE paused END, updated_at = ? WHERE id = ? AND user_id = ?").run(back, back, nowIso(), r.want, r.person);
  db.prepare("UPDATE reservations SET want_took = want_took - ? WHERE id = ?").run(back, reservationId);
}
/** Of this want, what a vendor's "Sold" for this card has counted already and "I bought it" has not: the same copies are not taken off twice. */
export function countedBySale(userId: number, wantId: number, showCardId: number): number {
  const db = getDb(), n = (db.prepare(
    `SELECT r.want_id AS want, r.want_took AS off, r.want_also AS also FROM reservations r JOIN show_cards e ON e.id = r.show_card_id JOIN cards c ON c.id = e.card_id JOIN show_cards l ON l.id = ?
     WHERE r.requester_id = ? AND (r.want_took > 0 OR r.want_also <> '') AND (e.id = l.id OR c.copy_of = l.card_id)`).all(showCardId, userId) as { want: number; off: number; also: string }[]).reduce((n, r) => n + offIn(r.want, r.off, r.also, wantId), 0);
  if (!n) return 0;
  const had = (db.prepare(`${BOUGHT} WHERE b.user_id = ? AND b.show_card_id = ?`).all(userId, showCardId) as Bought[]).reduce((n, b) => n + (b.want === wantId ? b.sale : 0) + readAlso(b.also).filter((x) => x[0] === wantId).reduce((m, x) => m + x[3], 0), 0);
  return Math.max(0, n - had);
}
/** How many of a want they have by now: bought, or sold to them. A purchase they look for another one after is not counted. `elsewhere`: without those that are in My cards by now, where they were counted already. */
export function gotFor(userId: number, wantId: number, elsewhere = false): number {
  const db = getDb();
  return (db.prepare(`${BOUGHT} WHERE b.user_id = ? AND (b.want_id = ? OR json_extract(NULLIF(b.facts, ''), '$.also') IS NOT NULL)${elsewhere ? " AND b.card_id IS NULL" : ""}`).all(userId, wantId) as Bought[]).reduce((n, b) => n + offIn(b.want, b.off, b.also, wantId), 0)
    + (db.prepare("SELECT want_id AS want, want_took AS off, want_also AS also FROM reservations WHERE requester_id = ? AND (want_took > 0 OR want_also <> '')" + (elsewhere ? " AND NOT EXISTS (SELECT 1 FROM handovers h WHERE h.deal = 'r:' || reservations.id AND h.status = 'done' AND h.new_card_id IS NOT NULL)" : "")).all(userId) as { want: number; off: number; also: string }[]).reduce((n, r) => n + offIn(r.want, r.off, r.also, wantId), 0);
}

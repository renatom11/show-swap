// Several copies of one card: a line in My cards that says "5 copies", and one of them is sold.
//
// The copy that goes gets a row of its own, a card and its entry in the case, marked sold or traded. The line it came from stays exactly as
// it was, on show and with everybody's requests on it, and counts one fewer. That is the whole design. A sold copy is an ordinary sold card
// from then on: the case, the day's recap, a trade, a lot, and handing it to its buyer with its passport need no rule for "one of several".
//  - cards.copy_of names the line it came from. Its quantity is 0, so it is in no list of what somebody has (HANDED in ./handed.ts), and
//    the public lists of a show leave it out (./sheets.ts): visitors see the line that is still there.
//  - Putting it back on sale takes the row away again and the line counts one more, with what was written about the sale moved back to it.
//    Was the last copy sold since, the one that comes back is a line of its own.
//  - A hold is for as many copies as it says (reservations.copies, ./playset.ts), one that somebody asked for as well as what the vendor put aside by hand (show_cards.held, only counted where there are
//    several). The line is only "on hold" for others when every copy left is held.
//  - The last copy, and every card there is only one of, is not touched by any of this: that is applyShowCardStatus in ./util.ts, as before.
//  - A copy in somebody else's case (./lent.ts) is one card there, and is not split either.
//  - An import does not know what was sold here. Its file may go on counting the copy, and only its owner can say: ./import-counts.ts.
import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import type { ShowCardStatus } from "@/lib/types";
import { ValidationError } from "./errors";
import { linksBack, nextEntry, wasIn } from "./case-out";
import { MARKED_GONE, WENT, isHandedOver, isSoldCopy, type LeftOut, STILL_HERE } from "./handed";
import { tellHold } from "./hold-news";
import { backOnWant } from "./hold-want";
import { partOf, shownOf } from "./part";
import { anyRinger, ringHold } from "./ring";
import { leftHere } from "./same-day";
import { closeOpenReservations, indexCard, nowIso } from "./util";

/** What the last hold on a copy that is not there any more becomes. */
type Ended = "completed" | "declined";

/** Tables where a sale is written down by its entry. A trade, a loop and a handover name the card as well. */
const ABOUT = ["trade_cards", "loop_legs", "handovers", "handshake_cards", "lot_cards", "threads"];
const WITH_CARD = ["trade_cards", "loop_legs", "handovers", "handshake_cards"];

/** How many copies of a line are held: by hand, and for people who asked. */
const heldOf = (entryId: number) => getDb().prepare("SELECT held AS aside, (SELECT COALESCE(SUM(r.copies), 0) FROM reservations r WHERE r.show_card_id = show_cards.id AND r.status = 'confirmed') AS asked FROM show_cards WHERE id = ?").get(entryId) as { aside: number; asked: number };

/** How many copies the vendor put aside. Not part of a case entry read by itself, which visitors' pages get too. */
export const asideOf = (entryId: number): number => heldOf(entryId)?.aside ?? 0;

/** Several copies: this many are put aside by hand. Run it inside a transaction. */
export function putAside(entryId: number, card: { id: number; quantity: number }, n: number, /** What is promised at another show that day is not here to put aside. */ left = leftHere(entryId)): void {
  const { asked } = heldOf(entryId), free = Math.min(card.quantity, left) - asked;
  if (n > Math.max(0, free)) throw new ValidationError(card.quantity > 1 ? "Every copy is on hold already" : "It is on hold already");
  getDb().prepare("UPDATE show_cards SET held = ?, status = ?, updated_at = ? WHERE id = ?").run(n, asked + n >= card.quantity ? "reserved" : "available", nowIso(), entryId);
}
/** Lines that copies were sold from, and how many of each the vendor still has. For lines that are not in the case the copy went from. */
export function stillOwned(userId: number, lineIds: readonly number[]): Map<number, number> {
  if (!lineIds.length) return new Map();
  const rows = getDb().prepare(
    `SELECT c.id AS id, c.quantity AS n FROM cards c WHERE c.id IN (SELECT value FROM json_each(?)) AND c.owner_id = ? AND ${STILL_HERE("c")}`,
  ).all(JSON.stringify(lineIds), userId) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}
/** One more, as long as there is one. */
export function putOneAside(entryId: number, card: { id: number; quantity: number }): void {
  const { aside, asked } = heldOf(entryId), left = leftHere(entryId);
  if (aside + asked < Math.min(card.quantity, left)) putAside(entryId, card, aside + 1, left);
}

/** What the price sites said of one card, for another row that is the same card in the same condition. */
export function sameAnswers(from: number, to: number): void {
  const db = getDb();
  db.prepare("INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at, shown_from, was) SELECT ?, source, cents, basis, url, fetched_at, shown_from, was FROM card_prices WHERE card_id = ?").run(to, from);
  db.prepare("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) SELECT ?, source, outcome, lookup_key, checked_at FROM card_price_checks WHERE card_id = ?").run(to, from);
}

/** A row of its own for the copy that goes, and its line counts one fewer. Run it inside a transaction. */
export function takeCopy(cardId: number): number {
  const db = getDb();
  const copy = Number(db.prepare(
    // No cert number: nobody said which of the slabs it was.
    `INSERT INTO cards (id, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, quantity, market_cents, market_from, image_url, notes, intent, copy_of, created_at, updated_at)
     SELECT ?, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, 0, CASE WHEN copy_of IS NOT NULL OR source NOT IN ('manual','generic') THEN market_cents END, market_from, image_url, notes, intent, id, created_at, ? FROM cards WHERE id = ?`).run(nextNumber("cards"), nowIso(), cardId).lastInsertRowid);
  indexCard(copy);
  // The day's recap says what it was worth.
  sameAnswers(cardId, copy);
  db.prepare("UPDATE cards SET quantity = quantity - 1 WHERE id = ?").run(cardId);
  return copy;
}

/**
 * One of several goes. `hold`: the buyer's, which goes with it. `aside`: it is one that was put aside by hand. When nobody says so and every
 * copy is held, it is one of those too, before somebody who asked loses theirs. Returns the entry of the copy that went. Run it inside a transaction.
 */
export function sellCopy(entryId: number, card: { id: number; quantity: number }, status: "sold" | "traded", { hold, ended, aside, at }: { hold?: number; ended: Ended; aside?: boolean; at: string }): number {
  const db = getDb(), now = nowIso(), held = heldOf(entryId), part = partOf(entryId);
  if (aside && !held.aside) throw new ValidationError("No copy is put aside any more. Look at the card again");
  const wasAside = held.aside > 0 && !hold && (aside || held.aside + held.asked >= shownOf(card.quantity, part));
  const copy = takeCopy(card.id);
  // The last one that is here, and the rest is at another show (./same-day.ts): the line itself is the copy that went, with everybody who asked for it.
  if (part === 1) {
    db.prepare("UPDATE show_cards SET card_id = ?, status = ?, held = ?, away = 0, gone_at = ?, updated_at = ? WHERE id = ?").run(copy, status, Number(wasAside), at, now, entryId);
    closeOpenReservations([entryId], { exceptReservationId: hold, confirmedTo: ended, gone: status });
    for (const t of WITH_CARD) if (hold && (t === "trade_cards" || t === "loop_legs")) db.prepare(`UPDATE ${t} SET card_id = ? WHERE reservation_id = ?`).run(copy, hold);
    holdsFor(card.id, card.quantity, card.quantity - 1, ended, status, entryId);
    return entryId;
  }
  const gone = Number(db.prepare(
    `INSERT INTO show_cards (id, show_vendor_id, card_id, location, status, updated_at, added_at, moved_at, at_table, held, gone_at, part) SELECT ?, show_vendor_id, ?, location, ?, ?, added_at, moved_at, at_table, ?, ?, MIN(part, 1) FROM show_cards WHERE id = ?`,
  ).run(nextEntry(), copy, status, now, Number(wasAside), at, entryId).lastInsertRowid);
  if (hold) {
    db.prepare("UPDATE reservations SET show_card_id = ? WHERE id = ?").run(gone, hold);
    for (const t of ["trade_cards", "loop_legs"]) db.prepare(`UPDATE ${t} SET show_card_id = ?, card_id = ? WHERE reservation_id = ?`).run(gone, copy, hold);
  }
  // Whoever has the case open on another phone sees that something happened to the line.
  db.prepare("UPDATE show_cards SET updated_at = ?, held = held - ?, part = MAX(0, part - 1) WHERE id = ?").run(now, Number(wasAside), entryId);
  holdsFor(card.id, card.quantity, card.quantity - 1, ended, status, entryId);
  return gone;
}

/** A line of a trade or a lot is about the copy that went in it, not about those that are left. `entryId`: what applyShowCardStatus returned. */
export function wentAs(table: "trade_cards" | "lot_cards", row: number, entryId: number): void {
  const db = getDb();
  if (!db.prepare(`UPDATE ${table} SET show_card_id = ? WHERE id = ? AND show_card_id <> ?`).run(entryId, row, entryId).changes) return;
  if (table === "trade_cards") db.prepare("UPDATE trade_cards SET card_id = (SELECT card_id FROM show_cards WHERE id = ?) WHERE id = ?").run(entryId, row);
}

/** The vendor marked one of several and showed its code before the trade was marked done, and they have it: that one is the trade's. */
export function tookOne(cardId: number, toId: number, since: string, line: { id: number; show_card_id: number | null; reservation_id: number | null }): boolean {
  const db = getDb();
  const h = db.prepare("SELECT h.show_card_id AS id FROM cards c JOIN handovers h ON h.card_id = c.id WHERE c.copy_of = ? AND h.to_id = ? AND h.status = 'done' AND h.deal = '' AND h.done_at >= ? AND h.show_card_id IS NOT NULL ORDER BY h.id LIMIT 1").get(cardId, toId, since) as { id: number } | undefined;
  if (!h) return false;
  if (line.reservation_id !== null) {
    db.prepare("UPDATE reservations SET status = 'completed', outcome = 'traded', kept = copies, copies = 1, show_card_id = ?, updated_at = ? WHERE id = ?").run(h.id, nowIso(), line.reservation_id);
    const { quantity } = db.prepare("SELECT quantity FROM cards WHERE id = ?").get(cardId) as { quantity: number };
    holdsFor(cardId, quantity, quantity);
  }
  wentAs("trade_cards", line.id, h.id);
  return true;
}

/**
 * A sold copy was not sold after all: its line counts one more, and its own row goes. Returns the entry it is in now.
 * Null: the line it came from is gone from the table itself, so this one is a line of its own from now on, and the caller goes on as with a single card.
 */
export function copyBack(entryId: number | null, copyId: number, from: number): number | null {
  const db = getDb(), now = nowIso();
  const line = db.prepare(`SELECT quantity, ${MARKED_GONE("cards")} AS gone FROM cards WHERE id = ?`).get(from) as { quantity: number; gone: number };
  if (isHandedOver(from) || (line.quantity <= 1 && line.gone)) {
    db.prepare("UPDATE cards SET quantity = 1, updated_at = ? WHERE id = ?").run(now, copyId);
    // One card more in the case, although no row came: what counts them ("show_cards+", src/lib/db/kept.ts) looks for this.
    db.prepare("UPDATE show_cards SET card_id = card_id WHERE card_id = ?").run(copyId);
    return null;
  }
  db.prepare("UPDATE cards SET quantity = quantity + 1, mine_at = ? WHERE id = ?").run(now, from);
  let to: number | null = null, aside = 0;
  if (entryId !== null) {
    aside = heldOf(entryId).aside;
    // Somebody took the line out of the case meanwhile: it is on show again.
    const { reg } = db.prepare("SELECT show_vendor_id AS reg FROM show_cards WHERE id = ?").get(entryId) as { reg: number }, was = wasIn(reg, [from]).get(from)?.entry;
    const put = db.prepare(
      `INSERT OR IGNORE INTO show_cards (id, show_vendor_id, card_id, location, updated_at, added_at, moved_at, at_table, part) SELECT ?, show_vendor_id, ?, location, ?, added_at, moved_at, at_table, part FROM show_cards WHERE id = ?`,
    ).run(was ?? nextEntry(), from, now, entryId);
    if (was) linksBack([was]);
    to = (db.prepare("SELECT o.id AS id FROM show_cards o JOIN show_cards e ON e.show_vendor_id = o.show_vendor_id WHERE e.id = ? AND o.card_id = ?").get(entryId, from) as { id: number }).id;
    db.prepare("UPDATE show_cards SET updated_at = ?, part = part + ? WHERE id = ?").run(now, Number(!put.changes && partOf(to) > 0), to);
    for (const r of db.prepare("SELECT id FROM reservations WHERE show_card_id = ? AND (want_took > 0 OR want_also <> '')").all(entryId) as { id: number }[]) backOnWant(r.id);
    db.prepare("UPDATE reservations SET show_card_id = ?, outcome = CASE WHEN outcome IN ('sold','traded') THEN 'available' ELSE outcome END WHERE show_card_id = ?").run(to, entryId);
    for (const t of ABOUT) db.prepare(`UPDATE OR IGNORE ${t} SET show_card_id = ? WHERE show_card_id = ?`).run(to, entryId);
  }
  for (const t of WITH_CARD) db.prepare(`UPDATE OR IGNORE ${t} SET card_id = ? WHERE card_id = ?`).run(from, copyId);
  db.prepare("DELETE FROM cards WHERE id = ?").run(copyId);
  holdsFor(from, line.quantity, line.quantity + 1);
  // It was put aside when it went.
  if (to !== null && aside) putOneAside(to, { id: from, quantity: shownOf(line.quantity + 1, partOf(to)) });
  return to;
}

/**
 * There are more or fewer copies than there were: is every one of them held? Holds on more copies than there are end: those by hand first, and
 * with `ended` those of people who asked, the newest first. What was put aside by hand stays so whatever else comes and goes.
 */
export function holdsFor(cardId: number, before: number, after: number, ended?: Ended, gone?: "sold" | "traded", /** The case it went from. A hold in another one is not the buyer's. */ from = 0): void {
  if (after < 1) return;
  const db = getDb(), now = nowIso();
  const lines = db.prepare(
    `SELECT sc.id AS id, sc.status AS status, sc.held AS aside, sc.part AS part, sc.away AS away, (SELECT COALESCE(SUM(r.copies), 0) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') AS asked
     FROM show_cards sc WHERE sc.card_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved')`).all(cardId) as { id: number; status: ShowCardStatus; aside: number; asked: number; part: number; away: number }[], all = after;
  for (const l of lines) {
    // Sold where every copy is promised, some of them at another show: then it was one of those here.
    const shown = shownOf(all, l.part), after = Math.min(shown, ended && l.id === from ? leftHere(l.id) : shown), as = ended && from && l.id !== from ? "declined" : ended;
    if (ended && l.asked > after) {
      const newest = db.prepare("SELECT id, requester_id, copies FROM reservations WHERE show_card_id = ? AND status = 'confirmed' ORDER BY updated_at DESC, id DESC").all(l.id) as { id: number; requester_id: number; copies: number }[];
      let over = l.asked - after;
      for (const r of newest) {
        if (!over) break;
        const cut = Math.min(over, r.copies);
        over -= cut;
        if (cut < r.copies) {
          // Some of theirs are still there. They read the new number.
          db.prepare("UPDATE reservations SET kept = MAX(kept, copies), copies = copies - ? WHERE id = ?").run(cut, r.id);
          tellHold(r.id, "yes");
          continue;
        }
        // Whoever had it on hold is probably the buyer, unless somebody said who was.
        if (as === "declined" && anyRinger()) ringHold(r.requester_id, r.id, true);
        tellHold(r.id, gone ?? "released");
        db.prepare("UPDATE reservations SET was = status, kept = MAX(kept, copies), status = ?, updated_at = ? WHERE id = ?").run(as, now, r.id);
      }
      l.asked = after;
    }
    // A single card that is on hold, and nobody asked: that was by hand.
    const had = shownOf(before, l.part) > 1 ? l.aside : Math.max(l.aside, Number(l.status === "reserved" && !l.asked && !l.away)), aside = Math.min(had, Math.max(0, after - l.asked));
    const status = l.asked + aside >= shown ? "reserved" : "available";
    if (status !== l.status || aside !== l.aside) db.prepare("UPDATE show_cards SET status = ?, held = ?, updated_at = ? WHERE id = ?").run(status, aside, now, l.id);
  }
}

/** Of the lines of a case, the copies that went from it: how many, and the entry of the last. */
export function copiesGone(entries: readonly { copy_of?: number | null; quantity: number; show_card_id: number }[]): Map<number, { n: number; last: number }> {
  const out = new Map<number, { n: number; last: number }>();
  for (const e of entries) if (isSoldCopy(e)) out.set(e.copy_of!, { n: (out.get(e.copy_of!)?.n ?? 0) + 1, last: Math.max(e.show_card_id, out.get(e.copy_of!)?.last ?? 0) });
  return out;
}
/** What became of these cards of somebody's. `as`: there was one, and it went. `sold`, `traded`: copies that went, the last one with them. */
export interface Went { as: "sold" | "traded" | null; sold: number; traded: number }
export function wentOf(userId: number, cardIds: readonly number[]): Map<number, Went> {
  const db = getDb(), ids = JSON.stringify(cardIds), out = new Map<number, Went>();
  if (!cardIds.length) return out;
  const own = db.prepare(`SELECT c.id AS id, sc.status AS status, MAX(sc.updated_at) FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value JOIN show_cards sc ON sc.card_id = c.id
    WHERE c.owner_id = ? AND ${WENT("c", "sc")} GROUP BY c.id
    UNION SELECT c.id, k.status, k.at FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value JOIN sales_kept k ON k.card_id = c.id WHERE c.owner_id = ? AND c.quantity <= 1`).all(ids, userId, ids, userId) as { id: number; status: "sold" | "traded" }[];
  for (const r of own) out.set(r.id, { as: r.status, sold: Number(r.status === "sold"), traded: Number(r.status === "traded") });
  const copies = db.prepare(`SELECT id, SUM(status = 'sold') AS sold, SUM(status = 'traded') AS traded FROM (
      SELECT c.copy_of AS id, sc.status AS status FROM json_each(?) j CROSS JOIN cards c ON c.copy_of = j.value JOIN show_cards sc ON sc.card_id = c.id WHERE c.owner_id = ? AND c.quantity < 1 AND sc.status IN ('sold','traded')
      UNION ALL SELECT c.copy_of, k.status FROM json_each(?) j CROSS JOIN cards c ON c.copy_of = j.value JOIN sales_kept k ON k.card_id = c.id WHERE c.owner_id = ? AND c.quantity < 1) GROUP BY id`).all(ids, userId, ids, userId) as { id: number; sold: number; traded: number }[];
  for (const r of copies) { const o = out.get(r.id); out.set(r.id, { as: o?.as ?? null, sold: r.sold + (o?.sold ?? 0), traded: r.traded + (o?.traded ?? 0) }); }
  return out;
}

/** The last copy that went from this card in this case. */
export const lastCopy = (showVendorId: number, cardId: number): number | undefined =>
  (getDb().prepare("SELECT sc.id AS id FROM cards c JOIN show_cards sc ON sc.card_id = c.id WHERE c.copy_of = ? AND c.quantity < 1 AND sc.show_vendor_id = ? AND sc.status IN ('sold','traded') ORDER BY sc.id DESC LIMIT 1").get(cardId, showVendorId) as { id: number } | undefined)?.id;

/** The tap was made on a phone that still showed another number of copies, so it may be about a copy that is marked already. */
export function assertStill(cardId: number, saw: number, entryId = 0): void {
  const c = getDb().prepare("SELECT name, quantity FROM cards WHERE id = ?").get(cardId) as { name: string; quantity: number };
  c.quantity = shownOf(c.quantity, partOf(entryId));
  if (c.quantity !== saw) throw new ValidationError(`The copies of ${c.name} were changed on another phone just now: there ${c.quantity === 1 ? "is 1" : `are ${c.quantity}`} left. If this is one more, tap again`);
}

/** These lines are about to be deleted, and their sold copies with them. One that came back and is a line of its own is not. */
export function standAlone(cardIds: readonly number[]): void {
  getDb().prepare("UPDATE cards SET copy_of = NULL WHERE copy_of IN (SELECT value FROM json_each(?)) AND quantity > 0").run(JSON.stringify(cardIds));
}

/** Copies sold here that the file of their other app still counts, by line. */
export function soldCopies(userId: number): Map<number, number> {
  const rows = getDb().prepare("SELECT copy_of AS id, COUNT(*) AS n FROM cards WHERE copy_of IN (SELECT id FROM cards WHERE owner_id = ?) AND copy_filed = 0 GROUP BY copy_of").all(userId) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}
/** The last of a line's copies that is in its buyer's cards, for what an import tells about it. */
export const copyHanded = (cardId: number): LeftOut | undefined =>
  getDb().prepare("SELECT h.id AS handover_id, h.title AS title, h.show_name AS show_name, h.done_at AS done_at, COUNT(*) OVER () AS copies FROM cards c JOIN handovers h ON h.card_id = c.id WHERE c.copy_of = ? AND c.copy_filed = 0 AND h.status = 'done' ORDER BY h.id DESC LIMIT 1").get(cardId) as LeftOut | undefined;
/** How many copies a line has by a file that says `inFile`, when `have` are left here and `sold` went, and nobody says whether the file knows of them. */
export const countedOut = (have: number, sold: number, inFile: number): number => (inFile <= have ? inFile : Math.max(have, inFile - sold));
/** The file has caught up with what was sold of these lines until now. */
export function filed(lineIds: readonly number[]): void {
  if (lineIds.length) getDb().prepare("UPDATE cards SET copy_filed = 1 WHERE copy_filed = 0 AND copy_of IN (SELECT value FROM json_each(?))").run(JSON.stringify(lineIds));
}

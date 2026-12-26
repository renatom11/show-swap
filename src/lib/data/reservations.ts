import { getDb, kept, keptHere } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import type { Card, CardLocation, Intent, Reservation, ReservationStatus, ShowCardStatus } from "@/lib/types";
import { MAX_COPIES, MAX_TOGETHER, cleanCopies } from "@/lib/several";
import { backAtTable } from "./away-end";
import { HOLD_VIEW, holdsIn } from "./case-desk";
import { boothWas } from "./moved";
import { nameAt } from "./old-names";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { isNoBooth } from "@/lib/floormap";
import { noNoteTo } from "./messages";
import { stir, stirTable } from "./news";
import { isNewTo } from "./strangers";
import { onlyTime } from "@/lib/strangers";
import { comingAgain, forgetHold, holdAgain, tellHold, tellNotComing, tellTogether } from "./hold-news";
import { getCaseEntry } from "./case";
import { holdsFor } from "./copies";
import { closeSaid } from "./lent-settle";
import { backOnWant, severalWanted, takeOffWant } from "./hold-want";
import { settleLoops } from "./loop-settle";
import { assertLoose, lotTags } from "./lot-guard";
import { sellSeveral, undoSale } from "./playset";
import { isRinger, ringAsked, ringClosing, ringHold } from "./ring";
import { chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { assertActive, assertReach, closedTo } from "./standing";
import { showPhase } from "@/lib/format";
import { partOf, shownSql } from "./part";
import { heldAway, leftHere } from "./same-day";

/**
 * A reservation joined with its card, show and both parties.
 * The card fields keep their Card names, so cardTitle(reservation) works.
 */
export type ReservationView = Reservation &
  Pick<
    Card,
    "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" |
    "image_url" | "intent"
  > & {
    card_id: number;
    location: CardLocation;
    show_card_status: ShowCardStatus;
    show_id: number;
    show_slug: string;
    show_name: string;
    starts_on: string;
    ends_on: string;
    timezone: string;
    show_vendor_id: number;
    booth: string;
    /** "B10": where the table was earlier today (./moved). Only for whoever asked, and while it is open. */
    was_at?: string;
    /** The one of several tables it is on, "" when that was not said or there is only one. */
    at_table: string;
    vendor_id: number;
    vendor_name: string;
    requester_name: string;
    /** 1: they run this show. */
    requester_runs: number;
    /** 1: the vendor does. */
    vendor_runs: number;
    /** It ended because they have bought the card (./bought). Only ever told to them: see listForRequester. */
    bought?: true;
    /** Of their own table at this show, '' without a number. Null: a visitor, whatever they call themselves. */
    requester_booth: string | null;
  };

/** Pending first, then confirmed, then the rest; newest first inside each group. */
/** The order of the page Holds. */
export const VIEW_ORDER = `
  ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC`;

const asRead = (r: ReservationView): ReservationView => ({ ...r, vendor_name: nameAt(r.show_id, r.vendor_id, r.vendor_name) });
export function getReservation(reservationId: number): ReservationView | null {
  const r = getDb().prepare(`${HOLD_VIEW} WHERE r.id = ?`).get(reservationId) as ReservationView | undefined;
  return r ? asRead(r) : null;
}

function load(reservationId: number): ReservationView {
  const r = getReservation(reservationId);
  if (!r) throw new NotFoundError("That hold is not there any more");
  return r;
}

function setReservationStatus(id: number, status: ReservationStatus): void {
  getDb().prepare("UPDATE reservations SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), id);
  // Whoever stands behind the table has one request less.
  const at = getDb().prepare("SELECT sc.show_vendor_id AS id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE r.id = ?").get(id) as { id: number } | undefined;
  if (at) stirTable(at.id);
}

/** SQL, for a row of show_cards: how many there are to hold, and how many are held, by hand too where there are several. */
const COPIES = "(CASE WHEN lent > 0 THEN 1 ELSE (SELECT MAX(1, CASE WHEN part > 0 THEN MIN(part, quantity) ELSE quantity END) FROM cards WHERE id = card_id) END)";
const HELD_NOW = `((SELECT COALESCE(SUM(copies), 0) FROM reservations WHERE show_card_id = show_cards.id AND status = 'confirmed') + (CASE WHEN ${COPIES} > 1 THEN held ELSE 0 END))`;
/**
 * Put a 'reserved' show card back to 'available' unless other confirmed reservations still hold every copy of it.
 * Call it only when a reservation that was itself confirmed ends: a pending request never held the card, so
 * ending one must not undo a hold the vendor set by hand.
 */
function release(showCardId: number): void {
  const db = getDb();
  // Of several copies, the one let go of is free unless there were more to have.
  db.prepare(
    `UPDATE show_cards SET status = 'available', updated_at = ? WHERE id = ? AND status = 'reserved' AND ${HELD_NOW} < ${COPIES}`,
  ).run(nowIso(), showCardId);
}

/** Requests that nobody has answered, by one person: at one table, where several cards asked for together are one, and at one show, where each card counts, as under Holds. */
export const MAX_WAITING_TABLE = 5, MAX_WAITING_SHOW = 15;
/** Cards in one request. */
export { MAX_TOGETHER } from "@/lib/several";
/** SQL and code for the same: which request a hold came with. */
const REQUEST = "CASE r.asked_with WHEN 0 THEN r.id ELSE r.asked_with END";
export const countRequests = (rows: readonly Pick<Reservation, "id" | "asked_with">[]): number => new Set(rows.map((r) => r.asked_with || r.id)).size;
interface AskAt { show_id: number; reg: number; vendor: string; booth: string }
/** How many more cards they can ask this table for, and why no more. `short`: beside the cards they tick, while there is still room. */
export function roomToAsk(userId: number, at: AskAt, /** Cards of this very request: not counted. */ now = 0): { left: number; why: string; short: string; /** Theirs at this show that nobody has answered. */ waiting: number } {
  const rows = getDb().prepare(`SELECT sc.show_vendor_id AS reg, COUNT(DISTINCT ${REQUEST}) AS n, COUNT(*) AS cards FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = ? AND r.status = 'pending' AND sv.show_id = ? GROUP BY sc.show_vendor_id`)
    .all(userId, at.show_id) as { reg: number; n: number; cards: number }[];
  const short = "", cards = rows.reduce((n, r) => n + r.cards, -now), or = `Go to ${isNoBooth(at.booth) ? "their table" : `booth ${at.booth}`} and ask there, or take one back under Holds`;
  if (!now && (rows.find((r) => r.reg === at.reg)?.n ?? 0) >= MAX_WAITING_TABLE) return { left: 0, short, waiting: cards, why: `${at.vendor} has ${MAX_WAITING_TABLE} requests from you that they have not answered, and that is the most for one table. ${or}` };
  const has = `You have asked for ${cards} card${cards === 1 ? "" : "s"} at this show that nobody has answered yet`;
  if (cards >= MAX_WAITING_SHOW) return { left: 0, short, waiting: cards, why: `${has}, and ${cards === MAX_WAITING_SHOW ? "that" : MAX_WAITING_SHOW} is the most. ${or}` };
  return { left: MAX_WAITING_SHOW - cards, waiting: cards, short: `${cards === 1 ? "One" : cards} of your cards wait${cards === 1 ? "s" : ""} for an answer at this show, and ${MAX_WAITING_SHOW} is the most`, why: `${has}, and ${MAX_WAITING_SHOW} is the most. You can ask for ${MAX_WAITING_SHOW - cards} more` };
}
/**
 * For the same card at the same show: after the vendor's second no, or after they have taken it back three times themselves, there is no asking again. "": there is.
 * What a sale, a deal, or "I bought it" ended is neither, and a card taken out of the case ends its holds without a no (./hold-back.ts).
 */
export function askedEnough(userId: number, showCardId: number, booth: string): string {
  const n = getDb().prepare(
    `SELECT COALESCE(SUM(r.status = 'declined'), 0) AS no, COALESCE(SUM(r.status = 'cancelled' AND NOT EXISTS (SELECT 1 FROM bought b WHERE b.user_id = r.requester_id AND CAST(b.hold AS INTEGER) = r.id)), 0) AS back
     FROM reservations r WHERE r.show_card_id = ? AND r.requester_id = ? AND r.status IN ('declined','cancelled') AND r.was = '' AND r.not_me = '' AND NOT EXISTS (${OF_A_DEAL.replaceAll("?", "r.id")})`,
  ).get(showCardId, userId) as { no: number; back: number };
  return n.no < 2 && n.back < 3 ? "" : `${n.no < 2 ? "You took it back three times" : "They said no twice"}. Go over to ${isNoBooth(booth) ? "their table" : `booth ${booth}`} and talk.`;
}
function assertRoom(userId: number, at: AskAt): void {
  const { left, why } = roomToAsk(userId, at);
  if (!left) throw new ValidationError(`Not sent. ${why}`);
}

/**
 * "Hold this, I'm coming to see it." Starts as pending until the vendor confirms.
 * You cannot hold your own card for yourself or one that is sold/traded. If you already have an open (pending or confirmed)
 * reservation on the card, that one is returned with its note and eta updated instead of creating a second. A card that is not for sale has none.
 * After MAX_UNANSWERED messages without an answer it goes without a note, and so does one from somebody new to a table that takes no messages from
 * new people (./strangers): then the coming time is a time and no other words.
 * `asks`: how many copies. It is taken as it is said, however many there are: only the vendor learns of it, and only the vendor says how many are kept (stockFor).
 * `agreed`: both sides have said yes already (a trade, a loop, a lot, at the table), so nobody is asked and no limit counts.
 */
export function requestReservation(userId: number, showCardId: number, note = "", eta = "", agreed = false, /** One of several asked for together: whether there is room was asked for the first. */ more = false, asks?: number): ReservationView {
  assertActive(userId);
  closeSaid();
  const db = getDb();
  const sc = db
    .prepare(
      `SELECT sc.status AS status, sv.user_id AS vendor_id, sv.show_id, (SELECT intent FROM cards WHERE id = sc.card_id) AS intent, (SELECT cert_number FROM cards WHERE id = sc.card_id) AS cert, sv.id AS reg, ${CARD_BOOTH} AS booth, (SELECT name FROM users WHERE id = sv.user_id) AS vendor, (SELECT called_off FROM shows WHERE id = sv.show_id) AS called_off, sc.lent > 0 AND (SELECT owner_id FROM cards WHERE id = sc.card_id) = ? AS own FROM show_cards sc
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ? AND sv.removed_at = ''`,
    )
    .get(userId, showCardId) as { status: ShowCardStatus; vendor_id: number; show_id: number; intent: Intent; cert: string; own: number; reg: number; booth: string; vendor: string; called_off: string } | undefined;
  if (!sc) throw new NotFoundError("That card is not in a case");
  if (sc.vendor_id === userId || sc.own) throw new NotAllowedError("You cannot hold your own card for yourself");
  assertReach(userId, sc.vendor_id);
  if (sc.status === "sold" || sc.status === "traded") throw new ValidationError("That card is no longer available");
  assertLoose([showCardId]);
  const open = db
    .prepare("SELECT id, note FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status IN ('pending', 'confirmed')")
    .get(showCardId, userId) as { id: number; note: string } | undefined;
  // Who has five messages waiting there gets no further one through as a note. One that stands stays as it is.
  if (!agreed && (note ?? "").trim() && (noNoteTo(userId, sc.vendor_id) || isNewTo(userId, sc.vendor_id))) note = open?.note ?? "";
  if (!agreed && (eta ?? "").trim() && !onlyTime(eta) && isNewTo(userId, sc.vendor_id)) throw new ValidationError("Write only a time, like “In 20 minutes” or “Saturday around 2”. This table takes no other words from new people");
  // A slab with a number of its own is one card.
  const n = sc.cert ? 1 : cleanCopies(asks ?? 1);
  if (open) {
    db.prepare("UPDATE reservations SET note = ?, eta = ?, updated_at = ? WHERE id = ?").run(note.trim(), eta.trim(), nowIso(), open.id);
    // Once there is an answer it is the vendor's number that counts.
    if (asks !== undefined) db.prepare("UPDATE reservations SET asks = ?, copies = ? WHERE id = ? AND status = 'pending'").run(n, n, open.id);
    return load(open.id);
  }
  if (!agreed) {
    // Nobody can have it, so there is nothing to keep. One from before the vendor took it off sale stands until somebody ends it.
    if (sc.intent === "pc") throw new ValidationError("That card is not for sale, so it can’t be held. You can still go and see it");
    if (sc.called_off) throw new ValidationError("The organizer has called this show off, so nothing can be held there");
    const enough = askedEnough(userId, showCardId, sc.booth);
    if (enough) throw new ValidationError(enough);
    if (!more) assertRoom(userId, sc);
  }
  const info = db
    .prepare("INSERT INTO reservations (show_card_id, requester_id, note, eta, asks, copies, want_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(showCardId, userId, (note ?? "").trim(), (eta ?? "").trim(), n, n, agreed || sc.cert ? 0 : wantedOf(userId, showCardId)?.id ?? 0);
  comingAgain(sc.vendor_id, showCardId, userId);
  stir(userId);
  if (!agreed) stirTable(sc.reg);
  if (isRinger(sc.vendor_id)) ringAsked(sc.vendor_id, sc.show_id, Number(info.lastInsertRowid));
  return load(Number(info.lastInsertRowid));
}

/** The want of theirs for two or more that this card is one of. */
function wantedOf(userId: number, showCardId: number): { id: number; copies: number } | null {
  const e = getCaseEntry(showCardId);
  return e && !e.cert_number ? severalWanted(userId, e) : null;
}
/** By card: how many the tables of a show keep for them, or have just sold them, where that is more than one. Nothing once they have written that they bought it. */
export function heldForMe(userId: number, showId: number): Record<number, number> {
  const rows = keptHere<{ id: number; line: number | null; n: number }>(
    `SELECT r.show_card_id AS id, r.copies AS n, (SELECT l.id FROM show_cards l WHERE l.card_id = c.copy_of AND l.show_vendor_id = sc.show_vendor_id) AS line
     FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE r.requester_id = ? AND r.copies > 1 AND r.not_me = '' AND (r.status = 'confirmed' OR (r.status = 'completed' AND r.outcome IN ('sold','traded'))) AND sv.show_id = ?
       AND (r.status = 'confirmed' OR NOT EXISTS (SELECT 1 FROM bought b JOIN show_cards o ON o.id = b.show_card_id WHERE b.user_id = r.requester_id AND o.card_id IN (c.id, c.copy_of))) ORDER BY r.id`, userId, showId);
  return Object.fromEntries(rows.flatMap((r) => (r.line ? [[r.id, r.n], [r.line, r.n]] : [[r.id, r.n]])));
}
/** The number the form starts with, from their own want list. 1: one, or not on it. */
export const copiesWanted = (userId: number, showCardId: number): number => Math.min(MAX_COPIES, wantedOf(userId, showCardId)?.copies ?? 1);

/** Several cards of one table in one request. Of each as many as their want list says. What went or was put in a lot meanwhile is left out, and what they have asked for already stays as it is. Each card has its own hold. */
export function requestTogether(userId: number, showCardIds: readonly number[]): ReservationView[] {
  assertActive(userId);
  const ids = cleanIds(showCardIds);
  if (!ids.length) throw new ValidationError("Tick a card to ask for it");
  if (ids.length > MAX_TOGETHER) throw new ValidationError(`One request has at most ${MAX_TOGETHER} cards. Untick some, and ask for those next`);
  return tx(() => {
    const out: ReservationView[] = [];
    let why: unknown;
    for (const id of ids) {
      if (getMyOpenReservation(userId, id)) continue;
      try { out.push(requestReservation(userId, id, "", "", false, out.length > 0, copiesWanted(userId, id))); } catch (err) {
        if (!(err instanceof ValidationError || err instanceof NotFoundError)) throw err;
        why ??= err;
      }
    }
    if (!out.length) throw why ?? new ValidationError("You have asked for these already. They are under Holds");
    if (new Set(out.map((r) => r.show_vendor_id)).size > 1) throw new ValidationError("One request is for one table");
    // Too many: nothing of it is sent, and they choose which ones matter.
    const [first] = out, room = roomToAsk(userId, { show_id: first.show_id, reg: first.show_vendor_id, vendor: first.vendor_name, booth: first.booth }, out.length);
    if (out.length > room.left) throw new ValidationError(`Not sent. ${room.why}. Untick ${out.length - room.left}`);
    if (out.length > 1) getDb().prepare("UPDATE reservations SET asked_with = ? WHERE id IN (SELECT value FROM json_each(?))").run(out[0].id, JSON.stringify(out.map((r) => r.id)));
    return out.map((r) => load(r.id));
  });
}

/**
 * Vendor only: one answer to a request for several cards. `yes`: those to hold. The others of `asked`, as they stood on the screen, get a no.
 * What was answered or taken back meanwhile stays as it is. Whoever asked hears it once, with both by name.
 */
export function answerTogether(userId: number, asked: readonly number[], yes: readonly number[], /** How many of each, where the vendor said another number. */ many: Readonly<Record<number, number>> = {}): { held: number; not: number } {
  assertActive(userId);
  return tx(() => {
    const rows = cleanIds(asked).slice(0, MAX_TOGETHER).map((id) => getReservation(id)).filter((r) => r !== null && r.status === "pending" && r.vendor_id === userId) as ReservationView[];
    if (!rows.length) throw new ValidationError("This request is not there any more");
    if (new Set(rows.map((r) => r.asked_with || r.id)).size > 1) throw new ValidationError("Answer one request at a time");
    const ticked = new Set(cleanIds(yes)), held = rows.filter((r) => ticked.has(r.id)), not = rows.filter((r) => !ticked.has(r.id));
    for (const r of held) confirmReservation(userId, r.id, "together", many[r.id]);
    for (const r of not) declineReservation(userId, r.id, "together");
    tellTogether(held.map((r) => r.id), not.map((r) => r.id));
    ringHold(rows[0].requester_id, (held[0] ?? not[0]).id);
    return { held: held.length, not: not.length };
  });
}

/** For the vendor: how many copies the list says, how many of those are free, and how many can be kept for this one with one tap. */
export interface Stock { list: number; free: number; offer: number; /** One card, whatever the list says: a slab with its number, or somebody else's. */ one?: true }
/** Vendor only, and never on a visitor's page. */
export function stockFor(r: Pick<ReservationView, "id" | "show_card_id" | "asks">): Stock {
  const c = getDb().prepare(`SELECT MAX(1, ${shownSql()}) AS list, c.quantity AS q, sc.held AS aside, sc.lent > 0 OR c.cert_number <> '' AS one, (SELECT COALESCE(SUM(copies), 0) FROM reservations WHERE show_card_id = sc.id AND status = 'confirmed' AND id <> ?) AS asked
    FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?`).get(r.id, r.show_card_id) as { list: number; q: number; aside: number; one: number; asked: number };
  if (c.one) return { list: 1, free: 1, offer: 1, one: true };
  const free = Math.max(0, Math.min(c.list, c.q > 1 ? leftHere(r.show_card_id) : c.list) - c.asked - (c.list > 1 ? c.aside : 0));
  return { list: c.list, free, offer: Math.min(r.asks, Math.max(1, free)) };
}

/**
 * Vendor only. pending -> confirmed; the show card becomes 'reserved', and of several copies when all of them are held. `copies`: how many are kept,
 * otherwise what stockFor offers. More than the list says means that there are more, so the list goes up: nobody has to count beforehand. `quiet`: a deal made the hold, and tells it; "together": it is one of several in one answer.
 */
export function confirmReservation(userId: number, reservationId: number, quiet: boolean | "together" = false, copies?: number): ReservationView {
  assertActive(userId);
  return tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can confirm a reservation");
    if (r.status !== "pending") throw new ValidationError(`A ${r.status} reservation cannot be confirmed`);
    assertReach(userId, r.requester_id);
    if (r.show_card_status === "sold" || r.show_card_status === "traded") {
      throw new ValidationError("That card is already sold or traded");
    }
    assertLoose([r.show_card_id], true);
    const stock = stockFor(r), n = quiet === true || stock.one ? 1 : copies === undefined ? stock.offer : cleanCopies(copies), over = n > 1 ? n + heldFor(r.show_card_id) - stock.list : 0;
    // What is promised at another show on the same day is not here to give.
    const left = leftHere(r.show_card_id), room = left - heldFor(r.show_card_id);
    if (room < 1) throw new ValidationError(`You are holding it ${heldAway(r.show_card_id)}. Let go of it there first`);
    if (n > room && over < 1) throw new ValidationError(`Only ${room} of them ${room === 1 ? "is" : "are"} free. The others are promised already`);
    // More of them are here than were said to be: how many there are in all is another number then.
    if (over > 0 && partOf(r.show_card_id)) getDb().prepare("UPDATE show_cards SET part = part + ? WHERE id = ?").run(over, r.show_card_id);
    if (over > 0) {
      const { quantity: had } = getDb().prepare("SELECT quantity FROM cards WHERE id = ?").get(r.card_id) as { quantity: number }, all = stock.list + over + (left < had ? had - left : 0);
      if (all > had) {
        getDb().prepare("UPDATE cards SET quantity = ?, mine_at = ?, updated_at = ? WHERE id = ?").run(all, nowIso(), nowIso(), r.card_id);
        holdsFor(r.card_id, had, all);
      }
    }
    setReservationStatus(reservationId, "confirmed");
    getDb().prepare("UPDATE reservations SET copies = ? WHERE id = ?").run(n, reservationId);
    // Every copy put aside already: one of those is theirs now, and no copy is held twice.
    getDb().prepare(
      `UPDATE show_cards SET updated_at = ?, status = CASE WHEN ${HELD_NOW} >= ${COPIES} THEN 'reserved' ELSE status END,
         held = CASE WHEN ${COPIES} > 1 THEN MIN(held, MAX(0, ${COPIES} - (SELECT COALESCE(SUM(copies), 0) FROM reservations WHERE show_card_id = show_cards.id AND status = 'confirmed'))) ELSE held END WHERE id = ?`,
    ).run(nowIso(), r.show_card_id);
    settleLoops([r.card_id]);
    if (quiet !== "together") ringHold(r.requester_id, reservationId);
    ringClosing(r.requester_id, r.show_id);
    if (!quiet) tellHold(reservationId, "yes");
    else holdAgain([{ id: reservationId }]);
    return load(reservationId);
  });
}

const heldFor = (showCardId: number) => (getDb().prepare("SELECT COALESCE(SUM(copies), 0) AS n FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").get(showCardId) as { n: number }).n;

/** Vendor only: "No to all". These requests, as they stood on the screen. One that was answered or taken back meanwhile stays as it is. Returns how many got a no. */
export function declineAll(userId: number, reservationIds: readonly number[]): number {
  return tx(() => {
    const waiting = cleanIds(reservationIds).map((id) => getReservation(id)).filter((r) => r?.status === "pending" && r.vendor_id === userId);
    for (const r of waiting) declineReservation(userId, r!.id);
    return waiting.length;
  });
}

/** Vendor only. pending | confirmed -> declined. Declining a confirmed hold releases the card if nobody else holds it. `quiet`: a deal ended it, and tells why; "together" as above. */
export function declineReservation(userId: number, reservationId: number, quiet: boolean | "together" = false): ReservationView {
  const done = tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can decline a reservation");
    if (r.status !== "pending" && r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be declined`);
    if (r.status === "confirmed") assertLoose([r.show_card_id], true);
    if (quiet) forgetHold(r);
    else tellHold(reservationId, r.status === "confirmed" ? "released" : "no");
    setReservationStatus(reservationId, "declined");
    if (quiet !== "together") ringHold(r.requester_id, reservationId, r.status === "confirmed");
    if (r.status === "confirmed") release(r.show_card_id);
    settleLoops([r.card_id]);
    return load(reservationId);
  });
  closeSaid(); // somebody else's card, which its owner has back
  return done;
}

/**
 * Vendor only. confirmed -> completed (the person came by).
 * `outcome` says what happened to the card: 'sold' or 'traded' marks it gone; 'available' (default) releases the hold.
 * `took`: how many of the copies they took, otherwise as many as were kept for them. The rest is free again. A hold that is part of a deal is for one.
 * It is kept: only somebody who bought it here may add it to their cards later (./handover.ts).
 */
export function completeReservation(
  userId: number,
  reservationId: number,
  outcome: "available" | "sold" | "traded" = "available",
  /** As in setStatus (./case). */
  elsewhere = false,
  took?: number,
): ReservationView {
  if (!["available", "sold", "traded"].includes(outcome)) throw new ValidationError("Invalid outcome");
  const done = tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can complete a reservation");
    if (r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be completed`);
    assertLoose([r.show_card_id], true);
    const db = getDb(), gone = outcome !== "available", stock = stockFor(r);
    const n = !gone ? r.copies : stock.one || db.prepare(OF_A_DEAL).get(r.id, r.id, r.id) ? 1 : took === undefined ? Math.max(1, r.copies) : cleanCopies(took);
    setReservationStatus(reservationId, "completed");
    db.prepare("UPDATE reservations SET outcome = ?, was = ?, kept = CASE WHEN ? THEN copies ELSE kept END, copies = ? WHERE id = ?").run(outcome, gone ? "confirmed" : "", Number(gone), n, reservationId);
    // They took more than the list says: then there were more.
    if (gone && n > stock.list && n > 1) {
      const more = n + heldFor(r.show_card_id) - stock.list;
      db.prepare("UPDATE cards SET quantity = quantity + ?, updated_at = ? WHERE id = ?").run(more, nowIso(), r.card_id);
      if (partOf(r.show_card_id)) db.prepare("UPDATE show_cards SET part = part + ? WHERE id = ?").run(more, r.show_card_id);
    }
    forgetHold(r);
    if (outcome === "available") {
      release(r.show_card_id);
      backAtTable(r.show_card_id); // they came by, so the vendor is there
    } else {
      // This reservation is the buyer; any other hold on the card is declined.
      sellSeveral(r.show_card_id, outcome, n, { exceptReservationId: reservationId, confirmedTo: "declined", elsewhere });
      takeOffWant(reservationId, n);
    }
    settleLoops([r.card_id]);
    return load(reservationId);
  });
  closeSaid(); // somebody else's card, which its owner has back
  return done;
}

/** A hold that the vendor has just closed as sold or traded, and can open again right there. One of a deal has its own way back. */
export const canUndoSale = (r: ReservationView, now = Date.now()): boolean =>
  (r.status === "completed" || r.status === "declined") && r.was === "confirmed" && !r.not_me && (r.show_card_status === "sold" || r.show_card_status === "traded")
  && now - Date.parse(r.updated_at) < 3600_000 && showPhase(r) !== "past" && !getDb().prepare(OF_A_DEAL).get(r.id, r.id, r.id);
/** Vendor only: "Undo" beside that hold. The card is on the table again, and the hold is as it was. */
export function undoHoldSale(userId: number, reservationId: number): ReservationView {
  assertActive(userId);
  return tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can take that back");
    if (!canUndoSale(r)) throw new ValidationError("That can’t be undone here any more. Open the card in your case and tap “Available”");
    assertLoose([r.show_card_id], true);
    undoSale(r.show_card_id, "available", true, { holdsToo: true });
    return load(reservationId);
  });
}

/** Requester only. pending | confirmed -> cancelled. Cancelling a confirmed hold releases the card if nobody else holds it,
 *  and the vendor, who has it behind the table for them, gets an alert. `quiet`: a deal ended, which tells it itself, or they have bought this very card. */
export function cancelReservation(userId: number, reservationId: number, quiet = false): ReservationView {
  const done = tx(() => {
    const r = load(reservationId);
    if (r.requester_id !== userId) throw new NotAllowedError("Only the person who made a reservation can cancel it");
    if (r.status !== "pending" && r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be cancelled`);
    if (r.status === "confirmed") assertLoose([r.show_card_id]);
    setReservationStatus(reservationId, "cancelled");
    forgetHold(r);
    if (r.status === "confirmed") release(r.show_card_id);
    if (r.status === "confirmed" && !quiet) tellNotComing(reservationId);
    settleLoops([r.card_id]);
    return load(reservationId);
  });
  closeSaid(); // somebody else's card, which its owner has back
  return done;
}

/** One hold, that of a deal: a trade, a loop or a lot has its own way out. */
const OF_A_DEAL = "SELECT 1 FROM trade_cards WHERE reservation_id = ? UNION ALL SELECT 1 FROM loop_legs WHERE reservation_id = ? UNION ALL SELECT 1 FROM lot_holds WHERE reservation_id = ?";
/**
 * "I bought it" (./bought): their own open hold on that copy has done its work, and the vendor reads that nobody needs it held any more, no
 * more than that. Bought fewer than it was for: the rest stays as it was, on hold or asked for. One they asked for after they had bought it stays, and so does one that is part of a deal. Returns what "Undo" needs, "" for none.
 */
export function endBoughtHold(userId: number, showCardId: number, at: string, /** How many they bought. */ n = 1): string {
  const r = getMyOpenReservation(userId, showCardId);
  if (!r || r.created_at > at || getDb().prepare(OF_A_DEAL).get(r.id, r.id, r.id)) return "";
  if (r.status === "confirmed" && lotTags([showCardId]).size) return "";
  const rest = r.copies - n;
  if (rest < 1) { cancelReservation(userId, r.id, true); return `${r.id} ${r.status}`; }
  const asks = Math.max(rest, r.asks - n);
  getDb().prepare("UPDATE reservations SET copies = ?, asks = ?, updated_at = ? WHERE id = ?").run(rest, asks, nowIso(), r.id);
  if (r.status === "confirmed") release(showCardId);
  return `${r.id} ${r.status} ${n} ${r.asks - asks}`;
}
/** Copies in this case that are promised to nobody, here or at another show on the same day. */
function roomFor(showCardId: number): number {
  const { all, held } = getDb().prepare(`SELECT ${COPIES} AS "all", ${HELD_NOW} AS held FROM show_cards WHERE id = ?`).get(showCardId) as { all: number; held: number };
  return Math.min(all, leftHere(showCardId)) - held;
}
/** The hold went on for the rest: it is for those again too, as far as there are any left. One they ended by buying the rest as well comes back with them (holdAsBefore). */
function moreAgain(r: ReservationView, status: string, n: number, asked: number): void {
  if (r.not_me || (r.status !== status && r.status !== "cancelled")) return;
  const db = getDb(), free = roomFor(r.show_card_id);
  db.prepare("UPDATE reservations SET copies = copies + ?, asks = asks + ?, updated_at = ? WHERE id = ?").run(r.status === "confirmed" ? Math.max(0, Math.min(n, free)) : n, asked, nowIso(), r.id);
  if (r.status === "confirmed" && n >= free) db.prepare("UPDATE show_cards SET status = 'reserved', updated_at = ? WHERE id = ? AND status = 'available'").run(nowIso(), r.show_card_id);
}
/** Not bought after all: the hold is back as it was. One that was held is only asked for again when somebody else has the card on hold by now. */
export function holdAsBefore(userId: number, was: string): void {
  const [id, status, less, asked] = was.split(" "), r = getReservation(Number(id) || 0);
  if (less) return void (r && r.requester_id === userId && moreAgain(r, status, Number(less), Number(asked)));
  if (!r || r.requester_id !== userId || r.status !== "cancelled" || r.not_me || r.show_card_status === "sold" || r.show_card_status === "traded" || showPhase(r) === "past") return;
  const closed = closedTo(userId); // themselves too, while their account is paused
  if (getMyOpenReservation(userId, r.show_card_id) || closed.has(userId) || closed.has(r.vendor_id) || lotTags([r.show_card_id]).size) return;
  const db = getDb(), full = db.prepare(`SELECT 1 FROM show_cards WHERE id = ? AND (status = 'reserved' OR ${HELD_NOW} >= ${COPIES})`);
  const back = status === "confirmed" && !full.get(r.show_card_id);
  // As many of theirs as there still are.
  const n = back ? Math.min(r.copies, Math.max(1, roomFor(r.show_card_id))) : r.asks;
  setReservationStatus(r.id, back ? "confirmed" : "pending");
  db.prepare("UPDATE reservations SET copies = ? WHERE id = ?").run(n, r.id);
  if (back && full.get(r.show_card_id)) db.prepare("UPDATE show_cards SET status = 'reserved', updated_at = ? WHERE id = ?").run(nowIso(), r.show_card_id);
  stir(userId);
  settleLoops([r.card_id]);
}
type OpenHold = Pick<ReservationView, "id" | "status" | "name" | "vendor_id" | "show_id" | "show_card_id">;
/** The open holds of theirs on these cards that they can take back alone: for "Done here", when one is still open at that table. */
export function openHoldsOn(userId: number, showCardIds: readonly number[]): OpenHold[] {
  const ids = cleanIds(showCardIds);
  return ids.length ? getDb().prepare(
    `SELECT r.id, r.status, r.show_card_id, c.name, sv.user_id AS vendor_id, sv.show_id FROM json_each(?) j CROSS JOIN reservations r ON r.show_card_id = j.value JOIN show_cards sc ON sc.id = r.show_card_id JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE r.requester_id = ? AND r.status IN ('pending','confirmed') AND sc.status IN ('available','reserved') AND NOT EXISTS (${OF_A_DEAL.replaceAll("?", "r.id")}) ORDER BY r.id`,
  ).all(JSON.stringify(ids), userId) as OpenHold[] : [];
}
/** "Take it back", for those of these that are still open. */
export function cancelThese(userId: number, reservationIds: readonly number[]): void {
  tx(() => { for (const id of cleanIds(reservationIds).slice(0, 50)) { const r = getReservation(id); if (r?.requester_id === userId && (r.status === "pending" || r.status === "confirmed")) cancelReservation(userId, id); } });
}
/** "Take back all 10": those of these that are still without an answer. What a vendor holds for them by now stays. Returns how many went. */
export function takeBackWaiting(userId: number, reservationIds: readonly number[]): number {
  return tx(() => {
    const ids = cleanIds(reservationIds).slice(0, MAX_WAITING_SHOW * 2).filter((id) => { const r = getReservation(id); return r?.requester_id === userId && r.status === "pending"; });
    for (const id of ids) cancelReservation(userId, id);
    return ids.length;
  });
}

/**
 * Requester only: "That wasn't me", about a hold the vendor closed as "they came". It is as if they had taken it back, so it counts in nobody's record.
 * `mine` true: it was them after all. Of a trade they say it on the trade (./trade-happened.ts), and a card they took over is theirs.
 */
export function notMyHold(userId: number, reservationId: number, mine = false): ReservationView {
  return tx(() => {
    const r = load(reservationId), db = getDb();
    if (r.requester_id !== userId) throw new NotAllowedError("Only the person who asked for a hold can say so");
    if (r.not_me === "trade") throw new ValidationError("This hold was part of a trade. Say it on the page of that trade");
    if (mine) {
      if (r.not_me) db.prepare("UPDATE reservations SET status = 'completed', outcome = not_me, was = CASE not_me WHEN 'available' THEN '' ELSE 'confirmed' END, not_me = '' WHERE id = ?").run(r.id);
      if (r.not_me === "sold" || r.not_me === "traded") takeOffWant(r.id, r.copies);
      return load(r.id);
    }
    if (r.not_me) return r;
    if (r.status !== "completed" || !r.outcome) throw new ValidationError("Nobody has said that you came for this one");
    if (db.prepare("SELECT 1 FROM trade_cards WHERE reservation_id = ? UNION ALL SELECT 1 FROM loop_legs WHERE reservation_id = ?").get(r.id, r.id)) throw new ValidationError("This hold was part of a trade. Say it on the page of that trade");
    if (db.prepare("SELECT 1 FROM handovers WHERE status = 'done' AND to_id = ? AND (deal = ? OR (deal = '' AND show_card_id = ?))").get(userId, `r:${r.id}`, r.show_card_id)) throw new ValidationError("You have added this card to your cards. If you never had it, write to the vendor");
    backOnWant(r.id);
    // The time stays: this is no news about the card.
    db.prepare("UPDATE reservations SET status = 'cancelled', not_me = outcome, outcome = '', was = '' WHERE id = ?").run(r.id);
    return load(r.id);
  });
}

export interface ReservationFilters { showId?: number; status?: ReservationStatus }

function listWhere(col: string, userId: number, f: ReservationFilters): { where: string; params: (string | number)[] } {
  const where = [`${col} = ?`];
  const params: (string | number)[] = [userId];
  if (f.showId !== undefined) { where.push("s.id = ?"); params.push(f.showId); }
  if (f.status) { where.push("r.status = ?"); params.push(f.status); }
  return { where: where.join(" AND "), params };
}

const RANK = (s: ReservationStatus) => (s === "pending" ? 0 : s === "confirmed" ? 1 : 2);
/** Reservations on my cards (I am the vendor), in VIEW_ORDER. */
export function listForVendor(userId: number, { showId, status }: ReservationFilters = {}): ReservationView[] {
  return kept<{ id: number; show_id: number }>("SELECT id, show_id FROM show_vendors WHERE user_id = ?", userId)
    .filter((c) => showId === undefined || c.show_id === showId)
    .flatMap((c) => holdsIn(c.id).filter((r) => !status || r.status === status))
    .sort((a, b) => RANK(a.status) - RANK(b.status) || (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : b.id - a.id))
    .map((r) => ({ ...r }));
}

/** Reservations I made. */
export function listForRequester(userId: number, filters: ReservationFilters = {}): ReservationView[] {
  const { where, params } = listWhere("r.requester_id", userId, filters);
  const rows = (getDb().prepare(`${HOLD_VIEW} WHERE ${where} ${VIEW_ORDER}`).all(...params) as ReservationView[]).map(asRead), ended = rows.filter((r) => r.status === "cancelled");
  for (const r of rows) {
    const was = r.status === "pending" || r.status === "confirmed" ? boothWas(r.show_vendor_id, r.booth) : "";
    if (was) r.was_at = was;
  }
  if (!ended.length) return rows;
  const got = new Set((getDb().prepare("SELECT CAST(hold AS INTEGER) AS id FROM bought WHERE user_id = ? AND hold <> ''").all(userId) as { id: number }[]).map((r) => r.id));
  for (const r of ended) if (got.has(r.id)) r.bought = true;
  return rows;
}

/** My open (pending or confirmed) reservation on a show card, if any: lets the card page show "You reserved this". */
export function getMyOpenReservation(userId: number, showCardId: number): Reservation | null {
  return (
    (getDb()
      .prepare("SELECT * FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status IN ('pending', 'confirmed')")
      .get(showCardId, userId) as Reservation | undefined) ?? null
  );
}

/** "held": it lies there for them. "asked": they asked, and nobody has answered. */
export type MyHold = "held" | "asked";
const NO_HOLDS: ReadonlyMap<number, MyHold> = new Map();
/** What this person has asked to be held, by show card, for the lists it stands in. Only ever shown to them. */
export function myHolds(userId: number | null): ReadonlyMap<number, MyHold> {
  if (userId === null) return NO_HOLDS;
  const rows = keptHere<{ id: number; status: string }>("SELECT show_card_id AS id, status FROM reservations WHERE requester_id = ? AND status IN ('pending', 'confirmed')", userId);
  return new Map(rows.map((r) => [r.id, r.status === "confirmed" ? "held" : "asked"]));
}

/** What became of the last hold they asked for on this card, when it ended and they did not end it themselves. Null while one is open. */
export function myEndedHold(userId: number, showCardId: number): ReservationView | null {
  const last = getDb().prepare("SELECT id, status, outcome FROM reservations WHERE show_card_id = ? AND requester_id = ? ORDER BY id DESC LIMIT 1").get(showCardId, userId) as { id: number; status: string; outcome: string } | undefined;
  return last && (last.status === "declined" || (last.status === "completed" && !last.outcome)) ? getReservation(last.id) : null;
}

/** How many requests are waiting for my answer as a vendor (nav badge). */
export function pendingCountForVendor(userId: number): number {
  // On every page for as long as somebody is signed in, from the same lists as the vendor's own pages.
  return kept<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", userId).reduce((n, c) => n + countRequests(holdsIn(c.id).filter((r) => r.status === "pending")), 0);
}

export interface OpenReservationCount { confirmed: number; pending: number }

/**
 * Open reservations per show card, for "are you sure?" prompts before a status change that would end them
 * (sold / traded completes the confirmed hold and declines pending requests; available declines the confirmed hold).
 * Every id asked for is a key in the result, with zeros when nothing is open. Counts only, no personal data.
 */
export function openReservationCounts(showCardIds: readonly number[]): Record<number, OpenReservationCount> {
  const ids = cleanIds(showCardIds);
  const out: Record<number, OpenReservationCount> = {};
  for (const id of ids) out[id] = { confirmed: 0, pending: 0 };
  const db = getDb();
  for (const part of chunks(ids)) {
    const rows = db
      .prepare(
        `SELECT show_card_id AS id, status, COUNT(*) AS n FROM reservations
         WHERE status IN ('pending','confirmed') AND show_card_id IN (${placeholders(part.length)}) GROUP BY show_card_id, status`,
      )
      .all(...part) as { id: number; status: "pending" | "confirmed"; n: number }[];
    for (const r of rows) out[r.id][r.status] = r.n;
  }
  return out;
}

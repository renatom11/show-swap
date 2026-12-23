import { getDb, kept } from "@/lib/db";
import type { Card, CardLocation, Reservation, ReservationStatus, ShowCardStatus } from "@/lib/types";
import { backAtTable } from "./away-end";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { settleLoops } from "./loop-settle";
import { assertLoose } from "./lot-guard";
import { applyShowCardStatus, chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { assertActive, assertReach } from "./standing";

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
    show_vendor_id: number;
    booth: string;
    vendor_id: number;
    vendor_name: string;
    requester_name: string;
  };

const VIEW_SELECT = `
  SELECT r.*, c.id AS card_id, c.name AS name, c.category AS category, c.set_name AS set_name, c.card_number AS card_number,
         c.year AS year, c.variant AS variant, c.condition AS condition, c.grader AS grader, c.grade AS grade,
         c.image_url AS image_url, c.intent AS intent,
         sc.location AS location, sc.status AS show_card_status,
         s.id AS show_id, s.slug AS show_slug, s.name AS show_name,
         sv.id AS show_vendor_id, sv.booth AS booth, v.id AS vendor_id, v.name AS vendor_name, q.name AS requester_name
  FROM reservations r
  JOIN show_cards sc ON sc.id = r.show_card_id
  JOIN show_vendors sv ON sv.id = sc.show_vendor_id
  JOIN shows s ON s.id = sv.show_id
  JOIN cards c ON c.id = sc.card_id
  JOIN users v ON v.id = sv.user_id
  JOIN users q ON q.id = r.requester_id`;

/** Pending first, then confirmed, then the rest; newest first inside each group. */
const VIEW_ORDER = `
  ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC`;

export function getReservation(reservationId: number): ReservationView | null {
  return (getDb().prepare(`${VIEW_SELECT} WHERE r.id = ?`).get(reservationId) as ReservationView | undefined) ?? null;
}

function load(reservationId: number): ReservationView {
  const r = getReservation(reservationId);
  if (!r) throw new NotFoundError("That hold is not there any more");
  return r;
}

function setReservationStatus(id: number, status: ReservationStatus): void {
  getDb().prepare("UPDATE reservations SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), id);
}

/**
 * Put a 'reserved' show card back to 'available' unless another confirmed reservation still holds it.
 * Call it only when a reservation that was itself confirmed ends: a pending request never held the card, so
 * ending one must not undo a hold the vendor set by hand.
 */
function release(showCardId: number): void {
  const db = getDb();
  const held = db.prepare("SELECT 1 FROM reservations WHERE show_card_id = ? AND status = 'confirmed' LIMIT 1").get(showCardId);
  if (!held) {
    db.prepare("UPDATE show_cards SET status = 'available', updated_at = ? WHERE id = ? AND status = 'reserved'").run(nowIso(), showCardId);
  }
}

/**
 * "Hold this, I'm coming to see it." Starts as pending until the vendor confirms.
 * You cannot hold your own card for yourself or one that is sold/traded. If you already have an open (pending or confirmed)
 * reservation on the card, that one is returned with its note and eta updated instead of creating a second.
 */
export function requestReservation(userId: number, showCardId: number, note = "", eta = ""): ReservationView {
  assertActive(userId);
  const db = getDb();
  const sc = db
    .prepare(
      `SELECT sc.status AS status, sv.user_id AS vendor_id FROM show_cards sc
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ? AND sv.removed_at = ''`,
    )
    .get(showCardId) as { status: ShowCardStatus; vendor_id: number } | undefined;
  if (!sc) throw new NotFoundError("That card is not in a case");
  if (sc.vendor_id === userId) throw new NotAllowedError("You cannot hold your own card for yourself");
  assertReach(userId, sc.vendor_id);
  if (sc.status === "sold" || sc.status === "traded") throw new ValidationError("That card is no longer available");
  assertLoose([showCardId]);
  const open = db
    .prepare("SELECT id FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status IN ('pending', 'confirmed')")
    .get(showCardId, userId) as { id: number } | undefined;
  if (open) {
    db.prepare("UPDATE reservations SET note = ?, eta = ?, updated_at = ? WHERE id = ?").run(note.trim(), eta.trim(), nowIso(), open.id);
    return load(open.id);
  }
  const info = db
    .prepare("INSERT INTO reservations (show_card_id, requester_id, note, eta) VALUES (?, ?, ?, ?)")
    .run(showCardId, userId, (note ?? "").trim(), (eta ?? "").trim());
  return load(Number(info.lastInsertRowid));
}

/** Vendor only. pending -> confirmed; the show card becomes 'reserved'. */
export function confirmReservation(userId: number, reservationId: number): ReservationView {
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
    setReservationStatus(reservationId, "confirmed");
    getDb().prepare("UPDATE show_cards SET status = 'reserved', updated_at = ? WHERE id = ?").run(nowIso(), r.show_card_id);
    settleLoops([r.card_id]);
    return load(reservationId);
  });
}

/** Vendor only. pending | confirmed -> declined. Declining a confirmed hold releases the card if nobody else holds it. */
export function declineReservation(userId: number, reservationId: number): ReservationView {
  return tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can decline a reservation");
    if (r.status !== "pending" && r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be declined`);
    if (r.status === "confirmed") assertLoose([r.show_card_id], true);
    setReservationStatus(reservationId, "declined");
    if (r.status === "confirmed") release(r.show_card_id);
    settleLoops([r.card_id]);
    return load(reservationId);
  });
}

/**
 * Vendor only. confirmed -> completed (the person came by).
 * `outcome` says what happened to the card: 'sold' or 'traded' marks it gone; 'available' (default) releases the hold.
 * It is kept: only somebody who bought it here may add it to their cards later (./handover.ts).
 */
export function completeReservation(
  userId: number,
  reservationId: number,
  outcome: "available" | "sold" | "traded" = "available",
): ReservationView {
  if (!["available", "sold", "traded"].includes(outcome)) throw new ValidationError("Invalid outcome");
  return tx(() => {
    const r = load(reservationId);
    if (r.vendor_id !== userId) throw new NotAllowedError("Only the vendor can complete a reservation");
    if (r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be completed`);
    assertLoose([r.show_card_id], true);
    setReservationStatus(reservationId, "completed");
    getDb().prepare("UPDATE reservations SET outcome = ? WHERE id = ?").run(outcome, reservationId);
    if (outcome === "available") {
      release(r.show_card_id);
      backAtTable(r.show_card_id); // they came by, so the vendor is there
    } else {
      // This reservation is the buyer; any other hold on the card is declined.
      applyShowCardStatus(r.show_card_id, outcome, { exceptReservationId: reservationId, confirmedTo: "declined" });
    }
    settleLoops([r.card_id]);
    return load(reservationId);
  });
}

/** Requester only. pending | confirmed -> cancelled. Cancelling a confirmed hold releases the card if nobody else holds it. */
export function cancelReservation(userId: number, reservationId: number): ReservationView {
  return tx(() => {
    const r = load(reservationId);
    if (r.requester_id !== userId) throw new NotAllowedError("Only the person who made a reservation can cancel it");
    if (r.status !== "pending" && r.status !== "confirmed") throw new ValidationError(`A ${r.status} reservation cannot be cancelled`);
    if (r.status === "confirmed") assertLoose([r.show_card_id]);
    setReservationStatus(reservationId, "cancelled");
    if (r.status === "confirmed") release(r.show_card_id);
    settleLoops([r.card_id]);
    return load(reservationId);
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

/** Reservations on my cards (I am the vendor). */
export function listForVendor(userId: number, filters: ReservationFilters = {}): ReservationView[] {
  const { where, params } = listWhere("sv.user_id", userId, filters);
  return getDb().prepare(`${VIEW_SELECT} WHERE ${where} ${VIEW_ORDER}`).all(...params) as ReservationView[];
}

/** Reservations I made. */
export function listForRequester(userId: number, filters: ReservationFilters = {}): ReservationView[] {
  const { where, params } = listWhere("r.requester_id", userId, filters);
  return getDb().prepare(`${VIEW_SELECT} WHERE ${where} ${VIEW_ORDER}`).all(...params) as ReservationView[];
}

/** My open (pending or confirmed) reservation on a show card, if any: lets the card page show "You reserved this". */
export function getMyOpenReservation(userId: number, showCardId: number): Reservation | null {
  return (
    (getDb()
      .prepare("SELECT * FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status IN ('pending', 'confirmed')")
      .get(showCardId, userId) as Reservation | undefined) ?? null
  );
}

/** How many reservations are waiting for my answer as a vendor (nav badge). */
export function pendingCountForVendor(userId: number): number {
  // On every page for as long as somebody is signed in.
  return kept<{ n: number }>(
    `SELECT COUNT(*) AS n FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id
     JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND r.status = 'pending'`,
    userId,
  )[0].n;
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

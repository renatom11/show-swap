// Keeps lots and the groups splitting them true. settleLoops (./loop-settle) passes on every change to a card's status, holds or
// place, and leaving.ts calls in before cards leave a case. A group ends all at once or not at all: its holds are released, and
// everybody who is counting on it hears why, in one transaction. Nothing here may run at import time.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { CardLocation, ReservationStatus, Show, ShowCardStatus } from "@/lib/types";
import { asLot, lotAtWork } from "./lot-guard";
import { notify } from "./notifications";
import { anyApart } from "./standing";
import { declineReservation } from "./reservations";
import { applyShowCardStatus, chunks, cleanIds, nowIso, placeholders, tx } from "./util";

export interface LotRow {
  id: number; show_vendor_id: number; name: string; note: string; status: "standing" | "sold" | "off"; looked_at: string; created_at: string; updated_at: string;
  /** Joined. */
  vendor_id: number; vendor_name: string; booth: string; show_id: number;
}
export type SplitStatus = "asking" | "agreed" | "held" | "done" | "off";
/** person: somebody said no or left. vendor: they could not hold it. lot: it was sold, changed or broken up. expired: time ran out. */
export type SplitEnd = "" | "person" | "vendor" | "lot" | "expired";
export interface SplitRow {
  id: number; lot_id: number; size: number; status: SplitStatus; ended: SplitEnd; ended_text: string;
  meet_day: string; meet_minute: number | null; expires_at: string; created_at: string; updated_at: string;
}
export interface SplitPerson { user_id: number; name: string; wanted: number[]; answer: "" | "yes" | "no" }
export interface LotCardRow {
  id: number; show_card_id: number | null; title: string; card_id: number | null; status: ShowCardStatus | null; location: CardLocation | null; packed: number;
}
export interface SplitCardRow { lot_card_id: number; user_id: number | null; reservation_id: number | null; hold: ReservationStatus | null }

const LOT = `SELECT l.*, sv.user_id AS vendor_id, u.name AS vendor_name, sv.booth AS booth, sv.show_id AS show_id
  FROM lots l JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN users u ON u.id = sv.user_id`;
export function lotById(lotId: number): LotRow | undefined {
  return getDb().prepare(`${LOT} WHERE l.id = ?`).get(lotId) as LotRow | undefined;
}
export function lotsWhere(sql: string, ...params: (number | string)[]): LotRow[] {
  return getDb().prepare(`${LOT} WHERE ${sql} ORDER BY l.id`).all(...params) as LotRow[];
}
export const showOfLot = (lot: Pick<LotRow, "show_id">) => getDb().prepare("SELECT * FROM shows WHERE id = ?").get(lot.show_id) as Show;
export const lotHref = (show: Pick<Show, "slug">, lotId: number) => `/shows/${show.slug}/lots/${lotId}`;

export function lotCards(lotId: number): LotCardRow[] {
  return getDb()
    .prepare(
      `SELECT lc.id, lc.show_card_id, lc.title, sc.card_id AS card_id, sc.status AS status, sc.location AS location,
              EXISTS (SELECT 1 FROM pack_marks m JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
                      WHERE m.show_card_id = sc.id AND m.back_day >= s.ends_on) AS packed
       FROM lot_cards lc LEFT JOIN show_cards sc ON sc.id = lc.show_card_id WHERE lc.lot_id = ? ORDER BY lc.id`,
    )
    .all(lotId) as LotCardRow[];
}
export function openSplit(lotId: number): SplitRow | undefined {
  return getDb().prepare("SELECT * FROM lot_splits WHERE lot_id = ? AND status IN ('asking','agreed','held')").get(lotId) as SplitRow | undefined;
}
export function splitPeople(splitId: number): SplitPerson[] {
  const rows = getDb()
    .prepare("SELECT p.user_id, u.name AS name, p.wanted, p.answer FROM lot_split_people p JOIN users u ON u.id = p.user_id WHERE p.split_id = ? ORDER BY p.user_id")
    .all(splitId) as (Omit<SplitPerson, "wanted"> & { wanted: string })[];
  return rows.map((r) => ({ ...r, wanted: JSON.parse(r.wanted) as number[] }));
}
export function splitCards(splitId: number): SplitCardRow[] {
  return getDb()
    .prepare(
      `SELECT c.lot_card_id, c.user_id, c.reservation_id, r.status AS hold FROM lot_split_cards c LEFT JOIN reservations r ON r.id = c.reservation_id
       WHERE c.split_id = ? ORDER BY c.lot_card_id`,
    )
    .all(splitId) as SplitCardRow[];
}

/** They would take these cards of the lot, and are told when somebody turns up for the rest. */
export function setSeeker(lotId: number, userId: number, lotCardIds: readonly number[]): void {
  const db = getDb();
  dropSeeker(lotId, userId);
  if (!lotCardIds.length) return;
  db.prepare("INSERT INTO lot_seekers (lot_id, user_id, created_at) VALUES (?, ?, ?)").run(lotId, userId, nowIso());
  db.prepare("INSERT INTO lot_seeker_cards (lot_card_id, user_id) SELECT id, ? FROM lot_cards WHERE lot_id = ? AND id IN (SELECT value FROM json_each(?))").run(userId, lotId, JSON.stringify(lotCardIds));
}
export function dropSeeker(lotId: number, userId: number): void {
  const db = getDb();
  db.prepare("DELETE FROM lot_seeker_cards WHERE user_id = ? AND lot_card_id IN (SELECT id FROM lot_cards WHERE lot_id = ?)").run(userId, lotId);
  db.prepare("DELETE FROM lot_seekers WHERE user_id = ? AND lot_id = ?").run(userId, lotId);
}

const WAITS = " ShowSwap keeps looking for people to split it with you, and tells you.";

/**
 * End a group that has not finished: the holds it made are released and everybody waiting on it is told `why`, which follows
 * "The split of “…” at <show> is off: ". Whoever had said yes goes on waiting for other people while the lot stands. `actor` did it
 * and knows. Run it inside a transaction.
 */
export function endSplit(lot: LotRow, split: SplitRow, ended: Exclude<SplitEnd, "">, why: string, { actor = 0, href = "" } = {}): void {
  const db = getDb();
  // First, so that releasing the holds below finds nothing left to end.
  const n = db
    .prepare("UPDATE lot_splits SET status = 'off', ended = ?, ended_text = ?, updated_at = ? WHERE id = ? AND status IN ('asking','agreed','held')")
    .run(ended, why, nowIso(), split.id).changes;
  if (!n) return;
  db.prepare("DELETE FROM lot_swaps WHERE split_id = ?").run(split.id);
  if (split.status === "held") {
    const cards = new Map(lotCards(lot.id).map((c) => [c.id, c]));
    asLot(() => {
      for (const c of splitCards(split.id)) {
        const card = cards.get(c.lot_card_id);
        if (c.reservation_id !== null && c.hold === "confirmed") declineReservation(lot.vendor_id, c.reservation_id, true);
        else if (c.user_id === null && card?.show_card_id && card.status === "reserved") applyShowCardStatus(card.show_card_id, "available");
      }
    });
  }
  const show = showOfLot(lot);
  const link = href || lotHref(show, lot.id);
  const stands = lot.status === "standing";
  const past = showPhase(show) === "past"; // nobody is waiting then
  db.prepare("UPDATE lots SET looked_at = '' WHERE id = ?").run(lot.id);
  for (const p of splitPeople(split.id)) {
    // Everybody else goes on waiting. Somebody the vendor turned down is not asked again by itself.
    const waits = stands && p.answer === "yes" && ended !== "vendor" && p.user_id !== actor;
    if (waits) setSeeker(lot.id, p.user_id, p.wanted);
    if (p.user_id === actor || past) continue;
    const text = `The split of “${lot.name}” at ${show.name} is off: ${why}.${waits ? WAITS : ""}`;
    // They were only asked. The question is answered by the same line changing, not by one more alert.
    notify(p.user_id, { kind: "lot", text, href: link, dedupeKey: p.answer === "yes" ? `lot:${split.id}:off` : `lot:${split.id}:ask` });
  }
  if (split.status !== "asking" && lot.vendor_id !== actor && ended !== "lot" && !past) {
    notify(lot.vendor_id, { kind: "lot", dedupeKey: `lot:${split.id}:off`, href: link, text: `The group for your lot “${lot.name}” at ${show.name} is off: ${why}. Nothing in it is held any more. The lot still stands.` });
  }
}

/** The lot is no more: broken up, or down to one card. People who were waiting for a partner hear what that means for them. */
export function closeLot(lot: LotRow, status: "sold" | "off", why: string, href = ""): void {
  const db = getDb();
  if (!db.prepare("UPDATE lots SET status = ?, updated_at = ? WHERE id = ? AND status = 'standing'").run(status, nowIso(), lot.id).changes) return;
  const show = showOfLot(lot);
  const waiting = db.prepare("SELECT user_id AS id FROM lot_seekers WHERE lot_id = ?").all(lot.id) as { id: number }[];
  for (const w of waiting) {
    if (showPhase(show) !== "past") notify(w.id, { kind: "lot", dedupeKey: `lot:over:${lot.id}`, href: href || lotHref(show, lot.id), text: `“${lot.name}” at ${show.name} ${why}` });
    dropSeeker(lot.id, w.id);
  }
}

/** These cards are no longer part of the lot. Two cards are still a lot; one is a card. */
function takeOut(lot: LotRow, gone: readonly LotCardRow[], why: string, opts: { actor?: number; href?: string } = {}): void {
  const db = getDb();
  const split = openSplit(lot.id);
  const left = lotCards(lot.id).length - gone.length;
  const over = left < 2 ? { ...lot, status: "off" as const } : lot;
  if (split) endSplit(over, split, "lot", why, opts);
  for (const c of gone) db.prepare("DELETE FROM lot_cards WHERE id = ?").run(c.id);
  db.prepare("DELETE FROM lot_seekers WHERE lot_id = ? AND NOT EXISTS (SELECT 1 FROM lot_seeker_cards k JOIN lot_cards c ON c.id = k.lot_card_id WHERE c.lot_id = lot_seekers.lot_id AND k.user_id = lot_seekers.user_id)").run(lot.id);
  db.prepare("UPDATE lots SET updated_at = ?, looked_at = '' WHERE id = ?").run(nowIso(), lot.id);
  if (left < 2) closeLot(lot, "off", left ? "is not a lot any more: only one card of it is left. You can ask about that one by itself." : "is no longer there.", opts.href);
}
export function takeOutOf(lot: LotRow, gone: readonly LotCardRow[], actor: number): void {
  takeOut(lot, gone, `${gone.length === 1 ? `${gone[0].title} was` : `${gone.length} cards were`} taken out of the lot`, { actor });
}

/** Does this group still stand? Ends it if not. */
function settleSplit(lot: LotRow, split: SplitRow, cards: readonly LotCardRow[], at?: Clock): void {
  const past = showPhase(showOfLot(lot), at) === "past";
  // After the show a held lot stays, so that the vendor can still say it was sold to them.
  if (past && split.status === "held") return;
  if (past) return endSplit(lot, split, "expired", "the show is over");
  const people = splitPeople(split.id).map((p) => p.user_id);
  if (people.length !== split.size) return endSplit(lot, split, "person", "somebody in it is no longer on ShowSwap");
  // Somebody is paused, or two of them do not deal with each other. In the words for anybody who says no.
  if (split.status !== "held" && anyApart([...people, lot.vendor_id])) return endSplit(lot, split, "person", "somebody cannot make it");
  const away = cards.find((c) => c.location === "off_site" && !(split.status === "held" && c.packed));
  if (away) return endSplit(lot, split, "lot", `${away.title} is not at the show`);
  if (split.status === "held") {
    const by = new Map(cards.map((c) => [c.id, c]));
    const loose = splitCards(split.id).find((c) => (c.user_id === null ? by.get(c.lot_card_id)?.status !== "reserved" : c.hold !== "confirmed"));
    if (loose) return endSplit(lot, split, "lot", `${by.get(loose.lot_card_id)?.title ?? "a card"} is no longer held for the group`);
    return;
  }
  const held = cards.find((c) => c.status !== "available");
  if (held) return endSplit(lot, split, "lot", `${held.title} is held for somebody else`);
  const now = at instanceof Date ? at.toISOString() : at && at.length > 10 ? at : nowIso();
  if (split.status === "asking" && split.expires_at <= now) endSplit(lot, split, "expired", "not everybody answered in time");
}

/** Make one lot agree with what became of its cards. Run it inside a transaction. */
export function settleLot(lot: LotRow, at?: Clock): void {
  if (lot.status !== "standing") return;
  const cards = lotCards(lot.id);
  const gone = cards.filter((c) => c.show_card_id === null || c.status === "sold" || c.status === "traded");
  if (gone.length || cards.length < 2) {
    const [c] = gone;
    return takeOut(lot, gone, c ? (c.show_card_id === null ? `${c.title} is no longer in the case` : `${c.title} has been ${c.status}`) : "there is only one card left in it");
  }
  const split = openSplit(lot.id);
  if (split) settleSplit(lot, split, cards, at);
}

function settleAll(lots: readonly LotRow[], at?: Clock): void {
  for (const l of lots) {
    try {
      tx(() => settleLot(l, at));
    } catch (err) {
      // Selling a card must work whatever happens here. The lot is looked at again the next time anybody opens the show.
      console.error("lot could not be settled", err);
    }
  }
}
/** Something happened to these cards (collection ids). Never throws. */
export function settleLots(cardIds: readonly number[]): void {
  if (lotAtWork()) return;
  for (const ids of chunks(cleanIds(cardIds))) {
    settleAll(lotsWhere(`l.status = 'standing' AND l.id IN (SELECT lc.lot_id FROM lot_cards lc JOIN show_cards sc ON sc.id = lc.show_card_id WHERE sc.card_id IN (${placeholders(ids.length)}))`, ...ids));
  }
}
/** The same for a whole show, on reading: this is what notices that time is up. */
export function settleLotsAt(showId: number, at?: Clock): void {
  // Only a lot with a group, or one that lost a card without anybody saying so, has anything to settle.
  settleAll(lotsWhere(
    `l.status = 'standing' AND sv.show_id = ? AND (EXISTS (SELECT 1 FROM lot_splits s WHERE s.lot_id = l.id AND s.status IN ('asking','agreed','held'))
       OR (SELECT COUNT(sc.id) FROM lot_cards lc LEFT JOIN show_cards sc ON sc.id = lc.show_card_id AND sc.status NOT IN ('sold','traded') WHERE lc.lot_id = l.id) < 2
       OR EXISTS (SELECT 1 FROM lot_cards lc LEFT JOIN show_cards sc ON sc.id = lc.show_card_id WHERE lc.lot_id = l.id AND (sc.id IS NULL OR sc.status IN ('sold','traded'))))`, showId), at);
}

/** These entries are about to be deleted. `vendorToo`: so is the vendor's place at the show, and their lots with it. */
export function leavingLots(showCardIds: readonly number[], vendorToo: boolean): void {
  const going = new Set(showCardIds);
  const lots = lotsWhere("l.id IN (SELECT lot_id FROM lot_cards WHERE show_card_id IN (SELECT value FROM json_each(?)))", JSON.stringify(showCardIds));
  for (const lot of lots) {
    const show = showOfLot(lot);
    const href = vendorToo ? `/shows/${show.slug}` : "";
    const gone = lotCards(lot.id).filter((c) => c.show_card_id !== null && going.has(c.show_card_id));
    if (lot.status === "standing") takeOut(lot, gone, vendorToo ? `${lot.vendor_name} is no longer at the show` : gone.length === 1 ? `${gone[0].title} is no longer in the case` : `${gone.length} of its cards are no longer in the case`, { href });
    if (vendorToo) getDb().prepare("UPDATE notifications SET href = ? WHERE href = ?").run(href, lotHref(show, lot.id));
  }
}

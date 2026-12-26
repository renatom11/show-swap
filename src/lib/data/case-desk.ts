// What a vendor's own pages ask about one case again and again: the holds and the visits people asked for, and the vendor's own ticks. The
// tables behind them say which card and not whose, so asking them costs a row or two for every card in the case. They are kept like the lists
// of the cases (./sheets), each until something is written for a card of that case.
import { getDb, kept, keptWork } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import type { CardLocation } from "@/lib/types";
import type { BringRequest } from "./bring";
import type { ReservationView } from "./reservations";
import { compareNocase, listedIn } from "./sheets";

export const HOLD_VIEW = `
  SELECT r.*, 0 AS want_id, 0 AS want_took, '' AS want_also, c.id AS card_id, c.name AS name, c.category AS category, c.set_name AS set_name, c.card_number AS card_number,
         c.year AS year, c.variant AS variant, c.condition AS condition, c.grader AS grader, c.grade AS grade,
         c.image_url AS image_url, c.intent AS intent,
         sc.location AS location, sc.status AS show_card_status,
         s.id AS show_id, s.slug AS show_slug, s.name AS show_name, s.starts_on, s.ends_on, s.timezone,
         sv.id AS show_vendor_id, ${CARD_BOOTH} AS booth, sc.at_table, v.id AS vendor_id, v.name AS vendor_name, q.name AS requester_name, CASE WHEN s.organizer_id = r.requester_id THEN 1 ELSE 0 END AS requester_runs, CASE WHEN s.organizer_id = v.id THEN 1 ELSE 0 END AS vendor_runs,
         (SELECT w.booth FROM show_vendors w WHERE w.show_id = sv.show_id AND w.user_id = r.requester_id AND w.removed_at = '') AS requester_booth
  FROM reservations r
  JOIN show_cards sc ON sc.id = r.show_card_id
  JOIN show_vendors sv ON sv.id = sc.show_vendor_id
  JOIN shows s ON s.id = sv.show_id
  JOIN cards c ON c.id = sc.card_id
  JOIN users v ON v.id = sv.user_id
  JOIN users q ON q.id = r.requester_id`;

const WORTH = { worth: 100 };
/** For what says nothing about a card but which one: a sale, a new card or a name written anew changes nothing in it. A card that left the case is no such change. */
const same = <T,>() => ({ ...WORTH, patch: (had: T): T => had });
const asksScopes = (id: number) => [`asks ${id}`, `case ${id}`, `print ${id}`, "show_vendors", "shows", "users~"];

/** Every hold ever asked for in this case, oldest first. */
export function holdsIn(showVendorId: number): readonly ReservationView[] {
  return keptWork(`holds ${showVendorId}`, asksScopes(showVendorId), () => getDb().prepare(`${HOLD_VIEW} WHERE sc.show_vendor_id = ? ORDER BY r.id`).all(showVendorId) as ReservationView[], {
    ...WORTH,
    // Cards were put in, sold, moved or written on, and no hold was touched: a new card has none yet.
    patch: (had, { cards, entries }) => {
      const [c, e] = [new Set(cards), new Set(entries)], ids = had.filter((r) => c.has(r.card_id) || e.has(r.show_card_id)).map((r) => r.id);
      if (!ids.length) return had;
      const now = new Map((getDb().prepare(`${HOLD_VIEW} WHERE r.id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(ids)) as ReservationView[]).map((r) => [r.id, r]));
      return had.map((r) => now.get(r.id) ?? r);
    },
  });
}
/** People who want to see a card of this case, those still waiting for it: by when they come. */
export function visitsIn(showVendorId: number): readonly (BringRequest & { name: string })[] {
  return keptWork(`visits ${showVendorId}`, asksScopes(showVendorId), () => getDb().prepare(
    `SELECT b.*, u.name AS name FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN users u ON u.id = b.user_id
     WHERE sc.show_vendor_id = ? AND b.status IN ('waiting','coming','staying')
     ORDER BY CASE b.visit_day WHEN '' THEN '9' ELSE b.visit_day END, CASE b.visit_time WHEN '' THEN '9' ELSE b.visit_time END, b.id`,
  ).all(showVendorId) as (BringRequest & { name: string })[], same());
}

export interface PackMark { show_card_id: number; decision: "" | "packed" | "home"; back_day: string; prev_location: "" | CardLocation; marked_at: string; device: string; device_clock: number }
interface Ticks { packed: PackMark[]; called: { id: number; day: string }[] }
/** The vendor's ticks on the packing list, and which cards were put on last call for which day. */
export function ticksIn(showVendorId: number): Readonly<Ticks> {
  return keptWork(`ticks ${showVendorId}`, [`ticks ${showVendorId}`, `print ${showVendorId}`], () => ({
    packed: getDb().prepare("SELECT m.* FROM pack_marks m JOIN show_cards sc ON sc.id = m.show_card_id WHERE sc.show_vendor_id = ?").all(showVendorId) as PackMark[],
    called: getDb().prepare("SELECT l.show_card_id AS id, l.day AS day FROM last_calls l JOIN show_cards sc ON sc.id = l.show_card_id WHERE sc.show_vendor_id = ?").all(showVendorId) as Ticks["called"],
  }), same());
}

/** A card somebody owns, with what a search needs to know. */
export interface OwnCard { card_id: number; owner_id: number; quantity: number; grader: string; grade: string; text: string }
/** Everything in somebody's collection, by name. */
export function ownCards(userId: number): readonly OwnCard[] {
  type Named = OwnCard & { name: string };
  const read = (some: string, ...more: string[]) => getDb().prepare(
    `SELECT c.id AS card_id, c.owner_id AS owner_id, c.quantity AS quantity, c.grader AS grader, c.grade AS grade, t.text AS text, c.name AS name
     FROM cards c JOIN card_search t ON t.card_id = c.id WHERE ${some}c.owner_id = ? ORDER BY c.name COLLATE NOCASE, c.id`).all(...more, userId) as Named[];
  return keptWork<readonly Named[]>(`own cards ${userId}`, ["cards", "card_search"], () => read(""), {
    // Only the cards that were written, whoever has them: a collection has a thousand, and a vendor at a show buys one after another.
    patch: (had, { cards }) => {
      const ids = new Set(cards);
      if (!ids.size) return had;
      const now = read("c.id IN (SELECT value FROM json_each(?)) AND +", JSON.stringify(cards));
      return now.length || had.some((c) => ids.has(c.card_id)) ? [...had.filter((c) => !ids.has(c.card_id)), ...now].sort((a, b) => compareNocase(a.name, b.name) || a.card_id - b.card_id) : had;
    },
  });
}
/** Those of them that were not sold, traded or handed over, as far as anybody said. */
export function ownCardsLeft(userId: number): OwnCard[] {
  const cases = kept<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", userId);
  const went = new Set(cases.flatMap(({ id }) => listedIn(id, userId).filter((l) => l.status === "sold" || l.status === "traded").map((l) => l.card_id)));
  for (const { id } of getDb().prepare("SELECT k.card_id AS id FROM sales_kept k JOIN cards c ON c.id = k.card_id WHERE c.owner_id = ?").all(userId) as { id: number }[]) went.add(id);
  const handed = new Set((getDb().prepare("SELECT card_id AS id FROM handovers WHERE from_id = ? AND status = 'done' AND whole = 1").all(userId) as { id: number | null }[]).map((h) => h.id));
  return ownCards(userId).filter((c) => !(c.quantity <= 1 && went.has(c.card_id)) && !handed.has(c.card_id));
}

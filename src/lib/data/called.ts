// Which cards are on last call right now, and for whom each one is a real match. Everything else about the last call is in
// ./last-call. This part stands on its own so the walk and the packing list can ask without going through each other.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { slotLabel } from "@/lib/sets/checklist";
import { fitsPrinting } from "@/lib/sets/identify";
import type { Show, Want } from "@/lib/types";
import { doorsNow } from "./hours";
import { IN_LOT } from "./lot-guard";
import { builtSetsOf, type SetChase } from "./sets";
import { wantMatcher, type MatchableCard } from "./want-match";

/**
 * Somebody is counting on this card, so it is never on last call: asked for or held, in an agreed trade, or in an agreed
 * loop. Neither is a card that goes together with others in a lot (./lots). Asked at reading time, so a hold takes a card off by itself and a hold that falls through brings it back.
 */
export const SPOKEN_FOR = `(sc.status <> 'available'
  OR EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status IN ('pending','confirmed'))
  OR EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.show_card_id = sc.id AND t.status = 'accepted')
  OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops lo ON lo.id = g.loop_id WHERE g.show_card_id = sc.id AND lo.status = 'agreed')
  OR ${IN_LOT})`;

export interface CalledCard extends MatchableCard {
  show_card_id: number; show_vendor_id: number; card_id: number; called_at: string;
  variant: string; set_key: string; slot: string; total: number | null;
}

/** Every card on last call at this moment. None once the doors are closed: that is all the clearing up there is. */
export function calledCards(show: Show, at: Clock = new Date()): CalledCard[] {
  const doors = doorsNow(show, at);
  if (!doors || doors.state === "closed") return [];
  // CROSS JOIN: begin with the last calls, which are few, and not with every card at the show.
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS show_card_id, sc.show_vendor_id AS show_vendor_id, c.id AS card_id, l.called_at AS called_at, c.owner_id AS owner_id, c.grader AS grader,
              c.grade AS grade, c.variant AS variant, t.text AS text, k.set_key AS set_key, k.slot AS slot, k.total AS total
       FROM last_calls l CROSS JOIN show_cards sc ON sc.id = l.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
       JOIN card_search t ON t.card_id = c.id JOIN card_slots k ON k.card_id = c.id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND (l.day = ? OR ? = 1) AND sc.location <> 'off_site' AND c.intent <> 'pc' AND NOT ${SPOKEN_FOR}
         AND NOT EXISTS (SELECT 1 FROM pack_marks m WHERE m.show_card_id = sc.id AND m.back_day = ?)
       ORDER BY l.called_at, sc.id`,
    )
    .all(show.id, doors.day, Number(doors.demo), doors.day) as CalledCard[];
  if (!doors.demo) return rows;
  // The demo's cards are called afresh every morning, so somebody who went round it yesterday finds it as new.
  const morning = new Date((at instanceof Date ? at.getTime() : Date.parse(at)) - doors.now * 60_000).toISOString();
  return rows.map((r) => (r.called_at < morning ? { ...r, called_at: morning } : r));
}

/** For the public case and card page: just which cards. */
export function calledIds(show: Show, at?: Clock): Set<number> {
  return new Set(calledCards(show, at).map((c) => c.show_card_id));
}

/** For packing up: what this vendor had on last call today, or on the last day once the show is over. The doors do not matter. */
export function calledThatDay(show: Show, showVendorId: number, at: Clock = new Date()): Set<number> {
  const demo = doorsNow(show, at)?.demo ? 1 : 0;
  const day = showPhase(show, at) === "past" ? show.ends_on : showToday(show.timezone, at);
  const rows = getDb()
    .prepare("SELECT l.show_card_id AS id FROM last_calls l JOIN show_cards sc ON sc.id = l.show_card_id WHERE sc.show_vendor_id = ? AND (l.day = ? OR ? = 1)")
    .all(showVendorId, day, demo) as { id: number }[];
  return new Set(rows.map((r) => r.id));
}

/** Why a card on last call is one for this person, strongest first. */
export type MatchKind = "want" | "set" | "saved" | "looked";
export const MATCH_ORDER: readonly MatchKind[] = ["want", "set", "saved", "looked"];
export interface CalledMatch { show_card_id: number; kind: MatchKind; /** To the person themselves. */ why: string; called_at: string }

/** Person -> their matches among these cards. Never their own cards, nor what they have been to see since it was called. */
export function matchCalled(show: Show, called: readonly CalledCard[], people: readonly number[]): Map<number, CalledMatch[]> {
  const out = new Map<number, CalledMatch[]>();
  if (!called.length || !people.length) return out;
  const db = getDb();
  const who = JSON.stringify(people);
  const ids = JSON.stringify(called.map((c) => c.show_card_id));
  const byId = new Map(called.map((c) => [c.show_card_id, c]));
  const found = new Map<number, Map<number, CalledMatch>>();
  const add = (user: number, c: CalledCard, kind: MatchKind, why: string) => {
    if (c.owner_id === user) return;
    const mine = found.get(user) ?? new Map<number, CalledMatch>();
    found.set(user, mine);
    const have = mine.get(c.show_card_id);
    if (!have || MATCH_ORDER.indexOf(kind) < MATCH_ORDER.indexOf(have.kind)) mine.set(c.show_card_id, { show_card_id: c.show_card_id, kind, why, called_at: c.called_at });
  };

  const find = wantMatcher(called);
  const wants = db
    .prepare("SELECT * FROM wants WHERE paused = 0 AND (show_id IS NULL OR show_id = ?) AND user_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC")
    .all(show.id, who) as Want[];
  for (const w of wants) for (const c of find(w)) add(w.user_id, c, "want", `You want “${w.query}”.`);

  const keys = [...new Set(called.map((c) => c.set_key).filter(Boolean))];
  const chases = keys.length
    ? (db
        .prepare("SELECT * FROM set_chases WHERE status = 'on' AND set_key IN (SELECT value FROM json_each(?)) AND user_id IN (SELECT value FROM json_each(?)) ORDER BY id")
        .all(JSON.stringify(keys), who) as SetChase[])
    : [];
  for (const set of builtSetsOf(chases)) {
    const missing = new Set(set.missing);
    for (const c of called) {
      // The rule of ./set-room: the right printing, and not the same number of another set.
      if (c.set_key !== set.key || !missing.has(c.slot) || !fitsPrinting(c.variant, set.printing)) continue;
      if (c.total !== null && set.total !== null && c.total !== set.total) continue;
      add(set.user_id, c, "set", `Fills #${slotLabel(c.slot)} in your ${set.name}.`);
    }
  }

  const marks = db
    .prepare("SELECT user_id, show_card_id, saved_at, done_at FROM walk_cards WHERE user_id IN (SELECT value FROM json_each(?)) AND show_card_id IN (SELECT value FROM json_each(?))")
    .all(who, ids) as { user_id: number; show_card_id: number; saved_at: string | null; done_at: string | null }[];
  for (const m of marks) if (m.saved_at) add(m.user_id, byId.get(m.show_card_id)!, "saved", "You saved it for your walk.");
  const looks = db
    .prepare("SELECT user_id, show_card_id FROM card_looks WHERE user_id IN (SELECT value FROM json_each(?)) AND show_card_id IN (SELECT value FROM json_each(?))")
    .all(who, ids) as { user_id: number; show_card_id: number }[];
  for (const l of looks) add(l.user_id, byId.get(l.show_card_id)!, "looked", "You had a look at it here.");

  for (const m of marks) if (m.done_at && m.done_at >= byId.get(m.show_card_id)!.called_at) found.get(m.user_id)?.delete(m.show_card_id);
  for (const [user, mine] of found) {
    if (mine.size) out.set(user, [...mine.values()].sort((a, b) => MATCH_ORDER.indexOf(a.kind) - MATCH_ORDER.indexOf(b.kind) || a.show_card_id - b.show_card_id));
  }
  return out;
}

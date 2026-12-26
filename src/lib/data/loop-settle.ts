// Keeps trade loops true: whether each card in a loop can still change hands, and what happens when one cannot.
// util.ts, reservations.ts, case.ts and cards.ts call settleLoops after every change that could matter, so a loop breaks the
// moment a card in it sells, wherever that was tapped. Nothing here may run at import time.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { CardLocation, Intent, ReservationStatus, Show, ShowCardStatus } from "@/lib/types";
import { lotReason, lotTag } from "./lot-guard";
import { settleLots } from "./lot-settle";
import { LEG_OPEN } from "./given-back";
import { forgetKey } from "./hold-news";
import { notApart, notKey } from "./news";
import { notify, rowKey } from "./notifications";
import { declineReservation } from "./reservations";
import { HOLDS_CARD, holdsToday, openToTrade, unavailableCollectionCards } from "./trades";
import { chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { anyApart } from "./standing";
import { shownSql } from "./part";
import { holdsAcross } from "./same-day";

export type LoopStatus = "open" | "agreed" | "done" | "off";
export type LoopEnd = "" | "declined" | "expired" | "card" | "cancelled";
export interface LoopRow {
  id: number; show_id: number; key: string; size: number; status: LoopStatus; ended: LoopEnd; ended_text: string;
  host_vendor_id: number | null; meet_day: string; meet_minute: number | null; expires_at: string; created_at: string; updated_at: string;
}
/** What people call it: two people swap, three go round. */
export const tradeName = (size: number) => (size === 2 ? "swap" : "three-way trade");
export interface LegRow {
  loop_id: number; pos: number; giver_id: number; receiver_id: number; card_id: number | null; from_case: number;
  show_card_id: number | null; reservation_id: number | null; made_hold: number; title: string; answer: "" | "yes" | "no"; says: "" | "yes" | "back" | "has" | "got"; got: "" | "yes" | "no"; got_at: string; wrong_at: string; back_at: string; back_says: "" | "yes" | "no"; back_says_at: string; /** 1: the receiver says that they gave it back, and the giver has not said yes (./given-back.ts). */ back_open: number; wrong_says: "" | "yes" | "no"; wrong_says_at: string; said_at: string; grader: string; cert_number: string;
  /** Joined, for a card from a case. */
  sc_status: ShowCardStatus | null; gone_at: string | null; cert_now: string | null; grader_now: string | null; location: CardLocation | null; hold_status: ReservationStatus | null;
  intent: Intent | null; quantity: number | null; aside: number | null; offered: number;
}

export function loopLegs(loopId: number): LegRow[] {
  return getDb()
    .prepare(
      `SELECT g.*, ${LEG_OPEN} AS back_open, sc.held AS aside, sc.status AS sc_status, sc.gone_at AS gone_at, c.cert_number AS cert_now, c.grader AS grader_now, sc.location AS location, r.status AS hold_status, c.intent AS intent, ${shownSql()} AS quantity,
              EXISTS (SELECT 1 FROM loop_offers o WHERE o.user_id = g.giver_id AND o.show_id = l.show_id AND o.card_id = g.card_id) AS offered
       FROM loop_legs g JOIN loops l ON l.id = g.loop_id
       LEFT JOIN show_cards sc ON sc.id = g.show_card_id
       LEFT JOIN reservations r ON r.id = g.reservation_id
       LEFT JOIN cards c ON c.id = g.card_id
       WHERE g.loop_id = ? ORDER BY g.pos`,
    )
    .all(loopId) as LegRow[];
}

export function showById(showId: number): Show {
  return getDb().prepare("SELECT * FROM shows WHERE id = ?").get(showId) as Show;
}

/** The vendor marked it traded on the reservations page for the very person who gets it in the loop. */
export const handedOver = (g: LegRow): boolean => g.from_case === 1 && g.sc_status === "traded" && g.hold_status === "completed";
/** Its giver says that it went: on the page of the loop, or as above. Nobody can say it for them. */
export const hasGone = (g: LegRow): boolean => g.says === "yes" || handedOver(g);
/** The question to everybody who has not said so, first in the line on every page (./news.ts). */
/** "Everyone is in": in the line on every page until they press OK, as "Trade agreed" is (./news.ts). */
export const loopOkKey = (l: LoopRow): string => `trade-ok:loop:${rowKey(l)}:show:${l.show_id}:`;
export const loopAskKey = (l: LoopRow): string => `trade-done:loop:${rowKey(l)}:show:${l.show_id}:`;

/** "Back in the box" on the last day (./pack.ts): off the public case, but still in the vendor's hands for what was agreed. */
const packedUp = (loop: LoopRow, g: LegRow): boolean =>
  getDb().prepare("SELECT 1 FROM pack_marks WHERE show_card_id = ? AND back_day >= ?").get(g.show_card_id, showById(loop.show_id).ends_on) !== undefined;

/** A single card that is sold, traded or held in another of its owner's cases (a show that is over does not hold anything). */
export const HELD_ELSEWHERE = `c.quantity <= 1 AND EXISTS (
  SELECT 1 FROM show_cards o JOIN show_vendors ov ON ov.id = o.show_vendor_id JOIN shows os ON os.id = ov.show_id
  WHERE o.card_id = c.id AND o.show_vendor_id <> sc.show_vendor_id AND (o.status IN ('sold','traded') OR ${HOLDS_CARD}))`;

/**
 * Why a card can no longer go round, in words that follow its name, or null when it can. A vendor's case is public, so what
 * happened to a card there may be said. What happened to an attendee's card is their business: nobody else is told.
 */
export function legProblem(loop: LoopRow, g: LegRow): string | null {
  const db = getDb();
  const agreed = loop.status === "agreed";
  const PRIVATE = "is no longer available";
  if (agreed && hasGone(g)) return null;
  if (g.card_id === null) return PRIVATE;
  if (g.from_case) {
    if (g.show_card_id === null) return "is no longer in the case";
    if (g.sc_status === "sold" || g.sc_status === "traded") return `has been ${g.sc_status}`;
    if (g.location === "off_site" && !(agreed && packedUp(loop, g))) return "is not at the show";
    if (!agreed && !openToTrade(g.intent!)) return "is no longer up for trade";
    const lot = agreed ? null : lotTag(g.show_card_id);
    if (lot) return lotReason(lot);
    const holders = (
      db.prepare("SELECT DISTINCT requester_id AS id FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").all(g.show_card_id) as { id: number }[]
    ).map((r) => r.id);
    // One hold is for one copy: somebody else's on another copy of the same line is no matter.
    if (holders.filter((id) => id !== g.receiver_id).length + ((g.quantity ?? 1) > 1 ? g.aside ?? 0 : 0) >= Math.max(1, g.quantity ?? 1) || (g.sc_status === "reserved" && !holders.length)) return "is now held for someone else";
    if (agreed && g.hold_status !== "confirmed") return "is no longer held for this trade";
    if (!agreed && db.prepare(`SELECT 1 FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND ${HELD_ELSEWHERE}`).get(g.show_card_id, holdsToday())) {
      return "is now held at another show";
    }
  } else if (!agreed && (!g.offered || g.intent === "pc")) return PRIVATE;
  // Once agreed, a hold the owner confirms elsewhere is theirs to sort out. It does not call this off.
  return unavailableCollectionCards([g.card_id], { exceptLoopId: loop.id, receiverId: g.receiver_id, ignoreHolds: agreed }).has(g.card_id) ? PRIVATE : null;
}

export function loopHref(show: Pick<Show, "slug">, loopId: number): string {
  return `/shows/${show.slug}/loops#loop-${loopId}`;
}

/**
 * End a loop that has not finished: the holds it made are released and everybody waiting on it is told `text`.
 * `actor` is the person who did it, who knows already. Run it inside a transaction.
 */
export function endLoop(loop: LoopRow, legs: readonly LegRow[], ended: Exclude<LoopEnd, "">, text: string, actor = 0): void {
  const db = getDb();
  // First, so that ending the holds below does not come back here.
  const n = db
    .prepare("UPDATE loops SET status = 'off', ended = ?, ended_text = ?, updated_at = ? WHERE id = ? AND status IN ('open','agreed')")
    .run(ended, text, nowIso(), loop.id).changes;
  if (!n) return;
  for (const g of legs) if (g.made_hold && g.reservation_id !== null && g.hold_status === "confirmed") declineReservation(g.giver_id, g.reservation_id, true);
  const href = loopHref(showById(loop.show_id), loop.id);
  for (const g of legs) {
    forgetKey(g.giver_id, loopAskKey(loop));
    forgetKey(g.giver_id, loopOkKey(loop));
    if (g.giver_id === actor) continue;
    // Somebody has said that you swapped, and this one says no.
    if (ended === "cancelled" && legs.some((x) => x.says === "yes")) {
      const show = showById(loop.show_id), who = db.prepare("SELECT name FROM users WHERE id = ?").get(actor) as { name: string };
      notify(g.giver_id, { kind: "loop", href, dedupeKey: notKey(`loop:${rowKey(loop)}`, loop.show_id, `denied:${actor}`), text: `${who.name} says you did not swap ${g.title} and the other cards of your ${tradeName(loop.size)} at ${show.name}. See what to do now.` });
    } else if (g.answer === "yes") {
      const free = loop.status !== "agreed" ? "" : !hasGone(g) ? ` Your ${g.title} is no longer promised.`
        : ` If you still have your ${g.title}, ${g.from_case ? "put it back on sale in your case" : "open it in My cards and tap “I still have it”"}.`;
      notify(g.giver_id, { kind: "loop", text: `${text}${free}`, href, dedupeKey: `loop:${rowKey(loop)}:off` });
    } else {
      // They were only asked. Their question is answered by the same line changing, not by one more alert.
      notify(g.giver_id, { kind: "loop", text, href, dedupeKey: `loop:${rowKey(loop)}:ask` });
    }
  }
}

/** Ends the loop if a card in it is gone or the time is up. Returns whether it still stands. */
export function settleLoop(loop: LoopRow, at?: Clock): boolean {
  if (loop.status !== "open" && loop.status !== "agreed") return false;
  const show = showById(loop.show_id);
  const legs = loopLegs(loop.id);
  const past = showPhase(show, at) === "past";
  // The last one said it with their own hold, on the page of holds.
  if (loop.status === "agreed" && legs.length === loop.size && legs.every(hasGone)) {
    getDb().prepare("UPDATE loops SET status = 'done', updated_at = ? WHERE id = ?").run(nowIso(), loop.id);
    notApart(legs.map((g) => g.giver_id), `loop:${rowKey(loop)}`);
    for (const g of legs) for (const key of [loopAskKey(loop), loopOkKey(loop)]) forgetKey(g.giver_id, key);
    return false;
  }
  // After the show an agreed loop stays, so that it can still be marked done.
  if (past && loop.status === "agreed") return true;
  if (legs.length !== loop.size) {
    endLoop(loop, legs, "card", `Your ${tradeName(loop.size)} at ${show.name} is off: somebody in it is no longer on ShowSwap.`);
    return false;
  }
  // Somebody in it is paused, or two of them do not deal with each other. In words that do not say so.
  if (loop.status === "open" && anyApart(legs.map((g) => g.giver_id))) {
    endLoop(loop, legs, "declined", `A ${tradeName(loop.size)} at ${show.name} did not come together. Nothing was held.`);
    return false;
  }
  for (const g of legs) {
    const why = legProblem(loop, g);
    if (!why) continue;
    endLoop(loop, legs, "card", `Your ${tradeName(loop.size)} at ${show.name} is off: ${g.title} ${why}.`);
    return false;
  }
  const now = at instanceof Date ? at.toISOString() : at && at.length > 10 ? at : nowIso();
  if (loop.status === "open" && (past || loop.expires_at <= now)) {
    endLoop(loop, legs, "expired", `A ${tradeName(loop.size)} at ${show.name} ran out of time before everyone answered. Nothing was held.`);
    return false;
  }
  return true;
}

function settleAll(loops: readonly LoopRow[]): void {
  for (const l of loops) {
    try {
      tx(() => settleLoop(l));
    } catch (err) {
      // Selling a card must work whatever happens here. The loop is looked at again the next time anybody opens it.
      console.error("trade loop could not be settled", err);
    }
  }
}

/** Something happened to these cards. Never throws. */
export function settleLoops(cardIds: readonly number[]): void {
  holdsAcross(cardIds);
  settleLots(cardIds); // lots and the groups splitting them live by the same events
  const found = new Map<number, LoopRow>();
  for (const ids of chunks(cleanIds(cardIds))) {
    const rows = getDb()
      .prepare(`SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE l.status IN ('open','agreed') AND g.card_id IN (${placeholders(ids.length)})`)
      .all(...ids) as LoopRow[];
    for (const r of rows) found.set(r.id, r);
  }
  settleAll([...found.values()]);
}
/** The same for every loop one person is in. */
export function settleLoopsOf(userId: number): void {
  settleAll(
    getDb().prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE l.status IN ('open','agreed') AND g.giver_id = ?").all(userId) as LoopRow[],
  );
}
/** The same for a whole show, on reading: this is what notices that the time is up. */
export function settleLoopsAt(showId: number): void {
  settleAll(getDb().prepare("SELECT * FROM loops WHERE show_id = ? AND status IN ('open','agreed')").all(showId) as LoopRow[]);
}

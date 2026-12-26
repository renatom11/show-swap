// "They have my card": an agreed trade was stopped by the other side, and one card had changed hands before that. Whoever stops first would
// otherwise leave the other one with nothing to show at the help desk. Between two it is trades.has_by, between three each says it of their own
// card (loop_legs.says = 'has'). It is said once per trade, until two days after the show; the other one hears it and can answer, and whoever
// said it takes it back when they have the card. Nothing is decided here, and nobody else reads it. Until then the card is not for sale: in a
// case it is on hold by hand, and in My cards it reads "Not with you" and cannot be promised (unavailableCollectionCards in ./trades).
// "This is not the card we agreed on" uses the same answers and the same panel (wrongOf), after a yes in place of a stop. It is the statement of
// whoever got the card, on a trade that stays what it is: no sale is undone, no card moves and none is taken off sale. A false slab is often
// noticed at home, so it can be said until WRONG_DAYS after the show. Between two it is read from the steps of the trade (answersOf in
// ./trades), between three from loop_legs.wrong_at. "It is settled" ends it at any time.
import { getDb } from "@/lib/db";
import { showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { asideOf, putAside, putOneAside } from "./copies";
import { applyShowCardStatus } from "./util";
import { shownSql } from "./part";

/** How it stands, for whoever is looking. */
export interface Out {
  /** They can say it: the quiet line under a trade that somebody else stopped. */
  ask: boolean;
  /** Somebody says it right now. */
  standing: boolean;
  /** The viewer says it of their own card. */
  mine: boolean;
  /** Somebody says it of the viewer, and what they have answered. Null: nobody does. */
  asked: "" | "yes" | "no" | null;
  /** Somebody has answered that they do not have it, or that it was the right card. */
  denied: boolean;
  /** Everybody who is asked has answered that it was another card. It stays so when somebody then says that you did not swap. */
  agreed?: boolean;
  /** Said once before: this is the last time they can say it. */
  last?: boolean;
  /** Nothing is open any more: whoever said it has left, and the answer is there. */
  over?: boolean;
}
export const NOT_OUT: Out = { ask: false, standing: false, mine: false, asked: null, denied: false };

export const CLAIM_DAYS = 2;
/** Two weekends: long enough to look at a slab at home, or to have it looked at. */
export const WRONG_DAYS = 14;
export const claimOpen = (show: Pick<Show, "ends_on" | "timezone"> | null, at?: Clock, days = CLAIM_DAYS): boolean =>
  show !== null && showToday(show.timezone, at) <= new Date(Date.parse(`${show.ends_on}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Whether somebody says that the card they got is another one, and what the other side has answered. */
export interface WrongSaid { on: boolean; answer: "" | "yes" | "no"; /** Whoever says it has deleted their account. */ left?: boolean }
/** `mine`: what the viewer says of the card they got. `ofMe`: what is said of the one that the viewer gave. */
export const wrongOf = (mine: WrongSaid, ofMe: WrongSaid, ask: boolean, others: readonly WrongSaid[] = []): Out => {
  const all = [mine, ofMe, ...others].filter((w) => w.on);
  return { ask: ask && !mine.on, standing: all.length > 0, mine: mine.on, asked: ofMe.on ? ofMe.answer : null, denied: all.some((w) => w.answer === "no"),
    ...(all.length > 0 && { agreed: all.every((w) => w.answer === "yes"), over: all.every((w) => w.left && w.answer) }) };
};

type Entry = { id: number; card_id: number; quantity: number; status: string; holds: number };
const entriesOf = (userId: number, cardIds: readonly number[]) => getDb().prepare(
  `SELECT sc.id AS id, c.id AS card_id, ${shownSql()} AS quantity, sc.status AS status, (SELECT COUNT(*) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') AS holds
   FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.owner_id = ? AND sc.lent = 0 AND sc.away = 0 AND c.id IN (SELECT value FROM json_each(?))`,
).all(userId, JSON.stringify(cardIds)) as Entry[];
/** Their own cards are with somebody else: nobody at their table can be promised them. Run it inside a transaction. */
export function offSale(userId: number, cardIds: readonly number[]): void {
  for (const e of entriesOf(userId, cardIds)) {
    if (e.status !== "available") continue;
    if (e.quantity > 1) putOneAside(e.id, { id: e.card_id, quantity: e.quantity });
    else applyShowCardStatus(e.id, "reserved");
  }
}
/** They have them again. A card that was sold, or that somebody has on hold since, stays as it is. */
export function onSaleAgain(userId: number, cardIds: readonly number[]): void {
  for (const e of entriesOf(userId, cardIds)) {
    if (e.quantity > 1) { if (asideOf(e.id) > 0) putAside(e.id, { id: e.card_id, quantity: e.quantity }, asideOf(e.id) - 1); }
    else if (e.status === "reserved" && !e.holds) applyShowCardStatus(e.id, "available");
  }
}

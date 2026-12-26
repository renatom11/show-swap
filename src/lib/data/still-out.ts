// "They have my card": an agreed trade was stopped by the other side, and one card had changed hands before that. Whoever stops first would
// otherwise leave the other one with nothing to show at the help desk. Between two it is trades.has_by, between three each says it of their own
// card (loop_legs.says = 'has'). It is said once per trade, until two days after the show; the other one hears it and can answer, and whoever
// said it takes it back when they have the card. Nothing is decided here, and nobody else reads it. Until then the card is not for sale: in a
// case it is on hold by hand, and in My cards it reads "Not with you" and cannot be promised (unavailableCollectionCards in ./trades).
import { getDb } from "@/lib/db";
import { showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { asideOf, putAside, putOneAside } from "./copies";
import { applyShowCardStatus } from "./util";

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
  /** Somebody has answered that they do not have it. */
  denied: boolean;
}
export const NOT_OUT: Out = { ask: false, standing: false, mine: false, asked: null, denied: false };

export const CLAIM_DAYS = 2;
export const claimOpen = (show: Pick<Show, "ends_on" | "timezone"> | null, at?: Clock): boolean =>
  show !== null && showToday(show.timezone, at) <= new Date(Date.parse(`${show.ends_on}T00:00:00Z`) + CLAIM_DAYS * 86_400_000).toISOString().slice(0, 10);

type Entry = { id: number; card_id: number; quantity: number; status: string; holds: number };
const entriesOf = (userId: number, cardIds: readonly number[]) => getDb().prepare(
  `SELECT sc.id AS id, c.id AS card_id, c.quantity AS quantity, sc.status AS status, (SELECT COUNT(*) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') AS holds
   FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.owner_id = ? AND sc.lent = 0 AND c.id IN (SELECT value FROM json_each(?))`,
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

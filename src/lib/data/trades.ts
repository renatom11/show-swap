// Trade proposals: "my Typhlosion for your Charizard", sent inside a message thread.
// An attendee's collection stays private. The vendor sees the cards the attendee put into a proposal and nothing else,
// and only through the functions here, which check that the acting user is one of the two people in the trade.
// Accepting holds the vendor's cards with ordinary reservations (./reservations), and finishing marks them traded with
// the ordinary status functions: there is no second set of rules for either.
import { tookOne, wentAs } from "./copies";
import { forgetHold, forgetKey } from "./hold-news";
import { getDb, kept } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { aboutFees, notOrganizer } from "@/lib/look-alike";
import { noCards } from "@/lib/tables/none";
import type { Card, CardLocation, Show, ShowCardStatus, Thread, TradeStatus } from "@/lib/types";
import { assertOwnsCards } from "./cards";
import { getCase, getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { cardsShownTo, openTable } from "./handshake-shown";
import { askKey, cameKey, saidYes } from "./gave-away";
import { HANDED, handedOverIds } from "./handed";
import { closeSaid, lentNow } from "./lent-settle";
import { settleLoops } from "./loop-settle";
import { assertLoose, lotReason, lotTags } from "./lot-guard";
import { getOrCreateThread } from "./messages";
import { isNewTo } from "./strangers";
import { notify, rowKey } from "./notifications";
import { notApart } from "./news";
import {
  cancelReservation, completeReservation, confirmReservation, declineReservation, getMyOpenReservation, requestReservation,
} from "./reservations";
import { applyShowCardStatus, chunks, cleanIds, nowIso, placeholders, showTodaySql, tx } from "./util";
import { hushHold } from "./ring";
import { getShow } from "./shows";
import { NOT_OUT, WRONG_DAYS, claimOpen, offSale, wrongOf, type Out, type WrongSaid } from "./still-out";
import { ownerOf, returnsOf } from "./given-back";
import { getRegistration } from "./vendors";
import { postMessage } from "./message-post";
import { assertActive, assertReach, isGoneAccount, pauseOf, whyApart } from "./standing";

export const MAX_TRADE_CARDS = 20;
export const MAX_TRADE_NOTE = 500;

export type TradeSide = "attendee" | "vendor";
export type TradeCardFields = Pick<
  Card,
  "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"
>;
const CARD_FIELDS = [
  "name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "image_url",
] as const satisfies readonly (keyof TradeCardFields)[];

export type TradeCard = TradeCardFields & {
  /** Null once the owner deleted the card. */
  card_id: number | null;
  /** The entry in the vendor's case. Null for the attendee's cards, and once the vendor took the card out of the case. */
  show_card_id: number | null;
  /** Where the vendor's card is. Null for the attendee's cards. */
  location: CardLocation | null;
  /** Why the card can no longer be traded, in words that follow the card's name ("has been sold"). Null when it can. */
  gone: string | null;
  /** Vendor's cards. held: for this person, by a confirmed reservation. other: for someone else. done: already handed over. */
  hold: "held" | "other" | "done" | "none";
  /** In a counter-offer: this card was not in the version it answers. */
  added: boolean;
  /** Graded cards, once both have agreed: the number on the slab, "" when the owner gave none. Null: there is nothing to say, or not yet. */
  cert: string | null;
};

/** One version of a trade as seen by one of its two people. */
export interface TradeView {
  id: number;
  thread_id: number;
  status: TradeStatus;
  note: string;
  created_at: string;
  updated_at: string;
  show: Pick<Show, "id" | "slug" | "name"> | null;
  show_over: boolean;
  /** Beside a note about a fee: whoever wrote it does not run the show. */
  not?: string;
  booth: string;
  attendee_id: number;
  attendee_name: string;
  vendor_id: number;
  vendor_name: string;
  proposer_id: number;
  other_name: string;
  i_am_vendor: boolean;
  /** I sent this version, so the other side answers it. */
  i_proposed: boolean;
  /** The version this one answers, when it is a counter-offer. */
  parent_id: number | null;
  /** 1 for the first proposal, 2 for the first counter-offer, and so on. */
  version: number;
  /** What the viewer gives, and gets. */
  give: TradeCard[];
  get: TradeCard[];
  /** Names of cards in the previous version that are not in this one. */
  taken_out: string[];
  /** What the attendee says about the vendor's "Trade done". "no": it did not happen, and the trade is 'cancelled'. */
  says: "" | "yes" | "no";
  /** The attendee has added a card of this trade to theirs, which is a yes as well. */
  added: boolean;
  /** The other side called it done, and whoever looks has not said yet whether that is right. */
  unsaid: boolean;
  /** After that "no" the vendor has answered: it did happen. */
  stands: boolean;
  /** The two answers disagree right now: one says that they swapped the cards, the other that they did not. */
  split: boolean;
  /** The vendor has taken back the answer that the other person says no to. */
  back: boolean;
  /** While they disagree, and after the vendor has taken it back: each answer, oldest first. */
  answers: Said[];
  /** It was stopped, and somebody's card is with the other one. */
  out: Out;
  /** It took place, and somebody says that the card they got is not the one you agreed on. */
  wrong: Out;
  /** Whether cards of it were given back: what each one says, and what is asked (./given-back.ts). */
  gave: Gave;
  /** Both have their own cards again, and both have said so. */
  undone: boolean;
  /** The other one has deleted their account: no answer comes any more. */
  left: boolean;
  /** The viewer is the vendor, and so many of their cards still read "Traded" because of this trade. */
  still: number;
  /** Why it cannot be accepted as it stands. Only for pending trades. Safe to show to both people. */
  blocker: string | null;
}

export type { Out } from "./still-out";
/** "I gave it back" and "We both have our own again", for whoever is looking. Only the yes of the other one makes it so. */
export interface Gave {
  /** Somebody has said it, now or before. */
  any: boolean;
  /** Something is open. `over`: whoever is looking has said what they can, and the other one has left. */
  standing: boolean;
  over: boolean;
  /** What the viewer says, until the other one says yes. */
  mine: { kind: "gave" | "both"; no: boolean } | null;
  /** What the other one says, until the viewer says yes: do they have these cards of theirs again? None: they have them, and are asked about both sides. */
  asked: { kind: "gave" | "both"; no: boolean; cards: string[] } | null;
  /** The viewer's own cards, and those of the other one, that are not with them again. */
  out: { mine: string[]; theirs: string[] };
  /** Some of the viewer's, and of the other one's, are home. */
  home: { mine: boolean; theirs: boolean };
  can: { gave: boolean; both: boolean; own: boolean; settle: boolean };
}
const NOTHING_BACK: Gave = { any: false, standing: false, over: false, mine: null, asked: null, out: { mine: [], theirs: [] }, home: { mine: false, theirs: false }, can: { gave: false, both: false, own: false, settle: false } };
function gaveOf(t: TradeRow, viewer: number, wrong: Out): Gave {
  const r = returnsOf(t), other = t.attendee_id + t.vendor_id - viewer;
  if (t.status !== "completed" || (!r.any && !wrong.agreed && !wrong.standing)) return NOTHING_BACK;
  const left = isGoneAccount(other), of = (who: number, home: boolean) => r.lines.filter((l) => ownerOf(t, l.side) === who && l.home === home), mine = r.claims.get(viewer), theirs = r.claims.get(other), open = mine && mine.answer !== "yes", asked = theirs && theirs.answer !== "yes", may = r.any || !!wrong.agreed || left;
  return {
    any: r.any, standing: r.standing, over: left && !asked && !of(viewer, false).length || left && theirs?.answer === "no",
    mine: open ? { kind: mine.kind, no: mine.answer === "no" } : null,
    asked: asked ? { kind: theirs.kind, no: theirs.answer === "no", cards: of(viewer, false).filter((l) => theirs.kind === "both" || l.claimed).map((l) => l.name) } : null,
    out: { mine: of(viewer, false).map((l) => l.name), theirs: of(other, false).map((l) => l.name) }, home: { mine: of(viewer, true).length > 0, theirs: of(other, true).length > 0 },
    can: { gave: may && !open && of(other, false).length > 0, both: may && !left && !(open && mine.kind === "both") && !(theirs && asked && theirs.kind === "both"), own: left && of(viewer, false).length > 0, settle: !open && !asked && r.short.includes(viewer) },
  };
}
/** What somebody said about it. "back": they took their last answer back. "": they have not answered. */
export interface Said { name: string; said: "yes" | "no" | "back" | "agreed" | "stopped" | "has" | "has_it" | "has_not" | "got_back" | "wrong" | "wrong_yes" | "wrong_no" | "settled" | "gave_back" | "says_gave" | "both_back" | "have_again" | "not_again" | "claim_off" | "have_own" | ""; at: string; /** Whose card is with whom, or "it". */ what?: string }
const SAID_BY: Record<string, Said["said"]> = { completed: "yes", did: "yes", stands: "yes", swapped: "yes", did_not: "no", not_yet: "no", back: "back", unsay: "back", accepted: "agreed", cancelled: "stopped", has: "has", has_it: "has_it", has_not: "has_not", got_back: "got_back", wrong: "wrong", wrong_yes: "wrong_yes", wrong_no: "wrong_no", settled: "settled", gave_back: "gave_back", gave_all: "gave_back", both_back: "both_back", says_gave: "says_gave", says_both: "both_back", have_again: "have_again", not_again: "not_again", claim_off: "claim_off", have_own: "have_own" };

export interface TradeRow {
  id: number; thread_id: number; show_id: number | null; attendee_id: number; vendor_id: number; proposer_id: number;
  root_id: number | null; parent_id: number | null; note: string; status: TradeStatus; created_at: string; updated_at: string; says: "" | "yes" | "no"; has_by: number; has_at: string;
}
interface CardRow extends TradeCardFields {
  id: number; trade_id: number; side: TradeSide; card_id: number | null; show_card_id: number | null;
  reservation_id: number | null; made_hold: number; cert_number: string; cert_now: string | null; gone_at: string | null;
  location: CardLocation | null; show_card_status: ShowCardStatus | null;
  hold_status: string | null; held: number;
}

const isGone = (s: ShowCardStatus | null) => s === "sold" || s === "traded";

/** The trade if userId is one of its two people. Anyone else is told the same as for a trade that does not exist. */
export function loadTrade(userId: number, tradeId: number): TradeRow {
  const t = getDb().prepare("SELECT * FROM trades WHERE id = ?").get(tradeId) as TradeRow | undefined;
  if (!t || (t.attendee_id !== userId && t.vendor_id !== userId)) throw new NotFoundError("Trade not found");
  return t;
}

/** `held`: the attendee has a confirmed reservation on the vendor's card, from this trade or an earlier one. */
export function cardRows(trade: Pick<TradeRow, "id" | "attendee_id">): CardRow[] {
  return getDb()
    .prepare(
      `SELECT tc.*, sc.location AS location, sc.status AS show_card_status, sc.gone_at AS gone_at, r.status AS hold_status, c.cert_number AS cert_now,
              EXISTS (SELECT 1 FROM reservations h WHERE h.show_card_id = tc.show_card_id AND h.requester_id = ? AND h.status = 'confirmed') AS held
       FROM trade_cards tc
       LEFT JOIN show_cards sc ON sc.id = tc.show_card_id
       LEFT JOIN reservations r ON r.id = tc.reservation_id
       LEFT JOIN cards c ON c.id = tc.card_id
       WHERE tc.trade_id = ? ORDER BY tc.id`,
    )
    .all(trade.attendee_id, trade.id) as CardRow[];
}

/**
 * SQL: case entry `o` at show `os` keeps its card for somebody. A show that is over holds nothing. Binds holdsToday(): the day it is at each show,
 * because on a show's last evening it is already tomorrow in Greenwich.
 */
export const HOLDS_CARD = "(o.status = 'reserved' AND os.ends_on >= (SELECT value FROM json_each(?) WHERE key = os.timezone))";
export const holdsToday = (at?: Clock): string => showTodaySql(at).params[0];

/**
 * Which of these cards their owner no longer has to give, and why. A single copy is gone once it is sold or traded in
 * one of the owner's own cases, on hold there for somebody else, or promised in another agreed trade, or in one that only the vendor
 * has called done. A finished trade counts until the owner says that they have the card (cards.mine_at): by saving the entry in "My cards" or putting it back
 * on sale. An import or a bulk edit says no such thing.
 * `receiverId` is who would get the card: a hold of theirs is no obstacle. With `ignoreHolds` no hold is.
 */
export function unavailableCollectionCards(
  cardIds: readonly number[], { exceptTradeId = 0, exceptLoopId = 0, receiverId = 0, ignoreHolds = false } = {},
): Map<number, string> {
  const db = getDb();
  const out = new Map<number, string>();
  for (const ids of chunks(cardIds)) {
    const marks = placeholders(ids.length);
    const soldInCase = db
      .prepare(
        `SELECT DISTINCT sc.card_id AS id, sc.status AS status FROM show_cards sc JOIN cards c ON c.id = sc.card_id
         WHERE c.quantity <= 1 AND sc.status IN ('sold','traded') AND sc.card_id IN (SELECT value FROM json_each(?))
         UNION SELECT k.card_id, k.status FROM sales_kept k JOIN cards c ON c.id = k.card_id WHERE c.quantity <= 1 AND k.card_id IN (SELECT value FROM json_each(?))`,
      )
      .all(JSON.stringify(ids), JSON.stringify(ids)) as { id: number; status: string }[];
    for (const r of soldInCase) out.set(r.id, `has been ${r.status}`);
    const held = ignoreHolds ? [] : (db
      .prepare(
        `SELECT DISTINCT o.card_id AS id FROM show_cards o JOIN show_vendors ov ON ov.id = o.show_vendor_id JOIN shows os ON os.id = ov.show_id JOIN cards c ON c.id = o.card_id
         WHERE c.quantity <= 1 AND ${HOLDS_CARD} AND o.card_id IN (${marks})
           AND (EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = o.id AND r.status = 'confirmed' AND r.requester_id <> ?)
             OR NOT EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = o.id AND r.status = 'confirmed'))`,
      )
      .all(holdsToday(), ...ids, receiverId) as { id: number }[]);
    for (const r of held) if (!out.has(r.id)) out.set(r.id, "is held for someone else in your case");
    // A copy that was added to the other collection is counted out of the quantity already.
    const promised = db
      .prepare(
        `SELECT tc.card_id AS id, MAX(t.status = 'accepted' OR t.says = '') AS open FROM trade_cards tc
         JOIN trades t ON t.id = tc.trade_id JOIN cards c ON c.id = tc.card_id
         WHERE tc.side = 'attendee' AND t.id != ? AND tc.card_id IN (${marks})
           AND (t.status = 'accepted' OR (t.status = 'completed' AND c.mine_at < t.updated_at
             AND NOT EXISTS (SELECT 1 FROM handovers h WHERE h.deal = 't:' || tc.id AND h.status = 'done')))
         GROUP BY tc.card_id HAVING COUNT(*) >= MAX(c.quantity, 1)`,
      )
      .all(exceptTradeId, ...ids) as { id: number; open: number }[];
    for (const r of promised) out.set(r.id, r.open ? "is promised in another trade" : "has already been traded");
    // The same for trade loops (./loops). Only an attendee's own card: one from a case is held there.
    const looped = db
      .prepare(
        `SELECT g.card_id AS id, MAX(l.status = 'agreed') AS open FROM loop_legs g
         JOIN loops l ON l.id = g.loop_id JOIN cards c ON c.id = g.card_id
         WHERE g.from_case = 0 AND g.says = '' AND l.id != ? AND g.card_id IN (${marks}) -- says 'yes': it is marked traded, or they have it again
           AND (l.status = 'agreed' OR (l.status = 'done' AND c.mine_at < l.updated_at
             AND NOT EXISTS (SELECT 1 FROM handovers h WHERE h.deal = 'l:' || l.id || ':' || g.pos AND h.status = 'done')))
         GROUP BY g.card_id HAVING COUNT(*) >= MAX(c.quantity, 1)`,
      )
      .all(exceptLoopId, ...ids) as { id: number; open: number }[];
    for (const r of looped) out.set(r.id, r.open ? "is promised in a three-way trade" : "has already been traded");
    // They say that somebody else has it (./still-out). To that person they can still promise it.
    const away = db.prepare(
      `SELECT id FROM (SELECT tc.card_id AS id, c.quantity AS quantity FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id JOIN cards c ON c.id = tc.card_id
           WHERE t.has_by = c.owner_id AND c.mine_at < t.has_at AND t.attendee_id + t.vendor_id - t.has_by <> ? AND tc.card_id IN (SELECT value FROM json_each(?))
         UNION ALL SELECT g.card_id, c.quantity FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN cards c ON c.id = g.card_id
           WHERE g.says = 'has' AND l.status = 'off' AND c.mine_at < g.said_at AND g.receiver_id <> ? AND g.card_id IN (SELECT value FROM json_each(?))) GROUP BY id HAVING COUNT(*) >= MAX(quantity, 1)`,
    ).all(receiverId, JSON.stringify(ids), receiverId, JSON.stringify(ids)) as { id: number }[];
    for (const r of away) out.set(r.id, "is with somebody else, as you said. When you have it back, say so on that trade");
    // However many there are of it: which one is out is known to the two people only.
    for (const [id, r] of lentNow(ids)) out.set(id, r.owner_at ? "is still on hold for somebody in the case you gave it to. Its page in My cards says what you can do" : "is in somebody else’s case right now");
    for (const id of handedOverIds(ids)) out.set(id, "has already been handed over");
  }
  return out;
}

export interface Promised { /** How many copies. */ n: number; /** To whom. "": in a three-way trade. */ who: string; href: string; /** 1: "who" says that it changed hands, and they have not answered. */ asks: number; /** 1: they say themselves that "who" has it, after a trade that was stopped (./still-out). */ out?: number }
/** Their cards that are promised in an agreed trade right now, until they have said that the cards changed hands or it is called off. Only ever for them. */
export function promisedBy(userId: number): Map<number, Promised> {
  const rows = getDb().prepare(
    `SELECT tc.card_id AS id, u.name AS who, '/inbox/' || t.thread_id || '#trade-' || t.id AS href, t.status = 'completed' AS asks
     FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id JOIN users u ON u.id = t.attendee_id + t.vendor_id - @me LEFT JOIN cards c ON c.id = tc.card_id
     WHERE (t.attendee_id = @me OR t.vendor_id = @me) AND (t.status = 'accepted' OR t.status = 'completed' AND t.says = '' AND t.attendee_id = @me AND c.mine_at < t.updated_at) AND tc.side = CASE t.attendee_id WHEN @me THEN 'attendee' ELSE 'vendor' END AND tc.card_id IS NOT NULL
     UNION ALL SELECT g.card_id, COALESCE((SELECT o.name FROM loop_legs x JOIN users o ON o.id = x.giver_id WHERE x.loop_id = l.id AND x.says = 'yes' LIMIT 1), ''), '/shows/' || s.slug || '/loops#loop-' || l.id,
       EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.says = 'yes') FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id WHERE g.giver_id = @me AND g.says = '' AND l.status = 'agreed' AND g.card_id IS NOT NULL`,
  ).all({ me: userId }) as (Omit<Promised, "n"> & { id: number })[], out = new Map<number, Promised>();
  rows.push(...getDb().prepare(
    `SELECT c.id AS id, u.name AS who, '/inbox/' || t.thread_id || '#trade-' || t.id AS href, 0 AS asks, 1 AS out
     FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id JOIN cards c ON c.id = tc.card_id AND c.owner_id = t.has_by JOIN users u ON u.id = t.attendee_id + t.vendor_id - @me
     WHERE (t.attendee_id = @me OR t.vendor_id = @me) AND t.has_by = @me AND c.mine_at < t.has_at
     UNION ALL SELECT c.id, u.name, '/shows/' || s.slug || '/loops#loop-' || l.id, 0, 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id JOIN cards c ON c.id = g.card_id JOIN users u ON u.id = g.receiver_id
     WHERE g.giver_id = @me AND g.says = 'has' AND l.status = 'off' AND c.mine_at < g.said_at`,
  ).all({ me: userId }) as typeof rows);
  for (const { id, ...p } of rows) out.set(id, { n: (out.get(id)?.n ?? 0) + 1, ...p });
  return out;
}

/** What the vendor is told instead of the real reason: the attendee's other deals are not their business. */
const NOT_AVAILABLE = "is no longer available";
/** A card shown for a collector (./lent.ts): the vendor cannot promise it by themselves. */
const NOT_THEIRS = "is shown for a collector, so it is not part of a trade here. Ask about it in a message";

/** Why each row can no longer change hands, in words for this viewer: [row id -> reason]. */
function goneReasons(trade: TradeRow, rows: readonly CardRow[], viewerId: number): Map<number, string> {
  const out = new Map<number, string>();
  const lots = lotTags(rows.flatMap((r) => r.show_card_id ?? []));
  const collection = unavailableCollectionCards(rows.flatMap((r) => (r.side === "attendee" && r.card_id !== null ? [r.card_id] : [])), { exceptTradeId: trade.id, receiverId: trade.vendor_id });
  for (const r of rows) {
    if (r.side === "attendee") {
      const why = r.card_id === null ? "is no longer in the collection it came from" : collection.get(r.card_id);
      if (why) out.set(r.id, viewerId === trade.vendor_id ? NOT_AVAILABLE : why);
    } else if (r.show_card_id === null) out.set(r.id, "is no longer in the vendor’s case");
    else if (isGone(r.show_card_status)) out.set(r.id, `has been ${r.show_card_status}`);
    else if (lots.has(r.show_card_id)) out.set(r.id, lotReason(lots.get(r.show_card_id)!));
  }
  return out;
}

/** The vendor already closed this trade's hold as sold or traded, for example on the reservations page. */
const wentToThem = (r: CardRow) => r.side === "vendor" && isGone(r.show_card_status) && r.hold_status === "completed";
const heldForSomeoneElse = (r: CardRow) => r.side === "vendor" && r.show_card_status === "reserved" && !r.held;

function showOf(trade: Pick<TradeRow, "show_id">): Show | null {
  return trade.show_id === null ? null : ((getDb().prepare("SELECT * FROM shows WHERE id = ?").get(trade.show_id) as Show | undefined) ?? null);
}

/**
 * Why a pending trade cannot be accepted right now, or null. A vendor may accept while holding a card for someone else,
 * exactly as they may confirm two reservations on one card: it is their call. An attendee accepting a counter-offer
 * must not make that call for them.
 */
function blockerFor(trade: TradeRow, rows: readonly CardRow[], show: Show | null, viewerId: number, gone = goneReasons(trade, rows, viewerId)): string | null {
  if (!show || showPhase(show) === "past") return "This show has ended";
  const first = rows.find((r) => gone.has(r.id));
  if (first) return `${first.name} ${gone.get(first.id)}`;
  if (trade.proposer_id === trade.vendor_id) {
    const held = rows.find(heldForSomeoneElse);
    if (held) return `${held.name} is now held for someone else`;
  }
  return null;
}

/** The vendor's card of this line is in the attendee's cards: by the button on the trade, or by a code at the table. */
export const tookIt = (t: TradeRow, r: CardRow): boolean => r.side === "vendor" && r.card_id !== null && getDb()
  .prepare("SELECT 1 FROM handovers WHERE to_id = ? AND status = 'done' AND (deal = ? OR deal = '' AND card_id = ? AND done_at >= ?)").get(t.attendee_id, `t:${r.id}`, r.card_id, t.created_at) !== undefined;

/**
 * Do the two answers disagree? After the vendor's "Trade done" and a no, until the vendor takes theirs back. And after "We swapped the cards" and
 * the vendor's no, also when the vendor then stops the trade: until the other person takes it back or stops the trade. Of a trade that was only
 * stopped the answers stay readable too, and whoever did not stop it can say that the other one has their card (./still-out.ts).
 */
export function answersOf(t: TradeRow, viewer = 0): Pick<TradeView, "split" | "back" | "answers" | "out" | "wrong"> & Partial<Pick<TradeView, "gave" | "undone">> {
  // Somebody has said that you swapped, and nobody says no.
  const dealt = t.status === "completed" || (t.status === "accepted" && t.says === "yes");
  const rows = getDb().prepare(
    `SELECT tm.event AS event, m.sender_id AS who, m.created_at AS at, u.name AS name FROM trade_messages tm JOIN messages m ON m.id = tm.message_id JOIN users u ON u.id = m.sender_id
     WHERE tm.trade_id = ? AND tm.event IN ('accepted','completed','did','stands','swapped','did_not','not_yet','back','unsay','cancelled','has','has_it','has_not','got_back','wrong','wrong_yes','wrong_no','settled','gave_back','gave_all','both_back','says_gave','says_both','have_again','not_again','claim_off','have_own') ORDER BY tm.message_id`,
  ).all(t.id) as { event: string; who: number; at: string; name: string }[];
  if (dealt && !viewer) return { split: false, back: false, answers: [], out: NOT_OUT, wrong: NOT_OUT };
  const told = (r: (typeof rows)[number]): Said => {
    const got = namesOf(t, r.who === t.vendor_id ? "attendee" : "vendor");
    // The word before it, of the other one: that they gave it back, or that both have their own.
    const all = (who: number) => returnsOf(t).lines.every((l) => ownerOf(t, l.side) === who || l.home || l.claimed);
    const both = () => rows.slice(0, rows.indexOf(r)).findLast((x) => x.who !== r.who && x.event.startsWith("says_"))?.event === "says_both";
    const what = r.event === "wrong" ? wrongWhat(got) : /^gave/.test(r.event) ? `${r.event === "gave_back" ? "a card" : got.length > 1 ? "the cards" : "the card"} back` : r.event === "says_gave" ? (got.length > 1 ? (all(r.who) ? "the cards were given back" : "a card was given back") : `${nameList(got)} was given back`)
      : r.event === "have_again" ? (both() ? "you both have your own cards again" : "they have it again") : r.event === "not_again" ? (both() ? "you do not both have your own" : "they do not have it again") : "";
    return { name: r.name, said: SAID_BY[r.event], at: r.at, ...(what && { what }) };
  };
  if (t.status === "cancelled" && /^(?:both_back|have_again)$/.test(rows.at(-1)?.event ?? "")) return { split: false, back: false, answers: rows.filter((r) => r.event !== "accepted").slice(-10).map(told), out: NOT_OUT, wrong: NOT_OUT, undone: true };
  if (dealt) {
    const says = (who: number): WrongSaid => {
      const last = rows.findLastIndex((r) => r.who === who && (r.event === "wrong" || r.event === "settled")), on = rows[last]?.event === "wrong";
      return { on, left: on && isGoneAccount(who), answer: (on && rows.slice(last).findLast((r) => r.who !== who && /^wrong_/.test(r.event))?.event.slice(6) as WrongSaid["answer"]) || "" };
    };
    const other = t.attendee_id + t.vendor_id - viewer, mine = says(viewer), ofMe = says(other), got = namesOf(t, viewer === t.vendor_id ? "attendee" : "vendor").length > 0;
    const times = rows.filter((r) => r.event === "wrong" && r.who === viewer).length, back = returnsOf(t);
    const said = { ...wrongOf(mine, ofMe, got && !back.any && times < MOST_WRONG && claimOpen(showOf(t), undefined, WRONG_DAYS)), ...(times === MOST_WRONG - 1 && { last: true }) }, gave = gaveOf(t, viewer, said);
    // One page for both: it is open as long as either is.
    const wrong: Out = gave.standing ? { ...said, standing: true, over: gave.over && (!said.standing || !!said.over) } : said;
    if (!back.any && !rows.some((r) => r.event === "wrong")) return { split: false, back: false, answers: [], out: NOT_OUT, wrong };
    const answers = rows.filter((r) => r.event !== "accepted").slice(-10).map(told);
    for (const [who, w] of [[viewer, ofMe], [other, mine]] as const) if (w.on && !w.answer) answers.push({ name: nameById(who), said: "", at: "" });
    for (const who of [viewer, other]) if (back.claims.get(t.attendee_id + t.vendor_id - who)?.answer === "" && answers.at(-1)?.said !== "") answers.push({ name: nameById(who), said: "", at: "" });
    return { split: false, back: false, answers, out: NOT_OUT, wrong, gave };
  }
  if (t.status !== "cancelled" && t.status !== "accepted") return { split: false, back: false, answers: [], out: NOT_OUT, wrong: NOT_OUT };
  const back = t.says === "no" && rows.some((r) => r.event === "back"), off = t.status === "cancelled" && t.says !== "no", no = rows.findIndex((r) => r.event === "not_yet");
  const last = rows.findLast((r) => ["swapped", "not_yet", "unsay"].includes(r.event) || (r.event === "cancelled" && r.who === t.attendee_id))?.event;
  // Asked a second time, and stopped instead of answered: the vendor's no and their yes both stand.
  const split = t.says === "no" ? !back : last === "not_yet" || (off && last === "swapped" && no >= 0);
  const enough = no >= 0 && rows.slice(no).some((r) => r.event === "swapped"), stop = rows.findLast((r) => r.event === "cancelled"), standing = off && !split && t.has_by > 0;
  const said = standing ? rows.findLast((r) => r.event.startsWith("has"))?.event : "", answer = said === "has_it" ? "yes" : said === "has_not" ? "no" : "";
  const out: Out = !off ? NOT_OUT : {
    ask: viewer > 0 && !split && !enough && stop !== undefined && stop.who !== viewer && !rows.some((r) => r.event === "has") && claimOpen(showOf(t)),
    standing, mine: standing && t.has_by === viewer, asked: standing && t.has_by !== viewer ? answer : null, denied: answer === "no",
  };
  if (!split && !back && !off) return { split, back, answers: [], out, wrong: NOT_OUT };
  // They agreed before on what was wrong: a no after that does not make them disagree about it.
  const claimed = rows.findLast((r) => r.event === "wrong" || r.event === "settled"), wrong: Out = { ...NOT_OUT, agreed: claimed?.event === "wrong" && rows.findLast((r) => /^wrong_/.test(r.event) && r.at >= claimed.at)?.event === "wrong_yes" };
  const claim = rows.find((r) => r.event === "has"), n = claim ? (getDb().prepare("SELECT COUNT(*) AS n FROM trade_cards WHERE trade_id = ? AND side = ?").get(t.id, claim.who === t.vendor_id ? "vendor" : "attendee") as { n: number }).n : 0;
  const other = claim && (getDb().prepare("SELECT name FROM users WHERE id = ?").get(t.attendee_id + t.vendor_id - claim.who) as { name: string }).name;
  const answers = rows.filter((r) => r.event !== "accepted" || (off && !split)).slice(-10).map((r): Said => ({
    ...told(r), ...(r.event === "has" ? { what: `${other} has their ${n === 1 ? "card" : "cards"}` } : /^(?:has|got)/.test(r.event) && { what: n === 1 ? "it" : "them" }),
  }));
  if (standing && !answer) answers.push({ name: other!, said: "", at: "" });
  return { split, back, answers, out, wrong };
}
const nameById = (id: number) => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string }).name;
const namesOf = (t: TradeRow, side: TradeSide) => (getDb().prepare("SELECT name FROM trade_cards WHERE trade_id = ? AND side = ? ORDER BY id").all(t.id, side) as { name: string }[]).map((c) => c.name);
/** Said twice at most: once more when it was not settled after all. */
export const MOST_WRONG = 2;
export const wrongWhat = (got: readonly string[]): string => (got.length === 1 ? `${clip(got[0])} is not the card you agreed on` : "a card is not the one you agreed on");
/** The vendor's cards that this trade marked traded, and that still say so. One that went to somebody else since is not among them. */
export const stillTraded = (t: TradeRow, rows: readonly CardRow[]): CardRow[] => rows.filter((r) => r.side === "vendor" && r.show_card_id !== null && r.show_card_status === "traded" && (r.gone_at ?? "") <= t.updated_at);

export function toView(trade: TradeRow, userId: number): TradeView {
  const db = getDb();
  const rows = cardRows(trade);
  const show = showOf(trade);
  const gone = goneReasons(trade, rows, userId);
  const names = db
    .prepare("SELECT a.name AS attendee, v.name AS vendor FROM users a, users v WHERE a.id = ? AND v.id = ?")
    .get(trade.attendee_id, trade.vendor_id) as { attendee: string; vendor: string };
  const before = trade.parent_id === null ? [] : (db.prepare("SELECT side, card_id, name FROM trade_cards WHERE trade_id = ?").all(trade.parent_id) as Pick<CardRow, "side" | "card_id" | "name">[]);
  const same = (a: Pick<CardRow, "side" | "card_id" | "name">, b: typeof a) => a.side === b.side && a.card_id === b.card_id && a.name === b.name;
  const added = trade.status === "completed" && rows.some((r) => tookIt(trade, r));
  const version = trade.root_id === null ? 1 : 1 + (db.prepare("SELECT COUNT(*) AS n FROM trades WHERE id < ? AND (id = ? OR root_id = ?)").get(trade.id, trade.root_id, trade.root_id) as { n: number }).n;
  const iAmVendor = trade.vendor_id === userId;
  const open = trade.status === "pending" || trade.status === "accepted";
  // The numbers are for the two of them at the table, and for their record of it. One that was stopped keeps them: a card can have changed hands before.
  const said = answersOf(trade, userId), agreed = ["accepted", "completed", "cancelled"].includes(trade.status);
  const cards = (side: TradeSide): TradeCard[] =>
    rows.filter((r) => r.side === side).map((r) => ({
      ...(Object.fromEntries(CARD_FIELDS.map((f) => [f, r[f]])) as unknown as TradeCardFields),
      card_id: r.card_id,
      show_card_id: r.show_card_id,
      location: r.location,
      // Only while it still matters, and not for a card that already went to this person.
      gone: open && !wentToThem(r) ? (gone.get(r.id) ?? null) : null,
      hold: wentToThem(r) ? "done" : r.held ? "held" : heldForSomeoneElse(r) ? "other" : "none",
      added: trade.parent_id !== null && !before.some((b) => same(b, r)),
      cert: agreed && r.grader ? r.cert_number || r.cert_now || "" : null,
    }));
  return {
    id: trade.id, thread_id: trade.thread_id, status: trade.status, note: trade.note,
    created_at: trade.created_at, updated_at: trade.updated_at,
    show: show && { id: show.id, slug: show.slug, name: show.name },
    show_over: !show || showPhase(show) === "past",
    ...(show && trade.note && trade.proposer_id !== userId && ![userId, trade.proposer_id].includes(show.organizer_id) && aboutFees(trade.note) && { not: notOrganizer(show.name) }),
    booth: (show && getRegistration(trade.vendor_id, show.id)?.booth) || "",
    attendee_id: trade.attendee_id, attendee_name: names.attendee,
    vendor_id: trade.vendor_id, vendor_name: names.vendor,
    proposer_id: trade.proposer_id,
    other_name: iAmVendor ? names.attendee : names.vendor,
    i_am_vendor: iAmVendor,
    i_proposed: trade.proposer_id === userId,
    parent_id: trade.parent_id,
    version,
    give: cards(iAmVendor ? "vendor" : "attendee"),
    get: cards(iAmVendor ? "attendee" : "vendor"),
    taken_out: before.filter((b) => !rows.some((r) => same(b, r))).map((b) => b.name),
    says: trade.says,
    added,
    // Somebody has said since that a card was given back: that is asked instead.
    unsaid: said.gave?.standing ? false : iAmVendor ? trade.status === "accepted" && trade.says === "yes" : trade.status === "completed" && !trade.says && !added,
    stands: trade.says === "no" && db.prepare("SELECT 1 FROM trade_messages WHERE trade_id = ? AND event = 'stands'").get(trade.id) !== undefined,
    gave: NOTHING_BACK, undone: false, ...said,
    left: isGoneAccount(iAmVendor ? trade.attendee_id : trade.vendor_id),
    still: iAmVendor && said.split && trade.says === "no" ? stillTraded(trade, rows).length : 0,
    blocker: trade.status === "pending" ? blockerFor(trade, rows, show, userId, gone) : null,
  };
}

/** One of the two people only; NotFoundError for anyone else. */
export function getTrade(userId: number, tradeId: number): TradeView {
  return toView(loadTrade(userId, tradeId), userId);
}

/** My trades, most recently changed first. Only the latest version of each: answered versions are read in the thread. */
export function listTrades(userId: number): TradeView[] {
  const rows = getDb()
    .prepare("SELECT * FROM trades WHERE (attendee_id = @me OR vendor_id = @me) AND status <> 'countered' ORDER BY updated_at DESC, id DESC LIMIT 200")
    .all({ me: userId }) as TradeRow[];
  return rows.map((t) => toView(t, userId));
}

/** Trades that the other side called done, where they have not said yet whether that is right (./trade-happened.ts). Without a show: at those that are not over. */
export function tradesToConfirm(userId: number, showId?: number): { id: number; thread_id: number; who: string; give: string[]; get: string[] }[] {
  const rows = getDb().prepare("SELECT t.*, u.name AS who FROM trades t JOIN users u ON u.id = t.attendee_id + t.vendor_id - @me WHERE t.attendee_id = @me AND t.status = 'completed' AND t.says = '' AND NOT EXISTS (SELECT 1 FROM trade_cards b WHERE b.trade_id = t.id AND b.back_at <> '') OR t.vendor_id = @me AND t.status = 'accepted' AND t.says = 'yes' ORDER BY t.updated_at, t.id").all({ me: userId }) as (TradeRow & { who: string })[];
  return rows.flatMap((t) => {
    const show = showId === undefined ? showOf(t) : null;
    if (showId === undefined ? !show || showPhase(show) === "past" : t.show_id !== showId) return [];
    const cards = cardRows(t), of = (side: TradeSide) => cards.filter((c) => c.side === side).map((c) => c.name);
    const [give, get] = t.vendor_id === userId ? [of("vendor"), of("attendee")] : [of("attendee"), of("vendor")];
    return t.status === "completed" && cards.some((c) => tookIt(t, c)) ? [] : [{ id: t.id, thread_id: t.thread_id, who: t.who, give, get }];
  });
}
/** The other way round: they have said that a trade at this show is done, on this day of it, and the other person has not answered. */
export function tradesTheySaid(userId: number, show: Pick<Show, "id" | "timezone">, at?: Clock): { id: number; thread_id: number; who: string; card: string }[] {
  const rows = getDb().prepare("SELECT t.id, t.thread_id, u.name AS who, t.updated_at AS said FROM trades t JOIN users u ON u.id = t.attendee_id + t.vendor_id - @me WHERE t.show_id = @show AND (t.vendor_id = @me AND t.status = 'completed' AND t.says = '' OR t.attendee_id = @me AND t.status = 'accepted' AND t.says = 'yes') AND NOT EXISTS (SELECT 1 FROM accounts_off a WHERE a.user_id = u.id AND a.why = 'gone') ORDER BY t.updated_at DESC, t.id DESC").all({ me: userId, show: show.id }) as { id: number; thread_id: number; who: string; said: string }[];
  // Somebody who says that it was another card is not asked for that tap.
  return rows.filter((t) => showToday(show.timezone, t.said) === showToday(show.timezone, at) && !answersOf(loadTrade(userId, t.id), userId).wrong.standing).map(({ id, thread_id, who }) => {
    const t = loadTrade(userId, id), cards = cardRows(t), got = cards.filter((c) => (c.side === "vendor") === (t.attendee_id === userId));
    return { id, thread_id, who, card: nameList((got.length ? got : cards).map((c) => c.name)) };
  });
}
/** Trades at this show in which it is open whether cards were given back: until both have said the same, they are not over ("What now?"). */
export function backOpenAt(userId: number, showId: number): { of: string; text: string; href: string }[] {
  const rows = getDb().prepare("SELECT t.* FROM trades t WHERE (t.attendee_id = @me OR t.vendor_id = @me) AND t.show_id = @show AND t.status = 'completed' AND EXISTS (SELECT 1 FROM trade_messages tm WHERE tm.trade_id = t.id AND tm.event IN ('says_gave','says_both','gave_all')) ORDER BY t.updated_at DESC").all({ me: userId, show: showId }) as TradeRow[];
  return rows.flatMap((t) => {
    const { gave: g } = answersOf(t, userId), who = nameById(t.attendee_id + t.vendor_id - userId);
    if (!g?.standing || g.over) return [];
    const text = g.mine?.no || g.asked?.no ? `You and ${who} do not agree whether you have your own cards again.`
      : g.asked ? (g.asked.cards.length ? `${who} says that your ${nameList(g.asked.cards)} ${g.asked.cards.length > 1 ? "were" : "was"} given back. Do you have ${g.asked.cards.length > 1 ? "them" : "it"} again?` : `${who} says that you both have your own cards again. Is that right?`)
      : g.mine ? `${who} has not said yet whether they have their card again.` : `A card of your trade with ${who} is not back yet.`;
    return [{ of: rowKey(t), text, href: `/inbox/${t.thread_id}#trade-${t.id}` }];
  });
}
/** How many proposals are waiting for my answer, and trades for my word that they took place. */
export function tradesWaitingCount(userId: number): number {
  return (
    getDb()
      .prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'pending' AND (attendee_id = @me OR vendor_id = @me) AND proposer_id <> @me")
      .get({ me: userId }) as { n: number }
  ).n + tradesToConfirm(userId).length;
}
/** The same for one show, with the conversation each is in: when there is only one, a link can go straight to it. */
export function tradesWaitingAt(userId: number, showId: number): { thread_id: number; other_name: string; done?: boolean }[] {
  return [...getDb()
    .prepare(
      `SELECT t.thread_id, u.name AS other_name FROM trades t JOIN users u ON u.id = t.proposer_id
       WHERE t.status = 'pending' AND t.show_id = @show AND (t.attendee_id = @me OR t.vendor_id = @me) AND t.proposer_id <> @me ORDER BY t.updated_at, t.id`,
    )
    .all({ me: userId, show: showId }) as { thread_id: number; other_name: string }[], ...tradesToConfirm(userId, showId).map((t) => ({ thread_id: t.thread_id, other_name: t.who, done: true }))];
}

export interface ThreadTrade { event: string; trade: TradeView }

/** People in the thread only. Message id -> the trade step it stands for. Other messages are not in the result. */
export function threadTrades(userId: number, threadId: number): Record<number, ThreadTrade> {
  const db = getDb();
  const thread = db.prepare("SELECT * FROM threads WHERE id = ?").get(threadId) as Thread | undefined;
  if (!thread || (thread.starter_id !== userId && thread.vendor_id !== userId)) throw new NotFoundError("Conversation not found");
  const trades = db.prepare("SELECT * FROM trades WHERE thread_id = ?").all(threadId) as TradeRow[];
  const views = new Map(trades.map((t) => [t.id, toView(t, userId)]));
  const steps = db
    .prepare("SELECT tm.* FROM trade_messages tm JOIN trades t ON t.id = tm.trade_id WHERE t.thread_id = ?")
    .all(threadId) as { message_id: number; trade_id: number; event: string }[];
  return Object.fromEntries(steps.map((s) => [s.message_id, { event: s.event, trade: views.get(s.trade_id)! }]));
}

/** My open (pending or agreed) trade that asks for this vendor card, if any: the card page links to it. */
export function getMyOpenTradeFor(userId: number, showCardId: number): TradeView | null {
  const t = getDb()
    .prepare(
      `SELECT t.* FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id
       WHERE t.attendee_id = ? AND tc.show_card_id = ? AND t.status IN ('pending','accepted') ORDER BY t.id DESC LIMIT 1`,
    )
    .get(userId, showCardId) as TradeRow | undefined;
  return t ? toView(t, userId) : null;
}

/** The proposal in this thread that nobody has answered yet, if any. There is at most one. */
function pendingInThread(threadId: number): TradeRow | undefined {
  return getDb().prepare("SELECT * FROM trades WHERE thread_id = ? AND status = 'pending'").get(threadId) as TradeRow | undefined;
}

/** A card one of the two people may put on their side of a proposal. */
export type TradeOption = TradeCardFields & {
  /** What to send back: a card id for the attendee's side, a show card id for the vendor's side. */
  id: number;
  card_id: number;
  cert_number: string;
  /** A word or two about it: "Reserved", "Personal collection". */
  tag: string | null;
  /** Why it cannot be picked. Null when it can. */
  unavailable: string | null;
};

/** Everything the proposal form needs, from the acting user's point of view. */
export interface TradeDraft {
  /** Set when this answers a proposal. */
  countering: TradeView | null;
  thread_id: number | null;
  show: Show;
  vendor_id: number;
  other_id: number;
  other_name: string;
  i_am_vendor: boolean;
  booth: string;
  give: TradeOption[];
  get: TradeOption[];
  /** Ids already on each side when the form opens. */
  selected_give: number[];
  selected_get: number[];
  /** How many cards the attendee has, when the viewer is the attendee. The picker lists at most 2,000 of them. */
  collection_size: number | null;
}

const COLLECTION_LIMIT = 2000;

function option(id: number, c: TradeCardFields & { cert_number: string }, cardId: number, tag: string | null, unavailable: string | null): TradeOption {
  return {
    ...(Object.fromEntries(CARD_FIELDS.map((f) => [f, c[f]])) as unknown as TradeCardFields),
    id, card_id: cardId, cert_number: c.cert_number, tag, unavailable,
  };
}

/** The acting attendee's own cards: the ones they marked for trade first, personal collection last. */
function collectionOptions(userId: number, vendorId: number): { options: TradeOption[]; total: number } {
  const db = getDb();
  const cards = db
    .prepare(
      `SELECT * FROM cards WHERE owner_id = ? AND NOT ${HANDED("cards")}
       ORDER BY CASE intent WHEN 'for_trade' THEN 0 WHEN 'sale_or_trade' THEN 0 WHEN 'for_sale' THEN 1 ELSE 2 END,
                name COLLATE NOCASE, set_name COLLATE NOCASE, id LIMIT ?`,
    )
    .all(userId, COLLECTION_LIMIT) as Card[];
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_id = ? AND NOT ${HANDED("cards")}`).get(userId) as { n: number }).n;
  const gone = unavailableCollectionCards(cards.map((c) => c.id), { receiverId: vendorId });
  return {
    total,
    options: cards.map((c) => option(c.id, c, c.id, c.intent === "pc" ? "Personal collection" : null, gone.get(c.id) ?? null)),
  };
}

/** Every version of one negotiation. */
function chainIds(trade: TradeRow): number[] {
  const root = trade.root_id ?? trade.id;
  return (getDb().prepare("SELECT id FROM trades WHERE id = ? OR root_id = ?").all(root, root) as { id: number }[]).map((r) => r.id);
}
/** Cards of one side already on the table in this negotiation: card ids (attendee) or show card ids (vendor). */
function onTheTable(trade: TradeRow, side: TradeSide): Set<number> {
  const col = side === "attendee" ? "card_id" : "show_card_id";
  const out = new Set<number>();
  for (const ids of chunks(chainIds(trade))) {
    const rows = getDb()
      .prepare(`SELECT DISTINCT ${col} AS id FROM trade_cards WHERE side = ? AND ${col} IS NOT NULL AND trade_id IN (${placeholders(ids.length)})`)
      .all(side, ...ids) as { id: number }[];
    for (const r of rows) out.add(r.id);
  }
  return out;
}

/** The attendee may ask for what the vendor marked for trade, and for anything the vendor put on the table themselves. */
export function openToTrade(intent: Card["intent"]): boolean {
  return intent === "for_trade" || intent === "sale_or_trade";
}

/** Whether anything of theirs is marked for trade. For the menus, so it is kept. */
export const hasTradeCards = (userId: number): boolean => kept("SELECT 1 AS n FROM cards WHERE owner_id = ? AND intent IN ('for_trade','sale_or_trade') LIMIT 1", userId).length > 0;

/** The vendor's cards at one show as options. For an attendee only the cards open to trade; a vendor may offer any of their own. */
function caseOptions(vendorId: number, showId: number, viewer: TradeSide, attendeeId: number, table: Set<number>): TradeOption[] {
  const reg = getRegistration(vendorId, showId);
  if (!reg) return [];
  const all = getCase(reg.id);
  const lots = lotTags(all.map((e) => e.show_card_id));
  return all
    .filter((e) => (!isGone(e.status) || table.has(e.show_card_id)) && (viewer === "vendor" || openToTrade(e.intent) || table.has(e.show_card_id)))
    .map((e) => {
      const forOther = e.status === "reserved" && getMyOpenReservation(attendeeId, e.show_card_id)?.status !== "confirmed";
      const unavailable = isGone(e.status) ? `has been ${e.status}`
        : e.lent ? NOT_THEIRS
        : lots.has(e.show_card_id) ? lotReason(lots.get(e.show_card_id)!)
        : forOther && viewer === "vendor" ? "is held for someone else"
        : null;
      return option(e.show_card_id, e, e.id, e.status === "reserved" ? "Reserved" : viewer === "vendor" && e.intent === "pc" ? "Personal collection" : null, unavailable);
    });
}

function assertShowOpen(show: Show | null): asserts show is Show {
  if (!show || showPhase(show) === "past") throw new ValidationError("This show has ended");
}

function draft(
  userId: number,
  t: { threadId: number | null; showId: number; vendorId: number; countering: TradeRow | null; selectedGive?: number[]; selectedGet?: number[]; attendeeId?: number },
): TradeDraft {
  const show = showOf({ show_id: t.showId });
  if (!show) throw new NotFoundError("Show not found");
  const iAmVendor = userId === t.vendorId;
  const attendeeId = t.countering ? t.countering.attendee_id : (t.attendeeId ?? userId);
  const table = { attendee: new Set<number>(), vendor: new Set<number>() };
  if (t.countering) {
    table.attendee = onTheTable(t.countering, "attendee");
    table.vendor = onTheTable(t.countering, "vendor");
  }
  const vendorSide = caseOptions(t.vendorId, t.showId, iAmVendor ? "vendor" : "attendee", attendeeId, table.vendor);
  let attendeeSide: TradeOption[];
  let total: number | null = null;
  if (iAmVendor) {
    // Only what the attendee has already shown in this negotiation, as it was shown, and what they are showing right now.
    const seen = new Map<number, TradeCardFields>();
    for (const ids of chunks(cardsShownTo(userId, attendeeId, t.showId))) {
      for (const c of getDb().prepare(`SELECT * FROM cards WHERE id IN (${placeholders(ids.length)}) ORDER BY id`).all(...ids) as Card[]) seen.set(c.id, c);
    }
    for (const id of t.countering ? chainIds(t.countering) : []) {
      for (const r of cardRows({ id, attendee_id: attendeeId })) if (r.side === "attendee" && r.card_id !== null) seen.set(r.card_id, r);
    }
    const gone = unavailableCollectionCards([...seen.keys()], { receiverId: t.vendorId });
    attendeeSide = [...seen].map(([id, r]) => option(id, { ...r, cert_number: "" }, id, null, gone.has(id) ? NOT_AVAILABLE : null));
  } else {
    ({ options: attendeeSide, total } = collectionOptions(userId, t.vendorId));
  }
  const pickable = (options: TradeOption[], ids: Iterable<number>) => {
    const wanted = new Set(ids);
    return options.filter((o) => wanted.has(o.id) && !o.unavailable).map((o) => o.id);
  };
  const current = t.countering ? cardRows(t.countering) : [];
  const nowAttendee = pickable(attendeeSide, t.countering ? current.flatMap((r) => (r.side === "attendee" && r.card_id !== null ? [r.card_id] : [])) : (t.selectedGive ?? []));
  const nowVendor = pickable(vendorSide, t.countering ? current.flatMap((r) => (r.side === "vendor" && r.show_card_id !== null ? [r.show_card_id] : [])) : (t.selectedGet ?? []));
  const other = getDb().prepare("SELECT name FROM users WHERE id = ?").get(iAmVendor ? attendeeId : t.vendorId) as { name: string };
  return {
    countering: t.countering && toView(t.countering, userId),
    thread_id: t.threadId, show, vendor_id: t.vendorId, other_id: iAmVendor ? attendeeId : t.vendorId, other_name: other.name, i_am_vendor: iAmVendor,
    booth: getRegistration(t.vendorId, t.showId)?.booth ?? "",
    give: iAmVendor ? vendorSide : attendeeSide,
    get: iAmVendor ? attendeeSide : vendorSide,
    selected_give: iAmVendor ? nowVendor : nowAttendee,
    selected_get: iAmVendor ? nowAttendee : nowVendor,
    collection_size: total,
  };
}

/** The form for a new proposal that starts from a card in a vendor's case. */
export function draftTradeForCard(userId: number, showCardId: number): TradeDraft {
  const entry = getCaseEntry(showCardId);
  if (!entry) throw new NotFoundError("That card is not in a case");
  if (entry.vendor_id === userId) throw new NotAllowedError("You cannot trade with yourself");
  return draft(userId, { threadId: null, showId: entry.show_id, vendorId: entry.vendor_id, countering: null, selectedGet: [showCardId] });
}

/**
 * Which side userId would be on if they started a trade in this conversation, whoever wrote first. "attendee": they pick from
 * the other person's case. "vendor": the other person is showing them cards at the table right now. Null: there is nothing of
 * the other person's that they may see.
 */
function sideIn(userId: number, t: Pick<Thread, "starter_id" | "vendor_id" | "show_id">): TradeSide | null {
  if (t.show_id === null || (t.starter_id !== userId && t.vendor_id !== userId)) return null;
  const otherId = t.starter_id === userId ? t.vendor_id : t.starter_id;
  if (t.vendor_id === userId && getRegistration(userId, t.show_id) && cardsShownTo(userId, otherId, t.show_id).length) return "vendor";
  return getRegistration(otherId, t.show_id) ? "attendee" : null;
}

/** Whether userId can start a proposal in this conversation: see sideIn, the show is not over, and nothing in it waits for an answer. */
export function canProposeIn(userId: number, thread: Pick<Thread, "id" | "starter_id" | "vendor_id" | "show_id">): boolean {
  if (sideIn(userId, thread) === null || pauseOf(userId) || whyApart(userId, thread.starter_id === userId ? thread.vendor_id : thread.starter_id)) return false;
  const show = showOf(thread);
  // Nothing to trade for at a table that sells no cards.
  return !!show && showPhase(show) !== "past" && !noCards(getRegistration(thread.vendor_id, show.id)) && !pendingInThread(thread.id);
}

/** The form for a new proposal that starts from an existing conversation. */
export function draftTradeForThread(userId: number, threadId: number): TradeDraft {
  const t = getDb().prepare("SELECT * FROM threads WHERE id = ?").get(threadId) as Thread | undefined;
  if (!t || (t.starter_id !== userId && t.vendor_id !== userId)) throw new NotFoundError("Conversation not found");
  if (t.show_id === null) throw new ValidationError("This conversation is not about a show");
  const side = sideIn(userId, t);
  const card = t.show_card_id === null ? [] : [t.show_card_id];
  if (side === "vendor") return draft(userId, { threadId, showId: t.show_id, vendorId: userId, attendeeId: t.starter_id, countering: null, selectedGive: [], selectedGet: card });
  if (side === null && t.vendor_id === userId) {
    throw new NotAllowedError("They have no case at this show, and their own cards are private until they show you some at your table. Ask in a message what they would trade");
  }
  if (t.starter_id === userId) return draft(userId, { threadId, showId: t.show_id, vendorId: t.vendor_id, countering: null, selectedGet: card });
  return draft(userId, { threadId, showId: t.show_id, vendorId: t.starter_id, countering: null });
}

/**
 * The form for a proposal between two people at one table (./handshake), from either side. The vendor picks from their case
 * and from the cards the visitor is showing them, never from the rest of the visitor's collection.
 */
export function draftTradeAtTable(userId: number, tableId: number, picked: { visitor: readonly number[]; booth: readonly number[] }): TradeDraft {
  const t = openTable(userId, tableId);
  if (!t) throw new NotFoundError("This list has ended");
  return draft(userId, {
    threadId: null, showId: t.show_id, vendorId: t.vendor_id, countering: null, attendeeId: t.visitor_id,
    selectedGive: cleanIds(picked.visitor), selectedGet: cleanIds(picked.booth),
  });
}

/** The form for answering a pending proposal with different cards. */
export function draftCounter(userId: number, tradeId: number): TradeDraft {
  const t = loadTrade(userId, tradeId);
  assertCanAnswer(t, userId, "countered");
  if (t.show_id === null) throw new ValidationError("This show has ended");
  return draft(userId, { threadId: t.thread_id, showId: t.show_id, vendorId: t.vendor_id, countering: t });
}

const STATUS_WORD: Record<TradeStatus, string> = {
  pending: "still waiting for an answer", accepted: "already agreed", declined: "already declined", withdrawn: "taken back",
  countered: "already answered with a counter-offer", cancelled: "stopped", completed: "already done",
};
function assertPending(t: TradeRow): void {
  if (t.status !== "pending") throw new ValidationError(`This trade is ${STATUS_WORD[t.status]}`);
}
function assertCanAnswer(t: TradeRow, userId: number, verb: string): void {
  if (t.proposer_id === userId) throw new NotAllowedError(`Your own proposal can’t be ${verb} by you. You can take it back`);
  assertPending(t);
}

export function setTradeStatus(tradeId: number, status: TradeStatus): void {
  getDb().prepare("UPDATE trades SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), tradeId);
}

/** Every step is a message from whoever took it, so unread counts, previews and live refresh work as for any message. */
export function sayTrade(userId: number, trade: Pick<TradeRow, "id" | "thread_id">, event: string, body: string): void {
  const m = postMessage(userId, trade.thread_id, body, true);
  getDb().prepare("INSERT INTO trade_messages (message_id, trade_id, event) VALUES (?, ?, ?)").run(m.id, trade.id, event);
  const t = getDb().prepare("SELECT * FROM trades WHERE id = ?").get(trade.id) as TradeRow;
  // Taken back, done after all, or stopped by whoever said that you swapped.
  if (["did", "back", "unsay", "completed", "got_back", "settled", "both_back"].includes(event) || (event === "cancelled" && userId === t.attendee_id)) notApart([t.attendee_id, t.vendor_id], rowKey(t));
}

const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
export const nameList = (names: readonly string[]) => (names.length > 1 ? `${clip(names[0])} + ${names.length - 1} more` : clip(names[0] ?? ""));

export interface TradeInput {
  /** Attendee's card ids. */
  attendeeCards: readonly number[];
  /** Vendor's show card ids. */
  vendorCards: readonly number[];
  note?: string;
}

function cleanInput(input: TradeInput, iAmVendor: boolean): { attendee: number[]; vendor: number[]; note: string } {
  const attendee = cleanIds(input.attendeeCards);
  const vendor = cleanIds(input.vendorCards);
  const [mine, theirs] = iAmVendor ? [vendor, attendee] : [attendee, vendor];
  if (!mine.length) throw new ValidationError("Pick at least one card to give");
  if (!theirs.length) throw new ValidationError("Pick at least one card to get");
  if (attendee.length > MAX_TRADE_CARDS || vendor.length > MAX_TRADE_CARDS) throw new ValidationError(`A trade can have at most ${MAX_TRADE_CARDS} cards on each side`);
  const note = (input.note ?? "").trim();
  if (note.length > MAX_TRADE_NOTE) throw new ValidationError(`Keep the note under ${MAX_TRADE_NOTE} characters`);
  return { attendee, vendor, note };
}

/** Checks both sides and returns the details to copy. `answering` is the version being countered. */
function checkCards(
  userId: number, t: Pick<TradeRow, "attendee_id" | "vendor_id"> & { show_id: number }, ids: { attendee: number[]; vendor: number[] }, answering: TradeRow | null,
): { side: TradeSide; showCardId: number | null; card: TradeCardFields & { id: number } }[] {
  const iAmVendor = userId === t.vendor_id;
  const db = getDb();
  if (iAmVendor) {
    // The vendor can only name cards the attendee has shown them, so ids cannot be used to look into a collection.
    const seen = answering ? onTheTable(answering, "attendee") : new Set<number>();
    for (const id of cardsShownTo(userId, t.attendee_id, t.show_id)) seen.add(id);
    if (ids.attendee.some((id) => !seen.has(id))) throw new NotAllowedError("You can only ask for cards they have already offered");
  }
  assertOwnsCards(t.attendee_id, ids.attendee);
  const gone = unavailableCollectionCards(ids.attendee, { receiverId: t.vendor_id });
  const attendee = ids.attendee.map((id) => {
    const card = db.prepare("SELECT * FROM cards WHERE id = ?").get(id) as Card;
    if (gone.has(id)) throw new ValidationError(`${card.name} ${iAmVendor ? NOT_AVAILABLE : gone.get(id)}`);
    return { side: "attendee" as const, showCardId: null, card };
  });
  const table = answering ? onTheTable(answering, "vendor") : new Set<number>();
  const vendor = ids.vendor.map((id) => {
    const e = getCaseEntry(id);
    if (!e || e.vendor_id !== t.vendor_id || e.show_id !== t.show_id) throw new ValidationError("One of those cards is not in this vendor’s case");
    if (e.lent) throw new ValidationError(`${e.name} ${NOT_THEIRS}`);
    if (isGone(e.status)) throw new ValidationError(`${e.name} has been ${e.status}`);
    assertLoose([id], iAmVendor);
    if (iAmVendor) {
      // The attendee can accept a counter-offer on their own, so it must not promise a card held for somebody else.
      if (e.status === "reserved" && getMyOpenReservation(t.attendee_id, id)?.status !== "confirmed") {
        throw new ValidationError(`You are holding ${e.name} for someone else. Release it first, or leave it out`);
      }
    } else if (!openToTrade(e.intent) && !table.has(id)) {
      throw new ValidationError(`${e.name} is not marked for trade. Ask about it in a message`);
    }
    return { side: "vendor" as const, showCardId: id, card: e };
  });
  return [...attendee, ...vendor];
}

function insertTrade(
  userId: number,
  t: { thread_id: number; show_id: number; attendee_id: number; vendor_id: number; root_id: number | null; parent_id: number | null },
  note: string,
  cards: ReturnType<typeof checkCards>,
): TradeRow {
  const db = getDb();
  const now = nowIso();
  const id = Number(
    db
      .prepare(
        `INSERT INTO trades (thread_id, show_id, attendee_id, vendor_id, proposer_id, root_id, parent_id, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(t.thread_id, t.show_id, t.attendee_id, t.vendor_id, userId, t.root_id, t.parent_id, note, now, now).lastInsertRowid,
  );
  const add = db.prepare(
    `INSERT INTO trade_cards (trade_id, side, card_id, show_card_id, ${CARD_FIELDS.join(", ")}) VALUES (?, ?, ?, ?, ${placeholders(CARD_FIELDS.length)})`,
  );
  for (const c of cards) add.run(id, c.side, c.card.id, c.showCardId, ...CARD_FIELDS.map((f) => c.card[f]));
  const names = (side: TradeSide) => nameList(cards.filter((c) => c.side === side).map((c) => c.card.name));
  const [give, get] = userId === t.vendor_id ? ["vendor", "attendee"] as const : ["attendee", "vendor"] as const;
  sayTrade(userId, { id, thread_id: t.thread_id }, "proposed", `${t.parent_id === null ? "Trade proposal" : "Counter-offer"}: my ${names(give)} for your ${names(get)}`);
  return loadTrade(userId, id);
}

/**
 * Attendee: offer cards from your own collection for cards in one vendor's case. Every vendor card must be from the same
 * case and marked for trade. Goes into `threadId` when given (a conversation with that vendor about that show, whoever began
 * it), otherwise into the conversation about the first card asked for. One unanswered proposal per conversation.
 * The vendor may start one too, with cards the attendee is showing them at the table right now: from the table (`tableId`),
 * or from a conversation with `asVendor`.
 */
export function proposeTrade(userId: number, input: TradeInput & { threadId?: number | null; tableId?: number | null; asVendor?: boolean }): TradeView {
  assertActive(userId);
  closeSaid();
  if (input.tableId) {
    const table = openTable(userId, input.tableId);
    if (table?.vendor_id === userId) return proposeAsVendor(userId, table.visitor_id, table.show_id, input);
    if (!table && getCaseEntry(cleanIds(input.vendorCards)[0] ?? 0)?.vendor_id === userId) {
      throw new ValidationError("They are no longer showing you their cards. Ask them to tap “Show them” again");
    }
  }
  const asked = input.threadId ? (getDb().prepare("SELECT * FROM threads WHERE id = ?").get(input.threadId) as Thread | undefined) : undefined;
  if (input.threadId && (!asked || (asked.starter_id !== userId && asked.vendor_id !== userId))) throw new NotFoundError("Conversation not found");
  if (asked && input.asVendor) {
    assertShowOpen(showOf(asked));
    if (asked.vendor_id !== userId || !cardsShownTo(userId, asked.starter_id, asked.show_id!).length) {
      throw new ValidationError("They are no longer showing you their cards. Ask them to tap “Show them” again");
    }
    return proposeAsVendor(userId, asked.starter_id, asked.show_id!, input, asked);
  }
  const ids = cleanInput(input, false);
  return tx(() => {
    let thread = asked;
    if (!thread) {
      const entry = getCaseEntry(ids.vendor[0]);
      if (!entry) throw new NotFoundError("That card is no longer in the case");
      if (entry.vendor_id === userId) throw new NotAllowedError("You cannot trade with yourself");
      thread = getOrCreateThread(userId, entry.vendor_id, { showCardId: entry.show_card_id, wordless: true });
    }
    assertShowOpen(showOf(thread));
    const base = { attendee_id: userId, vendor_id: thread.starter_id === userId ? thread.vendor_id : thread.starter_id, show_id: thread.show_id! };
    assertReach(userId, base.vendor_id);
    if (pendingInThread(thread.id)) {
      throw new ValidationError("There is already a proposal waiting in this conversation. Answer or withdraw it first");
    }
    const cards = checkCards(userId, base, ids, null);
    return toView(insertTrade(userId, { ...base, thread_id: thread.id, root_id: null, parent_id: null }, noteFor(userId, base.vendor_id, ids.note), cards), userId);
  });
}
/** The cards arrive, but no words of somebody new (./strangers). */
const noteFor = (userId: number, to: number, note: string): string => (note && isNewTo(userId, to) ? "" : note);

function proposeAsVendor(userId: number, visitorId: number, showId: number, input: TradeInput, inThread?: Thread): TradeView {
  const ids = cleanInput(input, true);
  assertReach(userId, visitorId);
  return tx(() => {
    const base = { attendee_id: visitorId, vendor_id: userId, show_id: showId };
    const cards = checkCards(userId, base, ids, null);
    const thread = inThread ?? getOrCreateThread(visitorId, userId, { showCardId: ids.vendor[0], wordless: true });
    if (pendingInThread(thread.id)) {
      throw new ValidationError("There is already a proposal waiting in this conversation. Answer or withdraw it first");
    }
    return toView(insertTrade(userId, { ...base, thread_id: thread.id, root_id: null, parent_id: null }, noteFor(userId, visitorId, ids.note), cards), userId);
  });
}

/** The person who received a pending proposal sends it back with different cards. The old version becomes 'countered'. */
export function counterTrade(userId: number, tradeId: number, input: TradeInput): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    assertCanAnswer(t, userId, "countered");
    assertReach(userId, t.proposer_id);
    assertShowOpen(showOf(t));
    const ids = cleanInput(input, userId === t.vendor_id);
    const now = cardRows(t);
    const unchanged = (side: TradeSide, col: "card_id" | "show_card_id", list: number[]) => {
      const cur = now.filter((r) => r.side === side).map((r) => r[col]);
      return cur.length === list.length && list.every((id) => cur.includes(id));
    };
    if (unchanged("attendee", "card_id", ids.attendee) && unchanged("vendor", "show_card_id", ids.vendor)) {
      throw new ValidationError("Nothing is different yet. Change the cards, or go back and accept");
    }
    const cards = checkCards(userId, { ...t, show_id: t.show_id! }, ids, t), note = noteFor(userId, t.proposer_id, ids.note);
    setTradeStatus(t.id, "countered");
    return toView(
      insertTrade(userId, { thread_id: t.thread_id, show_id: t.show_id!, attendee_id: t.attendee_id, vendor_id: t.vendor_id, root_id: t.root_id ?? t.id, parent_id: t.id }, note, cards),
      userId,
    );
  });
}

/**
 * The person who received a pending proposal agrees. Each of the vendor's cards gets a confirmed reservation for the
 * attendee, made with requestReservation + confirmReservation. An open reservation the attendee already has is used as
 * it is, with its time and note. Nothing is changed when any card is gone.
 */
export function acceptTrade(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  closeSaid();
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    assertCanAnswer(t, userId, "accepted");
    assertReach(userId, t.proposer_id);
    const rows = cardRows(t);
    const show = showOf(t);
    const blocker = blockerFor(t, rows, show, userId);
    if (blocker) throw new ValidationError(show && showPhase(show) === "past" ? blocker : `${blocker}. Send back different cards, or decline`);
    const names = (side: TradeSide) => nameList(rows.filter((r) => r.side === side).map((r) => r.name));
    const link = getDb().prepare("UPDATE trade_cards SET reservation_id = ?, made_hold = ? WHERE id = ?"), cert = getDb().prepare("UPDATE trade_cards SET cert_number = ? WHERE id = ?");
    const refused = getDb().prepare("SELECT id, asked_with, created_at FROM reservations WHERE requester_id = ? AND show_card_id = ? AND status = 'declined'");
    for (const r of rows) {
      if (r.cert_now) cert.run(r.cert_now, r.id);
      if (r.side !== "vendor") continue;
      const open = getMyOpenReservation(t.attendee_id, r.show_card_id!) ??
        requestReservation(t.attendee_id, r.show_card_id!, `Agreed trade: ${names("attendee")} for ${names("vendor")}`, "", true);
      const wasConfirmed = open.status === "confirmed";
      // The vendor agreed to this trade, either now or by sending it, so the hold is confirmed in their name.
      if (!wasConfirmed) confirmReservation(t.vendor_id, open.id, true);
      // Whoever did not press the button gets the message below, and one ring is enough.
      hushHold(t.attendee_id, open.id);
      link.run(open.id, wasConfirmed ? 0 : 1, r.id);
      // They get the card now: an earlier "can't hold it" on every page would be taken for the answer to this.
      for (const old of refused.all(t.attendee_id, r.show_card_id) as { id: number; asked_with: number; created_at: string }[]) forgetHold({ ...old, show_id: show!.id, requester_id: t.attendee_id });
    }
    setTradeStatus(t.id, "accepted");
    settleLoops(rows.flatMap((r) => (r.side === "attendee" && r.card_id !== null ? [r.card_id] : [])));
    const booth = getRegistration(t.vendor_id, show!.id)?.booth;
    sayTrade(userId, t, "accepted", `Agreed to the trade. ${booth ? `Meet at booth ${booth}.` : "Meet at the vendor’s table."}`);
    tell(t, t.proposer_id, "yes");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

const okKey = (t: TradeRow) => `trade-ok:${rowKey(t)}:show:${t.show_id}:`;
/** An answer is told like the one to a hold (./news): in the line on every page, until they press OK or open the conversation. So is the end of an agreed trade. */
function tell(t: TradeRow, to: number, how: "yes" | "no" | "off"): void {
  const show = t.show_id === null ? null : getShow(t.show_id);
  if (!show || showPhase(show) === "past") return;
  const mine = toView(loadTrade(to, t.id), to), cards = nameList((mine.get.length ? mine.get : mine.give).map((c) => [c.name, c.grader, c.grade].filter(Boolean).join(" ")));
  const at = mine.booth ? `booth ${mine.booth}` : mine.i_am_vendor ? "your table" : "their table";
  notify(to, {
    kind: "trade", href: `/inbox/${t.thread_id}`, dedupeKey: how === "yes" ? okKey(t) : `trade-no:${rowKey(t)}:show:${show.id}:`,
    text: how === "off" ? `${mine.other_name} stopped your trade for ${cards}.` : `${mine.other_name} said ${how} to your trade for ${cards}.${how === "yes" ? ` Meet at ${at}.` : ""}`,
  });
}
/** The person who received a pending proposal says no. */
export function declineTrade(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    assertCanAnswer(t, userId, "declined");
    setTradeStatus(t.id, "declined");
    sayTrade(userId, t, "declined", "Declined the trade.");
    tell(t, t.proposer_id, "no");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** The person who sent a pending proposal takes it back. */
export function withdrawTrade(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.proposer_id !== userId) throw new NotAllowedError("Only the person who sent a proposal can take it back");
    assertPending(t);
    setTradeStatus(t.id, "withdrawn");
    sayTrade(userId, t, "withdrawn", "Took the trade back.");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** Either person calls off an agreed trade. Holds that the trade made are ended; a hold confirmed before it stays. */
export function cancelTrade(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.status !== "accepted") throw new ValidationError(`Only an agreed trade can be stopped. This one is ${STATUS_WORD[t.status]}`);
    for (const r of cardRows(t)) {
      if (!r.made_hold || r.reservation_id === null || r.hold_status !== "confirmed") continue;
      if (userId === t.vendor_id) declineReservation(userId, r.reservation_id, true);
      else cancelReservation(userId, r.reservation_id, true);
    }
    setTradeStatus(t.id, "cancelled");
    getDb().prepare("UPDATE trades SET says = '' WHERE id = ?").run(t.id);
    forgetKey(t.vendor_id, askKey(t));
    sayTrade(userId, t, "cancelled", "Stopped the trade.");
    // The other person's "We swapped the cards" stands, and it is stopped over their head: what they gave is still not in their hands.
    if (userId === t.vendor_id && answersOf(loadTrade(userId, tradeId)).split) {
      getDb().prepare("UPDATE trades SET has_by = attendee_id, has_at = ? WHERE id = ?").run(nowIso(), t.id);
      const cards = cardRows(t).flatMap((r) => (r.side === "attendee" && r.card_id !== null ? [r.card_id] : []));
      offSale(t.attendee_id, cards);
      settleLoops(cards);
    }
    forgetKey(t.proposer_id, okKey(t));
    tell(t, t.attendee_id + t.vendor_id - userId, "off");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/**
 * Vendor only: the cards changed hands at the table. The vendor's cards become 'traded' by the same functions as on the
 * reservations page and in their case. A card already marked sold or traded for this person is left as it is. The attendee's
 * cards stay theirs: this is what the vendor says. The attendee hears it once, and says whether it is right (./trade-happened.ts).
 */
export function completeTrade(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.vendor_id !== userId) throw new NotAllowedError("Only the vendor can mark a trade as done");
    if (t.status !== "accepted") throw new ValidationError(`Only an agreed trade can be marked as done. This one is ${STATUS_WORD[t.status]}`);
    for (const r of cardRows(t)) {
      // Taken out of the case since: there is nothing left to mark.
      if (r.side !== "vendor" || r.show_card_id === null) continue;
      if (isGone(r.show_card_status)) {
        if (wentToThem(r)) {
          getDb().prepare("UPDATE reservations SET outcome = 'traded' WHERE id = ? AND outcome NOT IN ('sold','traded')").run(r.reservation_id);
          continue;
        }
        throw new ValidationError(`${r.name} is marked ${r.show_card_status} to someone else. If it went in this trade, mark it available in your case first`);
      }
      if (r.card_id !== null && tookOne(r.card_id, t.attendee_id, t.created_at, r)) continue;
      if (r.reservation_id !== null && r.hold_status === "confirmed") completeReservation(userId, r.reservation_id, "traded");
      // The hold was ended by hand, but the trade went ahead. Whoever else had it on hold did not get it.
      else wentAs("trade_cards", r.id, applyShowCardStatus(r.show_card_id, "traded", { confirmedTo: "declined" }));
    }
    setTradeStatus(t.id, "completed");
    forgetKey(t.proposer_id, okKey(t));
    sayTrade(userId, t, "completed", "Marked the trade as done.");
    const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
    // They said so first (saySwapped in ./trade-happened.ts), so this is the answer and no question.
    if (t.says === "yes") {
      const rows = cardRows(t), [first, ...more] = rows.filter((r) => r.side === "vendor");
      forgetKey(userId, askKey(t));
      saidYes(t, false);
      notify(t.attendee_id, {
        kind: "handover", dedupeKey: cameKey(t), href: `/inbox/${t.thread_id}#trade-${t.id}`,
        text: `${name} says too that you swapped the cards of your trade. ${first.name}${more.length ? ` and ${more.length} more` : ""} can go into My cards now.`,
      });
      return toView(loadTrade(userId, tradeId), userId);
    }
    notify(t.attendee_id, {
      kind: "trade", dedupeKey: askKey(t), href: `/inbox/${t.thread_id}#trade-${t.id}`,
      text: `${name} says you swapped the cards of your trade. Is that right?`,
    });
    // They have the vendor's card already, by a code at the table.
    if (cardRows(t).some((r) => tookIt(t, r))) saidYes(t);
    return toView(loadTrade(userId, tradeId), userId);
  });
}

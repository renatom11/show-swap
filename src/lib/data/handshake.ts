// The handshake: two people at a table, and the few cards the two of them should talk about.
//
// The overlap is worked out for the visitor on every request, from what the walk, the want lists, the sets and the trail
// already know. Nothing about it is stored, and the vendor hears nothing of it, until the visitor taps "Show them". From
// then on the vendor sees the cards that were left ticked and no others: matches that turn up later are never added. It ends
// after TABLE_MINUTES, when either of them ends it, or when the visitor shows another vendor a list, and is deleted then. What
// stays is how many lists each card of the case has been on, without a name (handshake_counts).
//
// The other direction: the visitor is told which of their own cards the vendor is looking for, never the words of a want
// or the name of a set. A vendor can turn that off (setQuiet).
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import { slotLabel } from "@/lib/sets/checklist";
import type { Card, CardLocation, CaseEntry, Show, Want } from "@/lib/types";
import { MAX_TOGETHER } from "@/lib/several";
import { notBeforeDoors } from "./before-state";
import { cameFrom } from "./came-from";
import { asideOf } from "./copies";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { msAt, openTable, openTables, type TableRow } from "./handshake-shown";
import { assertLoose, lotTag } from "./lot-guard";
import { getCaseEntries, type MarketValue } from "./market";
import { ownValues } from "./own-values";
import { completeReservation, confirmReservation, getMyOpenReservation, requestReservation, requestTogether } from "./reservations";
import { cardsFilling, getRoom } from "./set-room";
import { myBuiltSets } from "./sets";
import { getShow } from "./shows";
import { openToTrade, unavailableCollectionCards } from "./trades";
import { applyShowCardStatus, chunks, cleanIds, placeholders, tx } from "./util";
import { getRegistration, getVendor, type VendorSummary } from "./vendors";
import { reasonsAt, type WalkReason } from "./walk";
import { wantMatcher, type MatchableCard } from "./want-match";
import { assertActive, assertReach } from "./standing";

/** How long a list stays on the vendor's phone. */
export const TABLE_MINUTES = 30;
/** Cards of one side on a list, and in one request to hold them. */
export const MAX_TABLE_CARDS = MAX_TOGETHER;
/** Cards of one side to pick those from. */
const MAX_PICKS = 100;

export type TalkReason = WalkReason | "hole";
type Side = "booth" | "bag";

/** What a list shows of a card. Never its notes, certificate number, quantity or intent. */
export type TalkFields = Pick<
  Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"
>;
const FIELDS = [
  "name", "category", "set_name", "card_number", "year", "variant", "condition", "grader", "grade", "image_url",
] as const satisfies readonly (keyof TalkFields)[];
const fieldsOf = (c: TalkFields) => Object.fromEntries(FIELDS.map((f) => [f, c[f]])) as unknown as TalkFields;

/** One card the two should talk about, before anybody is shown anything. For the visitor only. */
export type TalkCard = TalkFields & {
  card_id: number;
  /** Null: one of the visitor's own. */
  show_card_id: number | null;
  location: CardLocation | null;
  value: MarketValue | null;
  reason: TalkReason;
  /** They could ask for a hold on it: it is free, for sale or trade, and they have not asked yet. */
  hold: boolean;
  /** Why it is here, to the visitor. */
  why: string;
  /** What the vendor would read next to it. */
  tells: string;
};

export interface Overlap {
  show: Show;
  phase: ShowPhase;
  vendor: Pick<VendorSummary, "id" | "user_id" | "name" | "booth">;
  /** Cards at this booth, what is agreed or held first. */
  here: TalkCard[];
  /** The visitor's own cards that this vendor is looking for. */
  bag: TalkCard[];
  /** Matches left out because the list is full. */
  more: number;
  /** Some card here, also one that was left out, can be asked for. */
  free: boolean;
  /** Null when "Show them" can be tapped now; otherwise why not. */
  closed: string | null;
  /** They are showing this vendor a list right now. */
  sharing: { id: number; cards: number; expires_at: string } | null;
  /** They have given the app something to match with: a want, a set, a walk or a card. */
  known: boolean;
}

const WHY: Record<Side, Partial<Record<TalkReason, [visitor: string, vendor: string]>>> = {
  booth: {
    loop: ["Your three-way trade meets here", "Your three-way trade meets over this card"],
    trade: ["In your agreed trade", "In your agreed trade"],
    held: ["Held for you", "You are holding it for them"],
    asked: ["You asked them to hold it", "They asked you to hold it"],
    offer: ["In your open trade", "In your open trade"],
    saved: ["On your walk", "Wants to see it"],
    want: ["On your want list", "On their want list"],
    call: ["They would like to talk about it", "On your last call"],
    hole: ["Fills a gap in your set", "Fills a gap in a set they are building"],
  },
  bag: {
    trade: ["In your agreed trade", "In your agreed trade"],
    offer: ["In your open trade", "In your open trade"],
    want: ["They are looking for this", "You are looking for this"],
    hole: ["They need it for a set", "You need it for a set"],
  },
};
const words = (side: Side, reason: string) => WHY[side][reason as TalkReason] ?? ["", ""];

function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}
/** Why no list can be shown right now. Vendors can from the day before: that is when they set up and trade with each other. */
function closedText(show: Show, showVendorId: number, visitorIsVendor: boolean, at: Clock): string | null {
  const phase = showPhase(show, at);
  if (phase === "past") return "This show has ended";
  if (visitorIsVendor && notBeforeDoors(showVendorId, show, at)) return "They would rather not deal before the doors open";
  if (phase === "live" || (visitorIsVendor && showToday(show.timezone, at) >= dayBefore(show.starts_on))) return null;
  return visitorIsVendor ? "You can show it from the day before the show" : "You can show it at the table, once the show is open";
}

const isQuiet = (showVendorId: number) => getDb().prepare("SELECT 1 FROM handshake_quiet WHERE show_vendor_id = ?").get(showVendorId) !== undefined;

/** What a vendor is looking for among these cards: card id -> in the vendor's own words, and the kind of reason. */
function lookingFor(vendorId: number, showId: number, cards: readonly (MatchableCard & { card_id: number })[]): Map<number, { reason: "want" | "hole"; own: string }> {
  const out = new Map<number, { reason: "want" | "hole"; own: string }>();
  if (!cards.length) return out;
  const wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id").all(vendorId, showId) as Want[];
  const find = wantMatcher(cards);
  for (const w of wants) for (const c of find(w)) out.set(c.card_id, { reason: "want", own: `You want “${w.query}”` });
  const ids = new Set(cards.map((c) => c.card_id));
  const filled = new Set<string>();
  for (const [id, h] of cardsFilling(vendorId, cards[0].owner_id)) {
    if (!ids.has(id) || out.has(id) || filled.has(h.hole)) continue;
    filled.add(h.hole);
    out.set(id, { reason: "hole", own: `Fills #${slotLabel(h.slot)} in your ${h.set_name}` });
  }
  return out;
}

const MATCH_COLUMNS = "c.id AS card_id, c.owner_id AS owner_id, c.grader AS grader, c.grade AS grade, t.text AS text";
type Carried = MatchableCard & { card_id: number };
/** What the visitor could have on them. A vendor at this show has what is in their case here; anybody else, their collection. */
function carried(userId: number, showId: number): Carried[] {
  const db = getDb();
  const reg = getRegistration(userId, showId);
  return (
    reg
      ? db.prepare(
          `SELECT ${MATCH_COLUMNS} FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id
           WHERE sc.show_vendor_id = ? AND sc.lent = 0 AND sc.status = 'available' AND sc.location <> 'off_site' AND c.intent <> 'pc' ORDER BY c.id`,
        ).all(reg.id)
      // What they said they would trade first: a long collection is cut off at the end.
      : db.prepare(
          `SELECT ${MATCH_COLUMNS} FROM cards c JOIN card_search t ON t.card_id = c.id
           WHERE c.owner_id = ? AND c.intent <> 'pc' ORDER BY c.intent = 'for_sale', c.id LIMIT 5000`,
        ).all(userId)
  ) as Carried[];
}

interface PairTrade { /** What the visitor said of "Trade done". */ says: string; id: number; thread_id: number; status: "pending" | "accepted" | "completed"; proposer_id: number; side: string; card_id: number | null; show_card_id: number | null }
/** The cards in trades between these two at this show, with the visitor as the attendee. */
function pairTrades(visitorId: number, vendorId: number, showId: number): PairTrade[] {
  return getDb()
    .prepare(
      `SELECT t.id, t.thread_id, t.status, t.says, t.proposer_id, tc.side, tc.card_id, tc.show_card_id FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id
       WHERE t.attendee_id = ? AND t.vendor_id = ? AND t.show_id = ? AND t.status IN ('pending','accepted','completed') ORDER BY t.id, tc.id`,
    )
    .all(visitorId, vendorId, showId) as PairTrade[];
}

interface Found { here: TalkCard[]; bag: TalkCard[] }

const RANK: TalkReason[] = ["loop", "trade", "held", "asked", "offer", "saved", "want", "call", "hole"];
const strongest = (a: TalkCard, b: TalkCard) =>
  RANK.indexOf(a.reason) - RANK.indexOf(b.reason) || (b.value?.cents ?? 0) - (a.value?.cents ?? 0) || a.card_id - b.card_id;

const canAsk = (e: CaseEntry, reason: TalkReason) => e.status === "available" && e.intent !== "pc" && !["loop", "trade", "held", "asked", "offer"].includes(reason);
/** Every card the two could talk about, uncut. A card that is not for sale is there when it is on their list, and never by itself. */
function findAll(userId: number, show: Show, vendor: VendorSummary, at: Clock): Found {
  const db = getDb();
  const atBooth = new Map<number, { entry: CaseEntry; reason: TalkReason; why: string }>();
  for (const r of reasonsAt(userId, vendor.id, show, at)) {
    // Agreed or not, a card that is not in the building or is gone is nothing to look at together.
    if (r.entry.location === "off_site" || r.entry.status === "sold" || r.entry.status === "traded") continue;
    if (r.reason === "lot") continue; // one card stands for a whole lot there, and the lot has a page of its own
    const why = r.reason === "want" ? `You want “${r.query}”` : ((r.reason === "saved" || r.reason === "call") && r.query.replace(/\.$/, "")) || words("booth", r.reason)[0];
    atBooth.set(r.entry.show_card_id, { entry: r.entry, reason: r.reason, why });
  }
  for (const o of getRoom(userId, show.id, myBuiltSets(userId), vendor.user_id).booths.find((b) => b.show_vendor_id === vendor.id)?.offers ?? []) {
    if (!atBooth.has(o.entry.show_card_id)) atBooth.set(o.entry.show_card_id, { entry: o.entry, reason: "hole", why: `Fills #${slotLabel(o.slot)} in your ${o.set_name}` });
  }

  const inBag = new Map<number, "trade" | "offer" | "want" | "hole">();
  const cards = carried(userId, show.id);
  if (!isQuiet(vendor.id)) for (const [id, l] of lookingFor(vendor.user_id, show.id, cards)) inBag.set(id, l.reason);
  // What they got at this very table today is not on the list for it.
  if (inBag.size) for (const [id, c] of cameFrom([userId], show.id)) if (c.users.has(vendor.user_id)) inBag.delete(id);
  const gone = unavailableCollectionCards([...inBag.keys()], { receiverId: vendor.user_id });
  for (const id of gone.keys()) inBag.delete(id);
  for (const t of pairTrades(userId, vendor.user_id, show.id)) {
    if (t.side === "attendee" && t.card_id !== null && t.status !== "completed") inBag.set(t.card_id, t.status === "accepted" ? "trade" : "offer");
  }
  const own = chunks([...inBag.keys()]).flatMap(
    (ids) => db.prepare(`SELECT * FROM cards WHERE owner_id = ? AND id IN (${placeholders(ids.length)})`).all(userId, ...ids) as Card[],
  );
  const values = ownValues([...[...atBooth.values()].map((b) => b.entry.id), ...own.map((c) => c.id)], userId);
  const booth = [...atBooth.values()].map(({ entry: e, reason, why }): TalkCard => ({
    ...fieldsOf(e), card_id: e.id, show_card_id: e.show_card_id, location: e.location, value: values[e.id] ?? null, reason, hold: canAsk(e, reason), why, tells: words("booth", reason)[1],
  })).sort(strongest);
  const bag = own.map((c): TalkCard => {
    const reason = inBag.get(c.id)!;
    return { ...fieldsOf(c), card_id: c.id, show_card_id: null, location: null, value: values[c.id] ?? null, reason, hold: false, why: words("bag", reason)[0], tells: words("bag", reason)[1] };
  }).sort(strongest);
  return { here: booth, bag };
}

function cut(found: Found, most = MAX_TABLE_CARDS): Found & { more: number } {
  const here = found.here.slice(0, most), bag = found.bag.slice(0, most);
  return { here, bag, more: found.here.length - here.length + found.bag.length - bag.length };
}

/**
 * What this visitor and this vendor should talk about, for the visitor. Null at their own booth and once the show is over.
 * Reading it tells the vendor nothing. `pick`: all of them, to choose from.
 */
export function getOverlap(userId: number, showVendorId: number, at: Clock = new Date(), pick = false): Overlap | null {
  const vendor = getVendor(showVendorId);
  const show = vendor && getShow(vendor.show_id);
  if (!vendor || !show || vendor.user_id === userId || showPhase(show, at) === "past") return null;
  const all = findAll(userId, show, vendor, at), found = cut(all, pick ? MAX_PICKS : undefined);
  const db = getDb();
  const [mine] = openTables("h.visitor_id = ? AND h.show_vendor_id = ?", [userId, showVendorId], at);
  const has = (sql: string) => db.prepare(`${sql} LIMIT 1`).get(userId) !== undefined;
  return {
    show, phase: showPhase(show, at), vendor: { id: vendor.id, user_id: vendor.user_id, name: vendor.name, booth: vendor.booth }, ...found, free: all.here.some((c) => c.hold),
    closed: closedText(show, vendor.id, getRegistration(userId, show.id) !== null, at),
    sharing: mine ? { id: mine.id, expires_at: mine.expires_at, cards: (db.prepare("SELECT COUNT(*) AS n FROM handshake_cards WHERE handshake_id = ?").get(mine.id) as { n: number }).n } : null,
    known: found.here.length + found.bag.length > 0 || has("SELECT 1 FROM wants WHERE user_id = ?") || has("SELECT 1 FROM set_chases WHERE status = 'on' AND user_id = ?") || has("SELECT 1 FROM cards WHERE owner_id = ?"),
  };
}

// ---------------------------------------------------------------- showing it

/**
 * "Show them": this vendor sees these cards, and only these, for TABLE_MINUTES. Every id has to be in the visitor's own overlap
 * with this vendor; one that has sold in the meantime is left out. Doing it again replaces the list and starts the time over.
 */
export function showTable(userId: number, showVendorId: number, picked: { booth: readonly number[]; bag: readonly number[] }, at: Clock = new Date()): number {
  assertActive(userId);
  const vendor = getVendor(showVendorId);
  const show = vendor && getShow(vendor.show_id);
  if (!vendor || !show) throw new NotFoundError("That vendor is no longer at this show");
  if (vendor.user_id === userId) throw new NotAllowedError("This is your own booth");
  assertReach(userId, vendor.user_id);
  const closed = closedText(show, vendor.id, getRegistration(userId, show.id) !== null, at);
  if (closed) throw new ValidationError(closed);
  const all = findAll(userId, show, vendor, at);
  const booth = new Set(cleanIds(picked.booth)), bag = new Set(cleanIds(picked.bag));
  const atBooth = (c: TalkCard) => booth.has(c.show_card_id!);
  // Picked first, cut after: a ticked card is not lost because a stronger match came in since the page was loaded.
  const found = cut({ here: all.here.filter(atBooth), bag: all.bag.filter((c) => bag.has(c.card_id)) });
  const cards = [...found.here, ...found.bag];
  if (!cards.length) throw new ValidationError("Leave at least one card ticked to show them something");
  const db = getDb();
  const now = msAt(at);
  return tx(() => {
    forgetOld(at);
    // Showing the same list again is one list. Only the number is kept.
    const before = new Set((db.prepare("SELECT k.show_card_id AS id FROM handshake_cards k JOIN handshakes h ON h.id = k.handshake_id WHERE h.visitor_id = ? AND h.show_vendor_id = ? AND k.show_card_id IS NOT NULL")
      .all(userId, vendor.id) as { id: number }[]).map((r) => r.id));
    const count = db.prepare("INSERT INTO handshake_counts (show_card_id, lists) VALUES (?, 1) ON CONFLICT (show_card_id) DO UPDATE SET lists = lists + 1");
    for (const c of cards) if (c.show_card_id !== null && !before.has(c.show_card_id)) count.run(c.show_card_id);
    // They are at this table now, so not at the last one.
    db.prepare("DELETE FROM handshakes WHERE visitor_id = ?").run(userId);
    const id = Number(
      db.prepare("INSERT INTO handshakes (show_vendor_id, visitor_id, started_at, expires_at) VALUES (?, ?, ?, ?)")
        .run(vendor.id, userId, new Date(now).toISOString(), new Date(now + TABLE_MINUTES * 60_000).toISOString()).lastInsertRowid,
    );
    const add = db.prepare("INSERT INTO handshake_cards (handshake_id, card_id, show_card_id, reason) VALUES (?, ?, ?, ?)");
    for (const c of cards) add.run(id, c.card_id, c.show_card_id, c.reason);
    return id;
  });
}

/** "Ask them to hold these": the ticked cards from their own list with this vendor, as one request. It needs no list on the vendor's screen, and no open doors. */
export function askAtTable(userId: number, showVendorId: number, showCardIds: readonly number[], at: Clock = new Date()): number {
  assertActive(userId);
  const vendor = getVendor(showVendorId), show = vendor && getShow(vendor.show_id);
  if (!vendor || !show || showPhase(show, at) === "past") throw new NotFoundError("That vendor is no longer at this show");
  const picked = new Set(cleanIds(showCardIds));
  return requestTogether(userId, findAll(userId, show, vendor, at).here.filter((c) => c.hold && picked.has(c.show_card_id!)).map((c) => c.show_card_id!)).length;
}

/** Lists whose time ran out are deleted, not kept. */
function forgetOld(at: Clock): void {
  getDb().prepare("DELETE FROM handshakes WHERE expires_at <= ?").run(new Date(msAt(at)).toISOString());
}

/** Either of the two ends it. Nothing happens when it has ended already (the other one tapped too) or is not theirs. */
export function endTable(userId: number, tableId: number): void {
  getDb()
    .prepare("DELETE FROM handshakes WHERE id = ? AND (visitor_id = ? OR show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?))")
    .run(tableId, userId, userId);
}

/** Vendor: whether visitors are told which of their own cards you are looking for at this show. */
export function setQuiet(userId: number, showId: number, quiet: boolean): void {
  assertActive(userId);
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You have no booth at this show");
  if (quiet) getDb().prepare("INSERT OR IGNORE INTO handshake_quiet (show_vendor_id) VALUES (?)").run(reg.id);
  else getDb().prepare("DELETE FROM handshake_quiet WHERE show_vendor_id = ?").run(reg.id);
}
export function quietAt(userId: number, showId: number): boolean {
  const reg = getRegistration(userId, showId);
  return reg !== null && isQuiet(reg.id);
}

// ---------------------------------------------------------------- the list both look at

/** open: nothing agreed yet. The rest say what became of it between these two, or that it is gone. */
export type TableState = "open" | "asked" | "held" | "offer" | "agreed" | "done" | "other" | "gone";
export type TableCard = TalkFields & {
  card_id: number;
  show_card_id: number | null;
  location: CardLocation | null;
  value: MarketValue | null;
  why: string;
  state: TableState;
  /** In words for whoever is looking. "" while it is open. */
  says: string;
  can: { trade: boolean; hold: boolean; sell: boolean };
};
export interface TableView {
  id: number;
  show: Pick<Show, "id" | "slug" | "name" | "timezone">;
  show_vendor_id: number;
  booth: string;
  i_am_vendor: boolean;
  other_name: string;
  expires_at: string;
  /** From the vendor's case, and from the visitor's bag. */
  case_cards: TableCard[];
  bag_cards: TableCard[];
  /** Proposals between the two that are waiting or agreed, whoever's booth they are about. */
  trades: { id: number; thread_id: number; status: "pending" | "accepted"; i_proposed: boolean }[];
}

function toView(t: TableRow, viewerId: number): TableView {
  const db = getDb();
  const show = getShow(t.show_id)!;
  const iAmVendor = t.vendor_id === viewerId;
  const them = (db.prepare("SELECT name FROM users WHERE id = ?").get(iAmVendor ? t.visitor_id : t.vendor_id) as { name: string }).name;
  const rows = db.prepare("SELECT card_id, show_card_id, reason, outcome FROM handshake_cards WHERE handshake_id = ? ORDER BY rowid").all(t.id) as {
    card_id: number; show_card_id: number | null; reason: string; outcome: string;
  }[];
  const why = (side: Side, reason: string) => words(side, reason)[iAmVendor ? 1 : 0];
  const pair = pairTrades(t.visitor_id, t.vendor_id, t.show_id);
  const values = ownValues(rows.map((r) => r.card_id));

  // A conversation holds one waiting proposal, and a trade goes to the conversation about its first card from the case. These
  // cards can only join by answering the proposal that is already there.
  const waiting = new Set(
    (db.prepare(
      `SELECT th.show_card_id AS id FROM trades t JOIN threads th ON th.id = t.thread_id
       WHERE t.status = 'pending' AND th.show_card_id IS NOT NULL AND th.starter_id = ? AND th.vendor_id = ?`,
    ).all(t.visitor_id, t.vendor_id) as { id: number }[]).map((r) => r.id),
  );
  const reasons = new Map(rows.flatMap((r) => (r.show_card_id === null ? [] : [[r.show_card_id, r] as const])));
  const case_cards = getCaseEntries([...reasons.keys()]).map((e): TableCard => {
    const row = reasons.get(e.show_card_id)!;
    const last = db.prepare("SELECT status, outcome, updated_at FROM reservations WHERE show_card_id = ? AND requester_id = ? ORDER BY id DESC LIMIT 1").get(e.show_card_id, t.visitor_id) as { status: string; outcome: string; updated_at: string } | undefined;
    const trades = pair.filter((p) => p.show_card_id === e.show_card_id).map((p) => p.status);
    let state = "open" as TableState, says = "";
    const set = (s: TableState, text: string) => { state = s; says = text; };
    if (e.status === "sold" || e.status === "traded") {
      // A hold that ended before today's talk says nothing about who has the card now.
      const theirs = row.outcome === "sold" || (last?.status === "completed" && (last.outcome === "sold" || last.outcome === "traded") && last.updated_at >= t.started_at) || (e.status === "traded" && trades.includes("completed"));
      const word = e.status === "sold" ? "Sold" : "Traded";
      if (theirs) set("done", `${word} to ${iAmVendor ? them : "you"}`);
      else set("gone", iAmVendor ? word : `${word} to someone else`);
    } else if (trades.includes("accepted")) set("agreed", "In your agreed trade");
    else if (last?.status === "confirmed") set("held", iAmVendor ? `Held for ${them}` : "Held for you");
    else if (lotTag(e.show_card_id)) set("other", "Goes together with others in a lot");
    else if (e.status === "reserved") set("other", iAmVendor ? "You are holding it for someone else" : "Held for someone else right now");
    else if (trades.includes("pending")) set("offer", "In the open proposal");
    else if (last?.status === "pending") set("asked", iAmVendor ? "They asked you to hold it" : "You asked them to hold it");
    const mine = state === "open" || state === "asked" || state === "held";
    return {
      ...fieldsOf(e), card_id: e.id, show_card_id: e.show_card_id, location: e.location, value: values[e.id] ?? null, why: why("booth", row.reason), state, says,
      can: {
        trade: mine && !waiting.has(e.show_card_id) && (iAmVendor ? e.intent !== "pc" : openToTrade(e.intent)),
        hold: e.intent !== "pc" && (state === "open" || (iAmVendor && state === "asked")),
        sell: iAmVendor && mine && e.intent !== "pc",
      },
    };
  });

  const bagRows = new Map(rows.filter((r) => r.show_card_id === null).map((r) => [r.card_id, r]));
  const own = chunks([...bagRows.keys()]).flatMap(
    (ids) =>
      db.prepare(
        `SELECT c.*, t.text AS text FROM cards c JOIN card_search t ON t.card_id = c.id
         WHERE c.owner_id = ? AND (c.intent <> 'pc' OR ?) AND c.id IN (${placeholders(ids.length)})`,
      ).all(t.visitor_id, iAmVendor ? 0 : 1, ...ids) as (Card & { text: string })[],
  );
  const order = [...bagRows.keys()];
  own.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // The vendor's own list, in the vendor's own words. The visitor never gets these.
  const wanted = iAmVendor ? lookingFor(t.vendor_id, t.show_id, own.map((c) => ({ ...c, card_id: c.id }))) : null;
  const unavailable = unavailableCollectionCards(own.map((c) => c.id), { receiverId: t.vendor_id });
  const bag_cards = own.map((c): TableCard => {
    const trades = pair.filter((p) => p.side === "attendee" && p.card_id === c.id).map((p) => (p.status === "completed" && !p.says ? "accepted" : p.status));
    let state: TableState = "open", says = "";
    // Called done by the vendor alone, it is still in the trade.
    if (trades.includes("accepted")) [state, says] = ["agreed", "In your agreed trade"];
    else if (trades.includes("completed") && unavailable.has(c.id)) [state, says] = ["done", `Traded to ${iAmVendor ? "you" : them}`];
    // Their other deals are not the vendor's business.
    else if (unavailable.has(c.id)) [state, says] = ["gone", iAmVendor ? "No longer available" : `This card ${unavailable.get(c.id)}`];
    else if (trades.includes("pending")) [state, says] = ["offer", "In the open proposal"];
    const reason = bagRows.get(c.id)!.reason;
    return {
      ...fieldsOf(c), card_id: c.id, show_card_id: null, location: null, value: values[c.id] ?? null, why: wanted?.get(c.id)?.own ?? why("bag", reason), state, says,
      can: { trade: state === "open" && c.intent !== "pc", hold: false, sell: false },
    };
  });

  const trades = db
    .prepare(
      `SELECT id, thread_id, status, proposer_id FROM trades WHERE show_id = ? AND status IN ('pending','accepted')
       AND ((attendee_id = ? AND vendor_id = ?) OR (attendee_id = ? AND vendor_id = ?)) ORDER BY status = 'accepted', id DESC`,
    )
    .all(t.show_id, t.visitor_id, t.vendor_id, t.vendor_id, t.visitor_id) as { id: number; thread_id: number; status: "pending" | "accepted"; proposer_id: number }[];
  return {
    id: t.id, show: { id: show.id, slug: show.slug, name: show.name, timezone: show.timezone }, show_vendor_id: t.show_vendor_id,
    booth: getRegistration(t.vendor_id, t.show_id)?.booth ?? "", i_am_vendor: iAmVendor, other_name: them, expires_at: t.expires_at, case_cards, bag_cards,
    trades: trades.map(({ proposer_id, ...x }) => ({ ...x, i_proposed: proposer_id === viewerId })),
  };
}

/** The list this visitor is showing at this booth, or null. */
export function myTable(userId: number, showVendorId: number, at: Clock = new Date()): TableView | null {
  const [t] = openTables("h.visitor_id = ? AND h.show_vendor_id = ?", [userId, showVendorId], at);
  return t ? toView(t, userId) : null;
}

/** Everybody showing this vendor a list at this show, first come first. Whoever is signed in to the account sees the same. */
export function tablesAt(userId: number, showId: number, at: Clock = new Date()): TableView[] {
  forgetOld(at);
  return openTables("sv.user_id = ? AND sv.show_id = ?", [userId, showId], at).map((t) => toView(t, userId));
}

/** Changes whenever anything on these lists does. A phone asks for this every few seconds and reloads only when it is new. */
export function tableVersion(views: readonly (TableView | null)[]): string {
  let h = 2166136261;
  for (const c of JSON.stringify(views)) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return (h >>> 0).toString(36);
}

// ---------------------------------------------------------------- agreeing on something

function shownCard(userId: number, tableId: number, showCardId: number, at: Clock): { table: TableRow; entry: CaseEntry } {
  const table = openTable(userId, tableId, at);
  if (!table) throw new ValidationError("This list has ended");
  if (!getDb().prepare("SELECT 1 FROM handshake_cards WHERE handshake_id = ? AND show_card_id = ?").get(tableId, showCardId)) throw new NotFoundError("That card is not on this list");
  const [entry] = getCaseEntries([showCardId]);
  if (entry.intent === "pc") throw new ValidationError("That card is not for sale");
  assertLoose([showCardId], table.vendor_id === userId);
  return { table, entry };
}
/** Every copy there is of it. */
const heldByOther = (showCardId: number, visitorId: number, copies: number) =>
  (getDb().prepare("SELECT COALESCE(SUM(copies), 0) AS n FROM reservations WHERE show_card_id = ? AND requester_id <> ? AND status = 'confirmed'").get(showCardId, visitorId) as { n: number }).n >= Math.max(1, copies);

/** Hold a card on the list. The visitor asks, as on the card's page; the vendor, who has them in front of them, just does it. */
export function holdAtTable(userId: number, tableId: number, showCardId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const { table, entry } = shownCard(userId, tableId, showCardId, at);
    const open = getMyOpenReservation(table.visitor_id, showCardId);
    if (table.visitor_id === userId) {
      // Asking again would wipe what they wrote the first time.
      if (!open) requestReservation(userId, showCardId, "Asked at the table.", "", true);
      return;
    }
    if (open?.status === "confirmed") return;
    if (heldByOther(showCardId, table.visitor_id, entry.lent ? 1 : entry.quantity - asideOf(showCardId))) throw new ValidationError(`You are holding ${entry.name} for someone else. Release it in your case first`);
    confirmReservation(userId, (open ?? requestReservation(table.visitor_id, showCardId, "Held at the table.", "", true)).id);
  });
}

/** Vendor: this visitor bought it. Tapping twice, or on two phones, is the same as once. */
export function sellAtTable(userId: number, tableId: number, showCardId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    // One of several was sold from this list already, and the list names that copy now (./copies.ts).
    if (getDb().prepare("SELECT 1 FROM handshake_cards h JOIN cards c ON c.id = h.card_id JOIN show_cards sc ON sc.card_id = c.copy_of WHERE h.handshake_id = ? AND h.outcome = 'sold' AND sc.id = ?").get(tableId, showCardId)) return;
    const { table, entry } = shownCard(userId, tableId, showCardId, at);
    if (table.vendor_id !== userId) throw new NotAllowedError("Only the vendor can mark a card as sold");
    const db = getDb();
    if (entry.status === "sold" || entry.status === "traded") {
      const { outcome } = db.prepare("SELECT outcome FROM handshake_cards WHERE handshake_id = ? AND show_card_id = ?").get(tableId, showCardId) as { outcome: string };
      if (outcome === "sold") return;
      throw new ValidationError(`${entry.name} has already been ${entry.status}`);
    }
    if (heldByOther(showCardId, table.visitor_id, entry.lent ? 1 : entry.quantity - asideOf(showCardId))) throw new ValidationError(`You are holding ${entry.name} for someone else. Release it in your case first`);
    const open = getMyOpenReservation(table.visitor_id, showCardId);
    let went: number;
    if (open) {
      if (open.status === "pending") confirmReservation(userId, open.id);
      went = completeReservation(userId, open.id, "sold").show_card_id;
    } else went = applyShowCardStatus(showCardId, "sold", { confirmedTo: "declined" });
    db.prepare("UPDATE handshake_cards SET outcome = 'sold', show_card_id = ?, card_id = (SELECT card_id FROM show_cards WHERE id = ?) WHERE handshake_id = ? AND show_card_id = ?").run(went, went, tableId, showCardId);
  });
}

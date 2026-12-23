// The next show's shopping list. A vendor in one room, with a later show coming up: which cards in this room do people going to
// that show want while nobody brings one, and which of the vendor's own cards should come along.
import { getDb } from "@/lib/db";
import { boothIndex, matchBooths } from "@/lib/floormap";
import { showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import { stepsFrom } from "@/lib/route/steps";
import type { Card, CaseEntry, Show } from "@/lib/types";
import { answerAsk, askersAt } from "./asks";
import { DEMAND_COLUMNS, DEMAND_JOINS, MIN_PEOPLE, pullOf, sameCardKey, unmetDemand, type DemandCard, type Pull, type Wish } from "./demand";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { HANDED } from "./handed";
import { getShowMap } from "./maps";
import { getCaseEntries, marketValues, type MarketValue } from "./market";
import { comingTo } from "./set-room";
import { getShow } from "./shows";
import { chunks, placeholders } from "./util";
import { getRegistration, listMyShows, type MyShow } from "./vendors";
import { addManyToWalk } from "./walk";
import { assertActive } from "./standing";

/** Lines on one list. A walk with more to buy than this is not a plan. */
export const MAX_FINDS = 30;
/** Other cards named under a line. */
export const MAX_OPTIONS = 3;

export interface FindCard<T> { card: T; people: number; value: MarketValue | null; /** About how many steps away its booth is. */ steps: number | null }
/** One thing the next crowd wants. `pick` answers it best; `others` would do for the same people or some of them. */
export interface Find<T> extends Pick<Pull, "people" | "ways"> { pick: FindCard<T>; others: FindCard<T>[]; /** Others left out. */ more: number }
export type OwnFind = Card & { /** Set when it is in the next show's case, listed as staying home. */ show_card_id: number | null };

export interface ShoppingList {
  room: Show;
  phase: ShowPhase;
  /** The show it is for. Null: this vendor is not signed up for a later one. */
  next: MyShow | null;
  /** Every later show they are signed up for, soonest first. */
  shows: MyShow[];
  /** Cards at other booths in this room. Empty once the room is closed. */
  buy: Find<CaseEntry>[];
  buyMore: number;
  /** Their own cards that are not going to be at the next show, as far as its case says. */
  bring: Find<OwnFind>[];
  bringMore: number;
  /** Where steps are counted from: a booth, or "" for the entrance. Null when the map cannot say. */
  from: { label: string; own: boolean } | null;
}

interface Ranked<C> { card: C; wishes: readonly Wish[]; pull: Pull; steps: number | null }
interface Lead<C> { first: Ranked<C>; all: Set<Wish>; others: Ranked<C>[] }

/** Strongest first. A card that serves the same people as one above it, or some of them, goes under that one: buying both helps nobody twice. */
function leadsOf<C extends DemandCard>(wanted: ReadonlyMap<C, readonly Wish[]>, stepsTo: (c: C) => number | null): Lead<C>[] {
  const ranked = [...wanted].flatMap(([card, wishes]): Ranked<C>[] => {
    const pull = pullOf(wishes);
    return pull ? [{ card, wishes, pull, steps: stepsTo(card) }] : [];
  });
  ranked.sort((a, b) => b.pull.score - a.pull.score || b.pull.people - a.pull.people || (a.steps ?? Infinity) - (b.steps ?? Infinity) || a.card.card_id - b.card.card_id);
  const leads: Lead<C>[] = [];
  const by = new Map<Wish, Lead<C>[]>();
  for (const r of ranked) {
    const under = by.get(r.wishes[0])?.find((l) => r.wishes.every((w) => l.all.has(w)));
    if (under) { under.others.push(r); continue; }
    const lead: Lead<C> = { first: r, all: new Set(r.wishes), others: [] };
    leads.push(lead);
    for (const w of lead.all) by.set(w, [...(by.get(w) ?? []), lead]);
  }
  return leads;
}

function toFinds<C extends DemandCard, T extends { id: number }>(leads: readonly Lead<C>[], load: (cards: C[]) => Map<C, T>): Find<T>[] {
  const shown = leads.slice(0, MAX_FINDS).map((l) => ({ ...l, others: l.others.slice(0, MAX_OPTIONS), more: Math.max(0, l.others.length - MAX_OPTIONS) }));
  const cards = load(shown.flatMap((l) => [l.first, ...l.others].map((r) => r.card)));
  const values = marketValues([...cards.values()].map((c) => c.id));
  const toCard = (r: Ranked<C>): FindCard<T>[] => {
    const card = cards.get(r.card);
    return card ? [{ card, people: r.pull.people, value: values[card.id] ?? null, steps: r.steps }] : [];
  };
  return shown.flatMap((l): Find<T>[] => {
    const [pick] = toCard(l.first);
    return pick ? [{ people: l.first.pull.people, ways: l.first.pull.ways, pick, others: l.others.flatMap(toCard), more: l.more }] : [];
  });
}

type RoomCard = DemandCard & { show_card_id: number; booth: string };
type HomeCard = DemandCard & { intent: Card["intent"]; held: number; show_card_id: number | null; away: number };

/** Every card at another booth here that this vendor could walk away with. */
function buyable(userId: number, showId: number): RoomCard[] {
  return getDb()
    .prepare(
      `SELECT ${DEMAND_COLUMNS}, sc.id AS show_card_id, sv.booth AS booth
       FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id ${DEMAND_JOINS}
       WHERE sv.show_id = ? AND sv.removed_at = '' AND sv.user_id <> ? AND sc.location <> 'off_site' AND c.intent <> 'pc'
         AND (sc.status = 'available' OR (sc.status = 'reserved' AND EXISTS
           (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.requester_id = ? AND r.status = 'confirmed')))
       ORDER BY sc.id`,
    )
    .all(showId, userId, userId) as RoomCard[];
}

/** Everything this vendor still has, and where it stands for the next show. */
function stillMine(userId: number, nextId: number): HomeCard[] {
  return getDb()
    .prepare(
      `SELECT ${DEMAND_COLUMNS}, c.intent AS intent, n.id AS show_card_id, (n.id IS NULL OR n.location = 'off_site') AS away,
              EXISTS (SELECT 1 FROM show_cards h WHERE h.card_id = c.id AND h.status = 'reserved') AS held
       FROM cards c ${DEMAND_JOINS}
       LEFT JOIN show_cards n ON n.card_id = c.id AND n.show_vendor_id = (SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?)
       WHERE c.owner_id = ? AND c.quantity > 0 AND (n.id IS NULL OR n.status IN ('available','reserved'))
         AND NOT (c.quantity <= 1 AND EXISTS (SELECT 1 FROM show_cards g WHERE g.card_id = c.id AND g.status IN ('sold','traded')))
         AND NOT ${HANDED("c")} ORDER BY c.id`,
    )
    .all(nextId, userId, userId) as HomeCard[];
}

/** How far each booth is from where the vendor is: the booth they last said they are at on their walk today, else their own table. */
function distances(userId: number, room: Show, phase: ShowPhase, at: Clock): { from: ShoppingList["from"]; to: (booth: string) => number | null } {
  const map = getShowMap(room.id);
  if (!map) return { from: null, to: () => null };
  const index = boothIndex(map.booths.map((b) => b.label));
  const walk = phase === "live"
    ? (getDb().prepare("SELECT here FROM walks WHERE user_id = ? AND show_id = ? AND day = ?").get(userId, room.id, showToday(room.timezone, at)) as { here: string } | undefined)
    : undefined;
  const own = matchBooths(getRegistration(userId, room.id)?.booth ?? "", index);
  const here = walk?.here && walk.here !== "@" ? matchBooths(walk.here, index) : [];
  const entrance = walk?.here === "@";
  const start = here.length ? here : entrance ? null : own;
  if (start && !start.length) return { from: null, to: () => null };
  const steps = stepsFrom(map, start);
  const known = new Map<string, number | null>();
  return {
    from: { label: start?.[0] ?? "", own: start !== null && own.includes(start[0]) },
    to: (booth) => {
      if (!known.has(booth)) known.set(booth, steps(matchBooths(booth, index)));
      return known.get(booth)!;
    },
  };
}

/** The later shows a list made in this room can be for. */
function laterShows(userId: number, room: Show, at: Clock): MyShow[] {
  const over = showPhase(room, at) === "past";
  return listMyShows(userId).filter((s) => s.id !== room.id && showPhase(s, at) !== "past" && (over || s.starts_on > room.starts_on));
}

/** Vendors at this show only. `forShowId`: one of their later shows; otherwise the soonest. */
export function shoppingList(userId: number, roomId: number, forShowId?: number, at: Clock = new Date()): ShoppingList {
  const room = getShow(roomId);
  if (!room) throw new NotFoundError("Show not found");
  if (!getRegistration(userId, roomId)) throw new NotAllowedError("You are not a vendor at this show");
  const phase = showPhase(room, at);
  const shows = laterShows(userId, room, at);
  const next = shows.find((s) => s.id === forShowId) ?? shows[0] ?? null;
  const out: ShoppingList = { room, phase, next, shows, buy: [], buyMore: 0, bring: [], bringMore: 0, from: null };
  if (!next) return out;

  const mine = stillMine(userId, next.id);
  // On hold for somebody: it may be gone by then, so it is neither an answer nor a suggestion.
  const could = mine.filter((c) => c.intent !== "pc" && c.away && !c.held);
  const have = new Set(mine.map((c) => `${sameCardKey(c)}|${c.grader}|${c.grade}`));
  const room_cards = phase === "past" ? [] : buyable(userId, roomId).filter((c) => !have.has(`${sameCardKey(c)}|${c.grader}|${c.grade}`));
  const wanted = unmetDemand<RoomCard | HomeCard>(userId, next.id, [...could, ...room_cards]);

  const own = new Map(could.flatMap((c) => (wanted.has(c) ? [[c, wanted.get(c)!] as const] : [])));
  // What they can answer with a card of their own is no reason to buy one.
  const answered = new Set([...own.values()].flat());
  const open = new Map(room_cards.flatMap((c) => {
    const left = wanted.get(c)?.filter((w) => !answered.has(w));
    return left?.length ? [[c, left] as const] : [];
  }));

  const way = open.size ? distances(userId, room, phase, at) : { from: null, to: () => null };
  const buy = leadsOf(open, (c) => way.to(c.booth));
  const bring = leadsOf(own, () => null);
  out.from = way.from;
  out.buy = toFinds(buy, (cards) => {
    const entries = new Map(getCaseEntries(cards.map((c) => c.show_card_id)).map((e) => [e.show_card_id, e]));
    return new Map(cards.flatMap((c) => { const e = entries.get(c.show_card_id); return e ? [[c, e] as const] : []; }));
  });
  out.bring = toFinds(bring, (cards) => {
    const rows = new Map(chunks(cards.map((c) => c.card_id)).flatMap((ids) =>
      getDb().prepare(`SELECT * FROM cards WHERE owner_id = ? AND id IN (${placeholders(ids.length)})`).all(userId, ...ids) as Card[]).map((c) => [c.id, c]));
    return new Map(cards.flatMap((c) => { const row = rows.get(c.card_id); return row ? [[c, { ...row, show_card_id: c.show_card_id }] as const] : []; }));
  });
  out.buyMore = Math.max(0, buy.length - MAX_FINDS);
  out.bringMore = Math.max(0, bring.length - MAX_FINDS);
  return out;
}

/** "Add to my walk", for cards to buy for a later show. The walk says what they are for. */
export function walkToBuy(userId: number, roomId: number, forShowId: number, showCardIds: readonly number[], at: Clock = new Date()): { added: number; full: boolean } {
  if (!getRegistration(userId, forShowId)) throw new NotAllowedError("You are not signed up for that show");
  const db = getDb();
  const personal = new Set(chunks(showCardIds).flatMap((ids) =>
    (db.prepare(`SELECT sc.id AS id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.intent = 'pc' AND sc.id IN (${placeholders(ids.length)})`).all(...ids) as { id: number }[]).map((r) => r.id)));
  const ids = showCardIds.filter((id) => !personal.has(id));
  if (!ids.length) throw new ValidationError("That card is not for sale");
  return addManyToWalk(userId, roomId, ids, at, forShowId);
}

/** "Bring it": into the next show's case, for the people there who want it. `told`: how many have an alert, 0 while that is fewer than MIN_PEOPLE. */
export function bringToNext(userId: number, showId: number, cardId: number): { told: number } {
  assertActive(userId);
  const { told } = answerAsk(userId, showId, cardId, "on_floor");
  return { told: told >= MIN_PEOPLE ? told : 0 };
}

/**
 * Choosing shows: how many people going to each of these are looking for a card this vendor owns, that no case there offers yet.
 * Only cards that MIN_PEOPLE different people want count, as everywhere: with a minimum on the sum alone, somebody could add a card,
 * watch the number, and learn what one person is after. Shows without such a card are left out.
 */
export function peopleLooking(userId: number, showIds: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  const db = getDb();
  const after = new Set((db.prepare("SELECT user_id AS id FROM wants WHERE paused = 0 UNION SELECT user_id FROM set_chases WHERE status = 'on' UNION SELECT user_id FROM bring_requests").all() as { id: number }[]).map((r) => r.id));
  const inCase = db.prepare("SELECT sc.card_id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND sv.show_id = ? AND sc.location <> 'off_site'");
  let mine: HomeCard[] | undefined;
  for (const id of showIds) {
    // Most shows end here: too few of those coming have said what they are after.
    if (Math.max(comingTo(id).filter((u) => u !== userId && after.has(u)).length, new Set(askersAt(id).flatMap((q) => [...q.askers])).size) < MIN_PEOPLE) continue;
    // Read once for all shows; show 0 is nobody's.
    mine ??= stillMine(userId, 0).filter((c) => c.intent !== "pc" && !c.held);
    const there = new Set((inCase.all(userId, id) as { id: number }[]).map((r) => r.id));
    const could = mine.filter((c) => !there.has(c.card_id));
    const wishes = new Set([...unmetDemand(userId, id, could).values()].filter((w) => pullOf(w)).flat());
    const all = pullOf([...wishes]);
    if (all) out.set(id, all.people);
  }
  return out;
}

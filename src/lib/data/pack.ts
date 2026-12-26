// The packing list: what goes in the car for one show, and afterwards what goes back home.
// Ranked by what people are waiting for, not by name or value. show_cards.location stays the one truth about where a card
// is, so a tick here goes through setLocation / setStatus / addCardsToCase and the public case follows.
import { SameDayError, comesAlong, saying } from "./same-day";
import type { SameAnswer, SameAsk } from "@/lib/same-day";
import { copiesGone, lastCopy } from "./copies";
import { getDb } from "@/lib/db";
import { nowIso, showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import type { Card, CardLocation, CaseEntry, Show, ShowCardStatus } from "@/lib/types";
import { calledThatDay } from "./called";
import { answerBring, bringVisitors, settleBring, visitText, type BringVisitor } from "./bring";
import { addCardsToCase, getCase, setLocation, setStatus } from "./case";
import { holdsIn, ownCards, ticksIn, type PackMark as Mark } from "./case-desk";
import { tradedFor } from "./took-in";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { HANDED, MARKED_GONE } from "./handed";
import { tellHome } from "./hold-news";
import { lotTags } from "./lot-guard";
import { caseValues, marketValues, type MarketValue } from "./market";
import { completeReservation } from "./reservations";
import { getShow } from "./shows";
import { sightingAsksFor } from "./sightings";
import { chunks, placeholders, tx } from "./util";
import { getRegistration } from "./vendors";
import { enough } from "./small-groups";
import { wantMatcher } from "./want-match";
import { wantedBy } from "./wants";
import { assertActive } from "./standing";
import { asidesIn } from "./aside";
import { asideLine, type AsideNote } from "@/lib/aside-words";

/** todo: not decided. packed: in the box. home: staying home. */
export type PackState = "todo" | "packed" | "home";
/** must: a promise breaks without it. asked: somebody is waiting to see it. rest: nobody asked. */
export type PackGroup = "must" | "asked" | "rest";

export type PackCard = Pick<
  Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url" | "intent"
> & { card_id: number; value: MarketValue | null };

export interface PackItem extends PackCard {
  show_card_id: number;
  location: CardLocation;
  status: ShowCardStatus;
  state: PackState;
  group: PackGroup;
  /** Why it is here, strongest first, in plain words. */
  reasons: string[];
  /** Who has a hold or an agreed trade on it: leaving it home or selling it breaks that. */
  promised: string[];
  /** Put aside by hand: how many of `reasons`, right after those of `promised`, say for whom, until when and who did it. */
  put?: number;
  /** People still expected who asked for it, and how many of them have no answer yet. */
  askers: number;
  waiting: number;
  /** Packing up: back in the box. */
  back: boolean;
  /** Packing up: an agreed trade that nobody marked done. */
  open_trade: boolean;
  /** Packing up: it was on last call today, and nobody has said it went. */
  last_call: boolean;
  /** Several copies: how many are left, and those that went from here (./copies.ts). */
  copies?: number;
  /** How many of them the vendor put aside by hand. */
  aside?: number;
  /** Several copies, and more of them kept for the people in `promised` than there are of those: how many. */
  kept?: number;
  went?: { n: number; last: number };
}
/** A card of yours that is not in the case, though people at this show are hunting it. */
export interface PackSuggestion extends PackCard { reasons: string[]; people: number }

/** `came`: what came in for it (./took-in.ts). */
export interface Gone { show_card_id: number; name: string; status: "sold" | "traded"; came?: string }
export interface PackList {
  show: Show;
  phase: ShowPhase;
  show_vendor_id: number;
  /** Cards still to be had, in packing order. */
  items: PackItem[];
  suggestions: PackSuggestion[];
  /** Sold and traded cards: nothing to pack, nothing to take home. */
  sold: number;
  traded: number;
  /** The same by name, the latest first. */
  gone: Gone[];
  /** When this was read (server clock). A tick saved later than this is newer than the list. */
  read_at: string;
}

const SUGGESTIONS = 12;
// How much one person counts. Somebody on their way beats a request to hold, which beats a want list that may be a year old.
const WEIGHT = { visit: 10, pending: 6, want: 2 };

function registration(userId: number, showId: number) {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  return { show, reg };
}

/** Friday's "back in the box" does not count on Saturday: the card came out again. After the last day it stays. */
function isBack(m: Mark | undefined, show: Show, today: string): boolean {
  return Boolean(m?.back_day) && (m!.back_day === today || m!.back_day >= show.ends_on);
}

interface Hold { show_card_id: number; person: number; name: string; eta: string; status: "pending" | "confirmed"; updated_at: string; trade: number; loop: number; copies: number }
/** Open reservations in this case, each with whether an agreed trade stands behind it. */
function openHolds(showVendorId: number): Map<number, Hold[]> {
  const open = holdsIn(showVendorId).filter((r) => r.status === "pending" || r.status === "confirmed");
  if (!open.length) return new Map();
  const agreed = new Map((getDb()
    .prepare(
      `SELECT r.id AS id,
              EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id
                      WHERE tc.show_card_id = r.show_card_id AND tc.side = 'vendor' AND t.status = 'accepted' AND t.attendee_id = r.requester_id) AS trade,
              EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.reservation_id = r.id AND l.status = 'agreed') AS loop
       FROM reservations r WHERE r.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(open.map((r) => r.id))) as { id: number; trade: number; loop: number }[]).map((r) => [r.id, r]));
  const out = new Map<number, Hold[]>();
  // An agreed loop is as firm as an agreed trade.
  for (const r of open) {
    const { trade, loop } = agreed.get(r.id)!;
    out.set(r.show_card_id, [...(out.get(r.show_card_id) ?? []), { show_card_id: r.show_card_id, person: r.requester_id, name: r.requester_name, eta: r.eta, status: r.status as Hold["status"], updated_at: r.updated_at, trade: trade || loop, loop, copies: r.copies }]);
  }
  return out;
}

/** Card id -> the people (user ids) whose want lists match it, where they are enough to be mentioned. For the vendor's eyes only as a number. */
function hunters(userId: number, show: Show, phase: ShowPhase): Map<number, Set<number>> {
  if (phase === "past") return new Map();
  return wantedBy(userId, show.id, wantMatcher(ownCards(userId)));
}

const said = (eta: string) => (eta ? ` (“${eta}”)` : "");
const fields = (c: Card): PackCard => ({
  card_id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
  condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url, intent: c.intent, value: null,
});

interface Demand { group: PackGroup; reasons: string[]; promised: string[]; put: number; kept: number; score: number; soonest: string; waiting: number; trade: boolean }
/** One person counts once per card, by the strongest thing they did. */
function demandFor(e: CaseEntry, holds: readonly Hold[], visitors: readonly BringVisitor[], wanting: ReadonlySet<number>, notes: readonly AsideNote[]): Demand {
  const seen = new Set<number>();
  const reasons: string[] = [];
  const promised: string[] = [];
  let score = 0, kept = 0;
  for (const h of holds.filter((x) => x.status === "confirmed").sort((a, b) => b.trade - a.trade)) {
    seen.add(h.person);
    promised.push(h.name);
    kept += h.copies;
    reasons.push(h.loop ? `Three-way trade: it goes to ${h.name}` : h.trade ? `Agreed trade with ${h.name}` : `${h.copies > 1 ? `${h.copies} held` : "Held"} for ${h.name}${said(h.eta)}`);
  }
  const aside = e.quantity > 1 ? e.held ?? 0 : 0, reservedByHand = aside > 0 || (e.status === "reserved" && !promised.length && !e.away);
  const rest = reservedByHand ? Math.max(0, (aside || 1) - notes.length) : 0;
  const put = reservedByHand ? [...notes.map(asideLine), ...(rest ? [aside ? `You put ${rest === 1 ? "one" : rest}${notes.length ? " more" : ""} aside` : "You marked it on hold"] : [])] : [];
  reasons.push(...put);
  const coming = visitors.filter((v) => !seen.has(v.user_id));
  for (const v of coming) seen.add(v.user_id);
  coming.slice(0, 2).forEach((v) => {
    const when = visitText(v);
    reasons.push(when ? `${v.name} is coming ${when} to see it` : `${v.name} is coming to see it`);
  });
  if (coming.length > 2) reasons.push(`${coming.length - 2} more ${coming.length === 3 ? "is" : "are"} coming to see it`);
  const asking = holds.filter((h) => h.status === "pending" && !seen.has(h.person));
  for (const h of asking) {
    seen.add(h.person);
    reasons.push(`${h.name} asked you to hold it${said(h.eta)}`);
  }
  // Whoever is named above is not counted again, and what is left has to be enough people by itself.
  const others = [...wanting].filter((id) => !seen.has(id)).length, lists = enough(others) ? others : 0;
  if (lists) reasons.push(`${lists} want lists match`);
  score += coming.length * WEIGHT.visit + asking.length * WEIGHT.pending + lists * WEIGHT.want;
  const first = visitors.find((v) => v.visit_day);
  return {
    group: promised.length || reservedByHand ? "must" : score ? "asked" : "rest",
    reasons, promised, put: put.length, kept, score,
    soonest: first ? `${first.visit_day} ${first.visit_time || "99"}` : "9",
    waiting: visitors.filter((v) => v.status === "waiting").length,
    trade: holds.some((h) => h.trade && h.status === "confirmed"),
  };
}

const GROUP_ORDER: Record<PackGroup, number> = { must: 0, asked: 1, rest: 2 };

/** Vendor only. Everything the packing page shows, both directions. */
export function packList(userId: number, showId: number, at?: Clock): PackList {
  const read_at = nowIso();
  const { show, reg } = registration(userId, showId);
  const phase = showPhase(show, at);
  const today = showToday(show.timezone, at);
  // Somebody else's cards are not packed into the vendor's boxes: they go back to whose they are (./lent.ts).
  const all = getCase(reg.id).filter((e) => !e.lent);
  const holds = openHolds(reg.id);
  const lots = lotTags(all.map((e) => e.show_card_id));
  const visitors = phase === "past" ? new Map<number, BringVisitor[]>() : bringVisitors(reg.id, today);
  const wanted = hunters(userId, show, phase);
  const marks = new Map(ticksIn(reg.id).packed.map((m) => [m.show_card_id, m]));
  const called = phase === "upcoming" ? new Set<number>() : calledThatDay(show, reg.id, at);

  const went = copiesGone(all), asides = asidesIn(reg.id, show, userId, at);

  const rows = all
    .filter((e) => e.status === "available" || e.status === "reserved")
    .map((e) => {
      const mine = holds.get(e.show_card_id) ?? [];
      const d = demandFor(e, mine, visitors.get(e.show_card_id) ?? [], wanted.get(e.id) ?? new Set(), asides.get(e.show_card_id) ?? []);
      const m = marks.get(e.show_card_id);
      const back = isBack(m, show, today);
      // "Leave it home" stands until somebody new is counting on the card.
      const newPromise = d.waiting > 0 || mine.some((h) => h.status === "confirmed" && h.updated_at > (m?.marked_at ?? ""));
      let state: PackState = "todo";
      if (m?.decision === "packed" && e.location !== "off_site") state = "packed";
      else if (e.location === "off_site" && (back || (m?.decision === "home" && !newPromise) || (m?.decision !== "home" && d.group === "rest"))) state = "home";
      const item: PackItem = {
        ...fields(e), show_card_id: e.show_card_id, location: e.location, status: e.status, state, group: d.group,
        reasons: lots.has(e.show_card_id) ? [...d.reasons, `Goes together in the lot “${lots.get(e.show_card_id)!.name}”`] : d.reasons,
        promised: d.promised, ...(d.put && { put: d.put }), ...(e.quantity > 1 && d.kept > d.promised.length && { kept: d.kept }), askers: visitors.get(e.show_card_id)?.length ?? 0, waiting: d.waiting, back, open_trade: d.trade,
        last_call: called.has(e.show_card_id), ...(e.quantity > 1 && { copies: e.quantity, ...(e.held && { aside: e.held }) }), ...(went.has(e.id) && { went: went.get(e.id) }),
      };
      return { item, d };
    });

  const inCase = new Set(all.map((e) => e.id));
  // Somebody who saw it at an earlier show and asked this vendor for it is heard, however few others want one.
  const saw = phase === "upcoming" ? sightingAsksFor(userId, show.id) : new Map<number, number>();
  const missing = [...new Set([...wanted.keys(), ...saw.keys()])].filter((id) => !inCase.has(id)).sort((a, b) => (wanted.get(b)?.size ?? 0) - (wanted.get(a)?.size ?? 0) || a - b);
  const offered = phase === "past" ? [] : sellable(userId, missing);
  const values = { ...caseValues(reg.id, all.map((e) => ({ card_id: e.id }))), ...marketValues(offered.map((c) => c.id)) };
  for (const { item } of rows) item.value = values[item.card_id] ?? null;
  const worth = (v: MarketValue | null) => v?.cents ?? -1;

  rows.sort(
    (a, b) =>
      GROUP_ORDER[a.d.group] - GROUP_ORDER[b.d.group] || Number(b.d.trade) - Number(a.d.trade) || b.d.score - a.d.score ||
      a.d.soonest.localeCompare(b.d.soonest) || worth(b.item.value) - worth(a.item.value) || a.item.name.localeCompare(b.item.name) || a.item.show_card_id - b.item.show_card_id,
  );
  const suggestions = offered
    .map((c): PackSuggestion => {
      const hunting = wanted.get(c.id)?.size ?? 0, people = Math.max(hunting, saw.get(c.id) ?? 0);
      return { ...fields(c), value: values[c.id] ?? null, people, reasons: [...(saw.has(c.id) ? [`${saw.get(c.id) === 1 ? "Someone" : `${saw.get(c.id)} people`} saw it at an earlier show and asked you to bring it`] : []), ...(hunting ? [`${hunting} people are hunting it`] : [])] };
    })
    .sort((a, b) => (saw.get(b.card_id) ?? 0) - (saw.get(a.card_id) ?? 0) || b.people - a.people || worth(b.value) - worth(a.value) || a.card_id - b.card_id)
    .slice(0, SUGGESTIONS);

  const over = all.filter((e) => e.status === "sold" || e.status === "traded").reverse(), came = tradedFor(userId, over.filter((e) => e.status === "traded").map((e) => e.id));

  return {
    show, phase, show_vendor_id: reg.id, items: rows.map((r) => r.item), suggestions,
    sold: all.filter((e) => e.status === "sold").length, traded: all.filter((e) => e.status === "traded").length, read_at,
    gone: over.map((e) => ({ show_card_id: e.show_card_id, name: e.name, status: e.status as Gone["status"], came: came.get(e.id) })),
  };
}

/** Of these cards, the ones worth suggesting: yours, not personal collection, and not already sold at another show. */
function sellable(userId: number, cardIds: readonly number[]): Card[] {
  return chunks(cardIds).flatMap(
    (part) =>
      getDb()
        .prepare(
          `SELECT c.* FROM cards c WHERE c.owner_id = ? AND c.intent <> 'pc' AND c.id IN (${placeholders(part.length)})
           AND NOT (c.quantity <= 1 AND ${MARKED_GONE("c")})
           AND NOT EXISTS (SELECT 1 FROM lent_cards l WHERE l.card_id = c.id AND l.state = 'in') AND NOT ${HANDED("c")}`,
        )
        .all(userId, ...part) as Card[],
  );
}

/** For the button on the case page. */
export interface PackProgress { packed: number; total: number; promisesLeft: number; waiting: number }
export function packProgress(list: Pick<PackList, "items">): PackProgress {
  const open = list.items.filter((i) => i.state !== "home");
  return {
    packed: open.filter((i) => i.state === "packed").length,
    total: open.length,
    promisesLeft: open.filter((i) => i.state === "todo" && i.group === "must").length,
    waiting: open.filter((i) => i.state === "todo").reduce((n, i) => n + i.waiting, 0),
  };
}

// ---- Ticks ----

/**
 * floor / behind: in the box, and where it will be at the booth. home: leaving it home. undo: not decided after all.
 * back / unback: packing up, in the box or not. sold / traded: it is not on the table because it went. unsold: a mis-tap.
 */
export const PACK_DOES = ["floor", "behind", "home", "undo", "back", "unback", "sold", "traded", "unsold"] as const;
export type PackDo = (typeof PACK_DOES)[number];

export interface PackTick {
  /** The card (not the case entry), so a card that is not in the case yet can be ticked too. */
  cardId: number;
  do: PackDo;
  /** A random id the browser keeps, and its own clock at the tap: puts taps from one phone in the right order. */
  device: string;
  clock: number;
  /** How long ago the tap was, for a phone that was offline. */
  ageMs: number;
  /** Several copies: how many the phone showed (./copies.ts). Then a tap is about one of them, and the next is about the next one. */
  n?: number;
  /** Whose went: that of whoever had it on hold, one the vendor had put aside, or "other": somebody had it on hold, and somebody else took it. */
  held?: boolean | "aside" | "other";
  /** With `held`: how many they took. */
  took?: number;
  /** The answer to `asks` of the first try. */
  where?: SameAnswer;
}
/** stale: somebody ticked it later on another device, and that stands. */
export interface PackResult { cardId: number; outcome: "saved" | "stale" | "failed"; message: string; /** Not put in: this is asked first (./same-day.ts). */ asks?: SameAsk }

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function applyTick(userId: number, show: Show, showVendorId: number, tick: PackTick, at?: Clock): PackResult {
  const db = getDb();
  const phase = showPhase(show, at);
  const today = showToday(show.timezone, at);
  const done = (outcome: PackResult["outcome"], message = ""): PackResult => ({ cardId: tick.cardId, outcome, message });
  const find = () =>
    db.prepare("SELECT id, location, status, lent FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(showVendorId, tick.cardId) as
      | { id: number; location: CardLocation; status: ShowCardStatus; lent: number }
      | undefined;
  const packing = tick.do === "floor" || tick.do === "behind" || tick.do === "home" || tick.do === "undo";
  if (packing && phase === "past") throw new ValidationError("This show has ended");
  const to: CardLocation = tick.do === "floor" ? "on_floor" : tick.do === "behind" ? "behind_case" : "off_site";

  let sc = find();
  if (!sc) {
    // The tap being undone may never have arrived.
    if (tick.do === "undo") return done("saved");
    if (tick.do !== "floor" && tick.do !== "behind") throw new NotFoundError("That card is not in your case any more");
    const r = saying(tick.where, () => addCardsToCase(userId, show.id, [tick.cardId], to));
    if (r.stay) return done("stale", "It stays at your other show.");
    if (r.skippedSold) throw new ValidationError("You already sold or traded that card at another show");
    sc = find()!;
  }
  if (sc.lent) throw new NotAllowedError("That card is not yours. Give it back to whose it is");
  const m = db.prepare("SELECT * FROM pack_marks WHERE show_card_id = ?").get(sc.id) as Mark | undefined;
  // Sent once more because the answer got lost: that copy is marked.
  if ((tick.n || tick.held) && m && m.device === tick.device && m.device_clock >= tick.clock) return done("saved");
  const tapped = new Date(Date.now() - Math.min(Math.max(tick.ageMs, 0), MAX_AGE_MS)).toISOString();
  if (m && (m.device === tick.device ? m.device_clock > tick.clock : m.marked_at > tapped)) return done("stale", "Changed on another device since. That later tick stands.");

  const isGone = sc.status === "sold" || sc.status === "traded";
  if (isGone && tick.do !== "sold" && tick.do !== "traded" && tick.do !== "unsold") throw new ValidationError(`That card has been ${sc.status}`);
  let decision = m?.decision ?? "";
  let backDay = m?.back_day ?? "";
  let prev: Mark["prev_location"] = m?.prev_location || sc.location;

  switch (tick.do) {
    case "floor":
    case "behind":
      decision = "packed";
      backDay = "";
      if (sc.location === "off_site") {
        const { id } = sc;
        if (!saying(tick.where, () => comesAlong(userId, show.id, tick.cardId, () => void setLocation(userId, id, to)))) return done("stale", "It stays at your other show.");
      } else if (sc.location !== to) setLocation(userId, sc.id, to);
      else settleBring([sc.id]);
      tellHome([sc.id], true);
      break;
    case "home":
      decision = "home";
      backDay = "";
      if (sc.location !== "off_site") setLocation(userId, sc.id, "off_site");
      answerBring(sc.id, "staying", at);
      tellHome([sc.id], false);
      break;
    case "undo": {
      const home = decision === "home";
      const was = prev;
      decision = "";
      backDay = "";
      prev = "";
      if (was === "off_site") answerBring(sc.id, "waiting", at);
      if (sc.location !== was) setLocation(userId, sc.id, was);
      if (home) tellHome([sc.id], true);
      break;
    }
    case "back":
      if (!backDay) prev = sc.location;
      backDay = today;
      // On the last day the public case should stop sending people to an empty table. Nobody is told "staying home": they had the show.
      // Holds, agreed trades and agreed loops stand: the card is in the box at the vendor's feet, and this page says who it is for.
      if (phase === "live" && today === show.ends_on && sc.location !== "off_site") {
        db.prepare("UPDATE bring_requests SET status = 'closed' WHERE show_card_id = ? AND status = 'coming'").run(sc.id);
        // First, because it is what tells an agreed loop that the card is packed up and not left at home.
        db.prepare("INSERT INTO pack_marks (show_card_id, back_day, marked_at) VALUES (?, ?, ?) ON CONFLICT (show_card_id) DO UPDATE SET back_day = excluded.back_day").run(sc.id, backDay, tapped);
        setLocation(userId, sc.id, "off_site", true);
      }
      break;
    case "unback":
      if (backDay && phase === "live" && sc.location === "off_site" && prev && prev !== "off_site") {
        // It never left, so this is not setLocation's "it has arrived": nobody needs an alert about a mis-tap.
        db.prepare("UPDATE bring_requests SET status = 'coming' WHERE show_card_id = ? AND status = 'closed'").run(sc.id);
        db.prepare("UPDATE show_cards SET location = ?, moved_at = '', updated_at = ? WHERE id = ?").run(prev, nowIso(), sc.id);
      }
      backDay = "";
      break;
    case "sold":
    case "traded":
      if (tick.held === "aside") setStatus(userId, sc.id, tick.do, tapped, false, tick.n, true);
      // Marked on another phone as well.
      else if (tick.held === true && (tick.n ?? 1) <= 1 && isGone) break;
      else if (tick.held === true) {
        const holds = db.prepare("SELECT id FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").all(sc.id) as { id: number }[];
        // Promised in a deal of the vendor's own, without a hold.
        if (!holds.length && (tick.n ?? 1) <= 1) setStatus(userId, sc.id, tick.do, tapped);
        else if (holds.length !== 1) throw new ValidationError("That hold has changed. Say in your case who took the card");
        else completeReservation(userId, holds[0].id, tick.do, false, tick.took);
      } else if ((tick.n ?? 1) > 1 || sc.status !== tick.do) setStatus(userId, sc.id, tick.do, tapped, false, tick.n, false, tick.held === "other");
      break;
    case "unsold":
      if (isGone) setStatus(userId, sc.id, "available", undefined, undefined, undefined, false, false, true);
      else {
        const last = lastCopy(showVendorId, tick.cardId);
        if (last) setStatus(userId, last, "available", undefined, undefined, undefined, false, false, true);
      }
      break;
  }
  db.prepare(
    `INSERT INTO pack_marks (show_card_id, decision, back_day, prev_location, marked_at, device, device_clock) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (show_card_id) DO UPDATE SET decision = excluded.decision, back_day = excluded.back_day, prev_location = excluded.prev_location,
       marked_at = excluded.marked_at, device = excluded.device, device_clock = excluded.device_clock`,
  ).run(sc.id, decision, backDay, prev, tapped, tick.device, tick.clock);
  return done("saved");
}

/**
 * Vendor only. Apply a batch of ticks in order. Each stands alone: one that cannot be done does not stop the rest.
 * Safe to send twice: the same tick again changes nothing and alerts nobody.
 */
export function applyPackTicks(userId: number, showId: number, ticks: readonly PackTick[], at?: Clock): PackResult[] {
  assertActive(userId);
  const { show, reg } = registration(userId, showId);
  return ticks.map((tick) => {
    try {
      return tx(() => applyTick(userId, show, reg.id, tick, at));
    } catch (err) {
      if (err instanceof ValidationError || err instanceof NotAllowedError || err instanceof NotFoundError) {
        return { cardId: tick.cardId, outcome: "failed", message: err.message, ...(err instanceof SameDayError && { asks: err.ask }) };
      }
      throw err;
    }
  });
}

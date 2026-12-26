// Trade loops: you have what a third person wants, who has what the second person wants. Nobody can see that by walking a
// hall. Loops are worked out from want lists and cards on every request (loop-find.ts); one is stored only once somebody
// says yes to it. What breaks a loop is in loop-settle.ts.
//
// What somebody is missing from a set they build counts like a want of theirs when it is their own trades that are looked for.
//
// Who sees what. Vendors are named: their case is public. An attendee takes part only with the cards they marked for this
// show; a card is shown to people only inside a loop with them, its owner stays "another collector" until everybody has
// said yes. While it is open people see how many have said yes, never who, and a loop somebody turned down reads the same
// for everybody else whoever it was.
import { getDb, kept } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import { NO_HOURS } from "@/lib/hours";
import { fitsPrinting } from "@/lib/sets/identify";
import { clockText } from "@/lib/route";
import type { Card, Show, Want } from "@/lib/types";
import { assertOwnsCards } from "./cards";
import { setStatus } from "./case";
import { cameFrom } from "./came-from";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { EVEN_SHARE, findLoops, parseLoopKey, passKey, scoreLoop, share, type FoundLoop, type LoopCard } from "./loop-find";
import {
  HELD_ELSEWHERE, endLoop, handedOver, hasGone, loopAskKey, loopOkKey, loopHref, loopLegs, settleLoop, settleLoops, settleLoopsAt, settleLoopsOf, showById, tradeName,
  type LegRow, type LoopRow, type LoopStatus,
} from "./loop-settle";
import { marketValues, type MarketValue } from "./market";
import { isAsked, isOwn } from "@/lib/pricing/types";
import { ownWords } from "@/lib/trade-up/words";
import { gaveAway } from "./gave-away";
import { ownValues } from "./own-values";
import { noticesForCards, type MissingNotice } from "./missing";
import { forgetKey } from "./hold-news";
import { notApart, notKey } from "./news";
import { notify, rowKey } from "./notifications";
import { completeReservation, confirmReservation, declineReservation, getMyOpenReservation, requestReservation } from "./reservations";
import { hushHold } from "./ring";
import { myBuiltSets } from "./sets";
import { listedAt } from "./sheets";
import { getShow } from "./shows";
import { LEG_OPEN } from "./given-back";
import { copyDenied, haveItAgain, returnCard } from "./handover";
import { notTraded, unfreeze } from "./trade-happened";
import { NOT_OUT, WRONG_DAYS, claimOpen, offSale, onSaleAgain, wrongOf, type Out, type WrongSaid } from "./still-out";
import { holdsToday, unavailableCollectionCards, wrongWhat, type Said } from "./trades";
import { cleanIds, nowIso, placeholders, tx } from "./util";
import { getRegistration } from "./vendors";
import { doorsNow, getShowHours } from "./hours";
import { IN_LOT } from "./lot-guard";
import { minuteAt } from "./walk";
import { wantMatcher } from "./want-match";
import { apartCheck, assertActive, closedTo, isGoneAccount } from "./standing";

/** Cards an attendee can mark for one show. */
export const MAX_LOOP_OFFERS = 100;
/** Loops one person can be waiting on at a time: each one asks other people something. */
export const MAX_OPEN_LOOPS = 5;
/** Somebody with this many unanswered questions is left alone until they have answered. */
export const MAX_ASKED = 6;
/** How long people have to answer: they are all in the same building, or the show is still to come. */
const ANSWER_MINUTES = { live: 3 * 60, upcoming: 48 * 60 };

export type LoopCardView = Pick<
  Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"
> & { title: string; value: MarketValue | null; /** On the card that comes to the viewer: somebody's notice about that very slab. */ missing?: MissingNotice };
export interface LoopPerson {
  me: boolean;
  /** "You", a vendor's name, or "Another collector" until everybody is in. */
  name: string;
  /** Null for an attendee. */
  booth: string | null;
  show_vendor_id: number | null;
}
/** people[i] gives card to people[i + 1], the last one to the first. The first is always the viewer. */
export interface LoopView {
  /** Null for a loop nobody has said yes to yet. */
  id: number | null;
  key: string;
  status: "found" | LoopStatus;
  people: (LoopPerson & { gives: LoopCardView })[];
  /** Plain words about who has the lighter side, or what has no value. The first line is about the viewer. */
  balance: { even: boolean; lines: string[] };
  /** The viewer said yes. */
  mine: boolean;
  /** How many have said yes. Never who. */
  yes: number;
  answer_by: string;
  /** Where to meet: worked out beforehand, fixed once everyone has agreed. `when` only then. */
  meet: { booth: string; vendor_name: string; show_vendor_id: number; me: boolean; when: string } | null;
  /** Agreed, and the viewer has not said yet that their card went. */
  can_finish: boolean;
  /** Once somebody has said that the cards went round: the first of the others who did, and who has not answered. */
  says: string; left: string[];
  ended_text: string;
  /** Once everybody was in: the number on the slab of each card in `people`, "" when its owner gave none. Null: not graded. Empty: not yet. */
  certs: { grader: string; cert: string | null }[];
  /** Once everybody was in and it was stopped: whether somebody's card is with somebody else (./still-out.ts), and who said what. */
  out: Out; outAnswers: Said[];
  /** Once somebody has said that the cards went round: whether somebody got another card than agreed, and who said what. */
  wrong: Out; wrongAnswers: Said[];
  /** Somebody says that they gave the card they got back, and its giver has not said yes. `asked`: the viewer is that giver. */
  back: LegsBack;
  /** Somebody else in it has deleted their account. */
  gone: boolean;
  /** Somebody said that you swapped, and somebody else that you did not. In the order of `people`, by name. */
  record: LoopRecord | null;
}
/** The whole trade after that, for all who were in it: `split` while somebody says yes and somebody else no. */
export interface LoopRecord { split: boolean; answers: Said[]; /** What the viewer has said, and whether their own card reads "Traded" because of it. */ mine: Said["said"]; still: boolean }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function whenText(day: string, minute: number, today: string): string {
  if (day === today) return `${clockText(minute)} today`;
  const d = new Date(`${day}T00:00:00Z`);
  return `${clockText(minute)} on ${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

// ---- The people and cards at a show ----

interface Pool { cards: LoopCard[]; wants: Want[]; vendors: Set<number>; passes: Set<string>; hidden: Set<string>; /** What the viewer is missing from their sets: how many numbers, and the cards here that fill one. */ missing: number; holes: LoopCard[]; /** Whether this card came from that person at this show. */ back: (cardId: number, person: number) => boolean }

const CARD_COLUMNS = "c.id AS card_id, c.owner_id AS owner_id, c.grader AS grader, c.grade AS grade, t.text AS text";

/** Everything that could go round at a show right now. `viewer`'s wants count even if they have marked no card yet. */
function loadPool(show: Show, viewer: number, at?: Clock): Pool {
  const db = getDb();
  const vendors = new Set(
    (db.prepare("SELECT user_id AS id FROM show_vendors WHERE show_id = ? AND removed_at = '' AND user_id NOT IN (SELECT user_id FROM loop_optouts WHERE show_id = ?)").all(show.id, show.id) as { id: number }[]).map((r) => r.id),
  );
  const fromCases = kept(
    `SELECT ${CARD_COLUMNS}, sc.id AS show_card_id
     FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id
     WHERE sv.show_id = ? AND sv.removed_at = '' AND sc.status = 'available' AND sc.lent = 0 AND sc.location <> 'off_site' AND c.intent IN ('for_trade','sale_or_trade')
       AND NOT (${HELD_ELSEWHERE}) AND NOT ${IN_LOT} ORDER BY c.id`,
    show.id, holdsToday(at),
  ) as LoopCard[];
  // A vendor's case speaks for them, so cards marked before they signed up as one do not count twice.
  const marked = db
    .prepare(
      `SELECT ${CARD_COLUMNS}, NULL AS show_card_id
       FROM loop_offers o JOIN cards c ON c.id = o.card_id AND c.owner_id = o.user_id JOIN card_search t ON t.card_id = c.id
       WHERE o.show_id = ? AND c.intent <> 'pc' AND o.user_id NOT IN (SELECT user_id FROM show_vendors WHERE show_id = ?) ORDER BY c.id`,
    )
    .all(show.id, show.id) as LoopCard[];
  // A vendor can also have promised a card from their own case to another vendor. Few have, so those are looked up first.
  const promisedByVendors = new Set(
    (db
      .prepare(
        `SELECT tc.card_id AS id FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id
         WHERE tc.side = 'attendee' AND tc.card_id IS NOT NULL AND t.status IN ('accepted','completed')
           AND t.attendee_id IN (SELECT user_id FROM show_vendors WHERE show_id = ?)
         UNION SELECT g.card_id FROM loops l JOIN loop_legs g ON g.loop_id = l.id
         WHERE g.from_case = 0 AND g.card_id IS NOT NULL AND l.status IN ('agreed','done')
           AND g.giver_id IN (SELECT user_id FROM show_vendors WHERE show_id = ?)`,
      )
      .all(show.id, show.id) as { id: number }[]).map((r) => r.id),
  );
  const taken = unavailableCollectionCards([...marked.map((c) => c.card_id), ...promisedByVendors]);
  const busy = new Set(
    (db
      .prepare("SELECT g.giver_id AS id FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE l.status = 'open' AND g.answer = '' AND g.giver_id <> ? GROUP BY g.giver_id HAVING COUNT(*) >= ?")
      .all(viewer, MAX_ASKED) as { id: number }[]).map((r) => r.id),
  );
  const cards = [...fromCases.filter((c) => vendors.has(c.owner_id)), ...marked].filter((c) => !taken.has(c.card_id) && !busy.has(c.owner_id));
  // Paused people, and whoever the viewer blocked or was blocked by. Pairs among the others are looked at in search().
  const closed = closedTo(viewer);
  if (closed.has(viewer)) cards.length = 0;
  else if (closed.size) cards.splice(0, cards.length, ...cards.filter((c) => !closed.has(c.owner_id)));
  const people = new Set(cards.map((c) => c.owner_id)).add(viewer);
  const wants = (
    db
      .prepare(
        `SELECT * FROM wants WHERE paused = 0 AND (show_id IS NULL OR show_id = ?) AND (user_id = ?
           OR user_id IN (SELECT user_id FROM show_vendors WHERE show_id = ?) OR user_id IN (SELECT user_id FROM loop_offers WHERE show_id = ?)) ORDER BY id`,
      )
      .all(show.id, viewer, show.id, show.id) as Want[]
  ).filter((w) => people.has(w.user_id));
  const passes = db.prepare("SELECT user_id, give_card_id, get_card_id FROM loop_passes WHERE show_id = ?").all(show.id) as { user_id: number; give_card_id: number; get_card_id: number }[];
  const came = cameFrom([...people], show.id);
  // Asked once is enough, unless it was only a card that went away and came back.
  const hidden = db.prepare("SELECT key FROM loops WHERE show_id = ? AND (status IN ('open','agreed','done') OR ended IN ('declined','expired','cancelled'))").all(show.id) as { key: string }[];
  return {
    cards, wants, vendors, ...holesIn(cards, show.id, viewer),
    passes: new Set(passes.map((p) => passKey(p.user_id, p.give_card_id, p.get_card_id))),
    hidden: new Set(hidden.map((h) => h.key)),
    back: (card, person) => came.get(card)?.users.has(person) === true,
  };
}

/** Their own business, like the wants above: who has such a card learns of it only in a trade with them, and never what it is for. */
function holesIn(cards: readonly LoopCard[], showId: number, viewer: number): Pick<Pool, "missing" | "holes"> {
  const sets = myBuiltSets(viewer).filter((s) => s.missing.length), missing = sets.reduce((n, s) => n + s.missing.length, 0);
  if (!sets.length || !cards.length) return { missing, holes: [] };
  type At = { id: number; set_key: string; slot: string; total: number | null; variant: string };
  const marked = cards.filter((c) => c.show_card_id === null).map((c) => c.card_id);
  const at = new Map<number, At>([
    ...listedAt(showId).map((l): [number, At] => [l.card_id, { id: l.card_id, set_key: l.set_key, slot: l.slot, total: l.total, variant: l.variant }]),
    ...(marked.length ? (getDb().prepare("SELECT c.id, k.set_key, k.slot, k.total, c.variant FROM card_slots k JOIN cards c ON c.id = k.card_id WHERE k.card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(marked)) as At[]) : []).map((r): [number, At] => [r.id, r]),
  ]);
  const byKey = new Map(sets.map((s) => [s.key, { set: s, slots: new Set(s.missing) }]));
  return { missing, holes: cards.filter((c) => {
    const k = at.get(c.card_id), hole = k && byKey.get(k.set_key);
    return hole && c.owner_id !== viewer && hole.slots.has(k.slot) && fitsPrinting(k.variant, hole.set.printing) && (k.total === null || hole.set.total === null || k.total === hole.set.total);
  }) };
}

function search(pool: Pool, viewer: number, gives: readonly LoopCard[], limit?: number): FoundLoop[] {
  const apart = apartCheck();
  return findLoops({ viewer, gives, pool: pool.cards, wants: pool.wants, vendors: pool.vendors, passes: pool.passes, hidden: pool.hidden, holes: pool.holes, back: pool.back, values: marketValues, limit })
    .filter((l) => !apart(l.cards.map((c) => c.owner_id)));
}

// ---- Showing a loop to one of its people ----

const hasHave = (names: readonly string[]) => (names.length > 1 ? "have" : "has");
const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

function balanceOf(people: LoopView["people"]): LoopView["balance"] {
  const values = people.map((p) => p.gives.value?.cents ?? null);
  const lines: string[] = [];
  let even = true;
  const none = people.filter((p) => !p.gives.value), own = people.filter((p) => isOwn(p.gives.value)), mixed = own.length > 0 || people.some((p) => isAsked(p.gives.value)), market = mixed ? "by the numbers here" : "on the market";
  people.forEach((p, i) => {
    const give = values[i];
    const get = values[(i + people.length - 1) % people.length];
    const s = share(give, get);
    if (s === null || s >= EVEN_SHARE) return;
    even = false;
    const lighter = give! < get!;
    if (p.me) lines.push(lighter ? `Your side is lighter: your card is worth less ${market} than the one you get.` : `You give the heavier card: it is worth more ${market} than the one you get.`);
    // In a straight swap that would be the same thing said twice.
    else if (people.length > 2) lines.push(lighter ? `${p.name} has the lighter side.` : `${p.name} gives a heavier card than they get.`);
  });
  if (none.length) {
    even = false;
    lines.push(`${list(none.map((p) => p.gives.name))} ${hasHave(none.map((p) => p.gives.name))} no market value yet, so check ${none.length > 1 ? "those" : "that one"} yourself.`);
  }
  if (even) lines.push(`About even ${mixed ? "by the numbers here" : "on market value"}, all the way round.`);
  if (own.length && !none.length) lines.push(`${ownWords(own.map((p) => p.gives.name))}.`);
  return { even, lines };
}

interface Seat { user: number; card_id: number | null; title: string; from_case: boolean; show_card_id: number | null }

/** Vendors' names and booths, and the names of attendees who may be named. */
function toPeople(show: Show, viewer: number, seats: readonly Seat[], reveal: boolean): LoopView["people"] {
  const db = getDb();
  const at = seats.findIndex((s) => s.user === viewer);
  const turned = [...seats.slice(at), ...seats.slice(0, at)];
  const ids = turned.flatMap((s) => s.card_id ?? []);
  const cards = new Map((db.prepare(`SELECT * FROM cards WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Card[]).map((c) => [c.id, c]));
  const values = ownValues(ids);
  let strangers = 0;
  const comes = turned[turned.length - 1].card_id;
  const missing = comes === null ? undefined : noticesForCards(viewer, [comes]).get(comes);
  return turned.map((s) => {
    const c = s.card_id === null ? undefined : cards.get(s.card_id);
    const me = s.user === viewer;
    const reg = s.from_case ? getRegistration(s.user, show.id) : null;
    let name = "You";
    if (!me) {
      if (s.from_case || reveal) name = (db.prepare("SELECT name FROM users WHERE id = ?").get(s.user) as { name: string }).name;
      else name = strangers++ ? "A third collector" : "Another collector";
    }
    return {
      me, name, booth: s.from_case ? (reg?.booth ?? "") : null, show_vendor_id: reg?.id ?? null,
      gives: {
        name: c?.name ?? s.title, category: c?.category ?? "", set_name: c?.set_name ?? "", card_number: c?.card_number ?? "", year: c?.year ?? null,
        variant: c?.variant ?? "", condition: c?.condition ?? "", grader: c?.grader ?? "", grade: c?.grade ?? "", image_url: c?.image_url ?? "",
        title: c ? cardTitle(c) : s.title, value: s.card_id === null ? null : (values[s.card_id] ?? null),
        ...(missing && s.card_id === comes && { missing }),
      },
    };
  });
}

/** The vendor with the most valuable card stays at their table, so that card does not have to cross the hall. */
function pickHost(show: Show, seats: readonly Seat[]): { id: number; user: number } | null {
  const values = marketValues(seats.flatMap((s) => s.card_id ?? []));
  const booths = seats
    .filter((s) => s.from_case)
    .flatMap((s) => {
      const reg = getRegistration(s.user, show.id);
      return reg ? [{ id: reg.id, user: s.user, named: reg.booth ? 1 : 0, cents: (s.card_id !== null && values[s.card_id]?.cents) || 0 }] : [];
    });
  booths.sort((a, b) => b.named - a.named || b.cents - a.cents || a.id - b.id);
  return booths[0] ?? null;
}

function meetAt(viewer: number, hostId: number | null, when: string): LoopView["meet"] {
  if (hostId === null) return null;
  const h = getDb().prepare("SELECT sv.id, sv.booth, sv.user_id, u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?").get(hostId) as
    | { id: number; booth: string; user_id: number; name: string }
    | undefined;
  return h ? { booth: h.booth, vendor_name: h.name, show_vendor_id: h.id, me: h.user_id === viewer, when } : null;
}

const legSeats = (legs: readonly LegRow[]): Seat[] =>
  legs.map((g) => ({ user: g.giver_id, card_id: g.card_id, title: g.title, from_case: g.from_case === 1, show_card_id: g.show_card_id }));

function toView(loop: LoopRow, viewer: number, at?: Clock): LoopView {
  const show = showById(loop.show_id);
  const legs = loopLegs(loop.id);
  const seats = legSeats(legs);
  const mine = legs.find((g) => g.giver_id === viewer)!;
  const agreedOnce = loop.meet_day !== "";
  const today = showToday(show.timezone, at);
  const people = toPeople(show, viewer, seats, agreedOnce);
  const until = new Date(loop.expires_at);
  const host = loop.host_vendor_id ?? (loop.status === "open" ? (pickHost(show, seats)?.id ?? null) : null);
  return {
    id: loop.id, key: loop.key, status: loop.status, people, balance: balanceOf(people),
    mine: mine.answer === "yes", yes: legs.filter((g) => g.answer === "yes").length,
    answer_by: loop.status === "open" ? whenText(showToday(show.timezone, until), minuteAt(show, until), today) : "",
    meet: meetAt(viewer, host, agreedOnce && loop.meet_minute !== null ? whenText(loop.meet_day, loop.meet_minute, today) : ""),
    can_finish: loop.status === "agreed" && !hasGone(mine),
    ...(loop.status === "agreed" && legs.some((g) => g.says) ? told(legs, viewer) : { says: "", left: [] }),
    ended_text: loop.ended_text, ...recordOf(loop, legs, viewer), ...outOf(loop, legs, viewer, at), ...wrongIn(loop, legs, viewer, at),
    gone: legs.some((g) => g.giver_id !== viewer && isGoneAccount(g.giver_id)),
  };
}

const nameOf = (id: number) => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string }).name;
/** What this person says about their own card. Marked traded on the page of holds is a yes too. */
const saidOf = (g: LegRow): "yes" | "no" | "back" | "" => (g.says === "back" ? "back" : hasGone(g) ? "yes" : g.answer === "no" ? "no" : "");
/** Their own card still reads "Traded" because of this trade, and not of something since. */
function stillGone(loop: LoopRow, g: LegRow): boolean {
  const since = g.said_at || loop.updated_at;
  if (g.from_case) return g.sc_status === "traded" && (g.gone_at ?? "") <= since;
  return g.card_id !== null && getDb().prepare(
    `SELECT 1 FROM sales_kept WHERE card_id = @card AND status = 'traded' AND at <= @at
     UNION ALL SELECT 1 FROM show_cards WHERE card_id = @card AND status = 'traded' AND lent = 0 AND gone_at <= @at`,
  ).get({ card: g.card_id, at: since }) !== undefined;
}
const DISPUTED = "l.status = 'off' AND l.ended = 'cancelled' AND EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.says IN ('yes','back'))";
const isDisputed = (l: LoopRow, legs: readonly LegRow[]) => l.status === "off" && l.ended === "cancelled" && legs.length === l.size && legs.some((g) => g.says === "yes" || g.says === "back");
/** After an agreed one was stopped: "They have my card", for each their own card, once. The leaver has said why they left, and is asked nothing. */
function outOf(loop: LoopRow, legs: readonly LegRow[], viewer: number, at?: Clock): Pick<LoopView, "out" | "outAnswers"> {
  if (loop.status !== "off" || !loop.meet_day || isDisputed(loop, legs)) return { out: NOT_OUT, outAnswers: [] };
  const me = legs.find((g) => g.giver_id === viewer)!, has = legs.filter((g) => g.says === "has"), ofMe = has.find((g) => g.receiver_id === viewer);
  const said: Said[] = legs.flatMap((g): Said[] => {
    const name = nameOf(g.giver_id), holder = nameOf(g.receiver_id);
    return [
      ...(g.answer === "no" ? [{ name, said: "stopped" as const, at: g.said_at || loop.updated_at }] : []),
      ...(g.says === "has" ? [{ name, said: "has" as const, at: g.said_at, what: `${holder} has their card` }, ...(g.got ? [] : [{ name: holder, said: "" as const, at: "" }])] : []),
      ...(g.got ? [{ name: holder, said: g.got === "yes" ? "has_it" as const : "has_not" as const, at: g.got_at, what: `${name}’s card` }] : []),
      ...(g.says === "got" ? [{ name, said: "got_back" as const, at: g.said_at, what: "their card" }] : []),
    ];
  });
  return {
    out: {
      ask: me.says === "" && me.answer !== "no" && !handedOver(me) && legs.some((g) => g.giver_id === me.receiver_id) && claimOpen(showById(loop.show_id), at),
      standing: has.length > 0, mine: me.says === "has", asked: ofMe ? ofMe.got : null, denied: has.some((g) => g.got === "no"),
    },
    // Whoever has not answered comes last.
    outAnswers: said.sort((a, b) => ((a.at || "~") < (b.at || "~") ? -1 : 1)),
  };
}
/** Null in both: it is between the others. `title` and `who`: which card, and the other one of the two. */
export interface LegsBack { standing: boolean; denied: boolean; mine: { title: string; who: string; no: boolean; left: boolean } | null; asked: { title: string; who: string; no: boolean } | null }
const NONE_BACK: LegsBack = { standing: false, denied: false, mine: null, asked: null };
function backIn(legs: readonly LegRow[], viewer: number): LegsBack {
  const open = legs.filter((g) => g.back_open), mine = open.find((g) => g.receiver_id === viewer), asked = open.find((g) => g.giver_id === viewer);
  return !open.length ? NONE_BACK : {
    standing: true, denied: open.some((g) => g.back_says === "no"), mine: mine ? { title: mine.title, who: nameOf(mine.giver_id), no: mine.back_says === "no", left: isGoneAccount(mine.giver_id) } : null,
    asked: asked ? { title: asked.title, who: nameOf(asked.receiver_id), no: asked.back_says === "no" } : null,
  };
}
/** "This is not the card we agreed on": each of the card they were to get, once somebody has said that the cards went round. */
function wrongIn(loop: LoopRow, legs: readonly LegRow[], viewer: number, at?: Clock): Pick<LoopView, "wrong" | "wrongAnswers" | "back"> {
  const dealt = loop.status === "done" || (loop.status === "agreed" && legs.some(hasGone));
  const back = backIn(legs, viewer), open = legs.filter((g) => g.back_open);
  // One page for both: it is open as long as either is. Nobody waits for more once the one who said it has left and the answer is there.
  const with_ = (w: Out): Out => (back.standing ? { ...w, standing: true, over: (!w.standing || !!w.over) && open.every((g) => g.back_says && isGoneAccount(g.receiver_id)) } : w);
  if (!dealt && !back.standing) return { back, wrong: { ...NOT_OUT, agreed: legs.some((g) => g.wrong_at) && legs.every((g) => !g.wrong_at || g.wrong_says === "yes") }, wrongAnswers: [] };
  const says = (g?: LegRow): WrongSaid => ({ on: !!g?.wrong_at, answer: g?.wrong_says ?? "", left: !!g?.wrong_at && isGoneAccount(g.receiver_id) }), mine = legs.find((g) => g.receiver_id === viewer), given = legs.find((g) => g.giver_id === viewer);
  const said: Said[] = legs.flatMap((g): Said[] => [
    ...(hasGone(g) ? [{ name: nameOf(g.giver_id), said: "yes" as const, at: g.said_at || g.gone_at || loop.updated_at }] : []),
    ...(g.wrong_at ? [{ name: nameOf(g.receiver_id), said: "wrong" as const, at: g.wrong_at, what: wrongWhat([g.title]) }, g.wrong_says ? { name: nameOf(g.giver_id), said: `wrong_${g.wrong_says}` as const, at: g.wrong_says_at } : { name: nameOf(g.giver_id), said: "" as const, at: "" }] : []),
    // From before anybody was asked: the card had moved with the word.
    ...(g.back_at && !g.back_open && !g.back_says ? [{ name: nameOf(g.receiver_id), said: "gave_back" as const, at: g.back_at, what: `${g.title} back` }] : []),
    ...(g.back_at && (g.back_open || g.back_says) ? [{ name: nameOf(g.receiver_id), said: "says_gave" as const, at: g.back_at, what: `${g.title} was given back` },
      !g.back_says ? { name: nameOf(g.giver_id), said: "" as const, at: "" } : { name: nameOf(g.giver_id), said: g.back_says === "yes" ? "have_again" as const : "not_again" as const, at: g.back_says_at, what: g.back_says === "yes" ? "they have it again" : "they do not have it again" }] : []),
  ]);
  return {
    back,
    wrong: with_(wrongOf(says(mine), says(given), dealt && mine !== undefined && claimOpen(showById(loop.show_id), at, WRONG_DAYS), legs.filter((g) => g !== mine && g !== given).map(says))),
    wrongAnswers: legs.some((g) => says(g).on || g.back_at) ? said.sort((a, b) => ((a.at || "~") < (b.at || "~") ? -1 : 1)) : [],
  };
}
function recordOf(loop: LoopRow, legs: readonly LegRow[], viewer: number): Pick<LoopView, "certs" | "record"> {
  const at = legs.findIndex((g) => g.giver_id === viewer), turned = [...legs.slice(at), ...legs.slice(0, at)], disputed = isDisputed(loop, legs);
  const said = turned.map(saidOf);
  return {
    // As between two (toView in ./trades.ts): for them at the table and for their record of it, also of one that was stopped.
    certs: loop.meet_day ? turned.map((g) => {
      const grader = g.grader || g.grader_now || "";
      return { grader, cert: grader ? g.cert_number || g.cert_now || "" : null };
    }) : [],
    record: disputed ? {
      split: said.includes("yes") && said.includes("no"), mine: said[0], still: said[0] === "yes" && stillGone(loop, turned[0]),
      answers: turned.map((g, i) => ({ name: nameOf(g.giver_id), said: said[i], at: said[i] ? g.said_at || g.gone_at || "" : "" })),
    } : null,
  };
}

function told(legs: readonly LegRow[], viewer: number): Pick<LoopView, "says" | "left"> {
  const name = (g: LegRow) => nameOf(g.giver_id), others = legs.filter((g) => g.giver_id !== viewer);
  const first = others.find((g) => g.says);
  return { says: first ? name(first) : "", left: others.filter((g) => !hasGone(g) && !isGoneAccount(g.giver_id)).map(name) };
}

function foundView(show: Show, viewer: number, found: FoundLoop): LoopView {
  const seats = found.cards.map((c): Seat => ({ user: c.owner_id, card_id: c.card_id, title: "", from_case: c.show_card_id !== null, show_card_id: c.show_card_id }));
  const people = toPeople(show, viewer, seats, false);
  return {
    id: null, key: found.key, status: "found", people, balance: balanceOf(people), mine: false, yes: 0, answer_by: "",
    meet: meetAt(viewer, pickHost(show, seats)?.id ?? null, ""), can_finish: false, says: "", left: [], ended_text: "", certs: [], record: null, out: NOT_OUT, outAnswers: [], wrong: NOT_OUT, wrongAnswers: [], back: NONE_BACK, gone: false,
  };
}

// ---- The page ----

export interface LoopBoard {
  phase: ShowPhase;
  /** Whether the viewer takes part with a vendor's case or with cards they marked. */
  vendor: boolean;
  /** A vendor who asked to be left out at this show. */
  paused: boolean;
  /** Cards of theirs that can go round right now, and how many things they are looking for: wants, and numbers missing from their sets. */
  cards: number;
  wants: number;
  /** Somebody said yes and it needs the viewer's answer; agreed; waiting for others; not asked yet; over. */
  asked: LoopView[];
  agreed: LoopView[];
  waiting: LoopView[];
  found: LoopView[];
  /** Over, but the answers disagree. */
  disagree: LoopView[];
  /** Stopped, and somebody's card is with somebody else. */
  out: LoopView[];
  /** Done, and somebody says that they got another card. */
  wrong: LoopView[];
  ended: LoopView[];
  /** For an attendee with nothing to show: a card of theirs that would close a loop if they marked it. */
  hint: { give: string; get: string | null; size: number } | null;
  /** For the same person: their cards would go round among visitors, and nobody in it has a table. Never who, or which cards. */
  needsTable?: true;
}

/** A loop the picker can promise: what it gets them, named only when it is in a public case. */
function hintOf(l: FoundLoop): { give: number; get: string | null; size: number } {
  const last = l.cards[l.cards.length - 1];
  const c = last.show_card_id === null ? null : (getDb().prepare("SELECT * FROM cards WHERE id = ?").get(last.card_id) as Card);
  return { give: l.cards[0].card_id, get: c && c.name, size: l.cards.length };
}

/** A person's own cards that could be marked, in the form the search needs. */
function markable(userId: number): LoopCard[] {
  const cards = getDb()
    .prepare(`SELECT ${CARD_COLUMNS}, NULL AS show_card_id FROM cards c JOIN card_search t ON t.card_id = c.id WHERE c.owner_id = ? AND c.intent <> 'pc' ORDER BY c.id LIMIT 2000`)
    .all(userId) as LoopCard[];
  const taken = unavailableCollectionCards(cards.map((c) => c.card_id));
  return cards.filter((c) => !taken.has(c.card_id));
}

/** Everything about loops at one show for one person. */
export function loopBoard(userId: number, showId: number, at?: Clock): LoopBoard {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  settleLoopsAt(showId);
  const db = getDb();
  const phase = showPhase(show, at);
  const vendor = getRegistration(userId, showId) !== null;
  const paused = db.prepare("SELECT 1 FROM loop_optouts WHERE user_id = ? AND show_id = ?").get(userId, showId) !== undefined;
  const mine = (
    db
      .prepare(
        `SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = ? AND l.show_id = ?
           AND NOT (l.status = 'off' AND g.answer = 'no' AND l.meet_day = '') ORDER BY l.updated_at DESC, l.id DESC LIMIT 60`,
      )
      .all(userId, showId) as LoopRow[]
  ).map((l) => toView(l, userId, at));
  const board: LoopBoard = {
    phase, vendor, paused, cards: 0, wants: 0, hint: null, found: [],
    asked: mine.filter((l) => l.status === "open" && !l.mine),
    agreed: mine.filter((l) => l.status === "agreed"),
    waiting: mine.filter((l) => l.status === "open" && l.mine),
    disagree: mine.filter((l) => l.record?.split),
    out: mine.filter((l) => l.out.standing),
    wrong: mine.filter((l) => l.status === "done" && l.wrong.standing && !l.wrong.over),
    // What was agreed once stays readable. Of the others the last few.
    ended: mine.filter((l) => (l.status === "done" || l.status === "off") && !l.record?.split && !l.out.standing && (!l.wrong.standing || l.wrong.over)).filter((l, i) => i < 5 || l.certs.length > 0),
  };
  if (phase === "past") return board;
  const pool = loadPool(show, userId, at);
  const gives = pool.cards.filter((c) => c.owner_id === userId);
  board.cards = gives.length;
  board.wants = pool.wants.filter((w) => w.user_id === userId).length + pool.missing;
  if (paused || !board.wants) return board;
  board.found = search(pool, userId, gives).map((l) => foundView(show, userId, l));
  if (!vendor && !board.found.length && !mine.some((l) => l.status === "open" || l.status === "agreed")) {
    const cards = markable(userId);
    const [first] = search(pool, userId, cards, 1);
    if (first) {
      const h = hintOf(first);
      const c = db.prepare("SELECT * FROM cards WHERE id = ?").get(h.give) as Card;
      board.hint = { give: c.name, get: h.get, size: h.size };
    } else if (gives.length) {
      const visitors = pool.cards.filter((x) => x.show_card_id === null);
      if (search({ ...pool, cards: visitors, vendors: new Set(visitors.map((x) => x.owner_id)) }, userId, gives, 1).length) board.needsTable = true;
    }
  }
  return board;
}

/** For badges: loops at this show (or anywhere) that need this person's answer. Cheap: no search. */
export function loopsWaitingCount(userId: number, showId?: number): number {
  return (
    getDb()
      .prepare(
        `SELECT COUNT(*) AS n FROM loop_legs g JOIN loops l ON l.id = g.loop_id
         WHERE g.giver_id = ? AND g.answer = '' AND l.status = 'open' AND l.expires_at > ? AND (? = 0 OR l.show_id = ?)`,
      )
      .get(userId, nowIso(), showId ?? 0, showId ?? 0) as { n: number }
  ).n + (showId ? loopsToConfirm(userId, showId).length : 0);
}

/** Shows where this person has a loop to answer, one that is agreed, or one whose answers disagree: for the trades page. */
export function loopShows(userId: number): { slug: string; name: string; waiting: number; agreed: number; disagree: number; out: number; wrong: number }[] {
  return getDb()
    .prepare(
      `SELECT s.slug, s.name, SUM(l.status = 'open' AND g.answer = '') AS waiting, SUM(l.status = 'agreed') AS agreed, SUM(l.status = 'off' AND ${DISPUTED}) AS disagree, SUM(l.status = 'off' AND NOT (${DISPUTED})) AS out, SUM(l.status = 'done') AS wrong
       FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id
       WHERE g.giver_id = ? AND ((l.status = 'open' AND g.answer = '' AND l.expires_at > ?) OR l.status = 'agreed'
         -- A yes and a no, as saidOf reads them.
         OR ${DISPUTED} AND EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.says = 'yes') AND EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.says = '' AND x.answer = 'no')
         OR l.status = 'off' AND EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.says = 'has')
         OR l.status = 'done' AND EXISTS (SELECT 1 FROM loop_legs g WHERE g.loop_id = l.id AND ${LEG_OPEN} AND (g.back_says = '' OR NOT EXISTS (SELECT 1 FROM accounts_off a WHERE a.user_id = g.receiver_id AND a.why = 'gone')))
         OR l.status = 'done' AND EXISTS (SELECT 1 FROM loop_legs x WHERE x.loop_id = l.id AND x.wrong_at <> '' AND (x.wrong_says = '' OR NOT EXISTS (SELECT 1 FROM accounts_off a WHERE a.user_id = x.receiver_id AND a.why = 'gone')))) GROUP BY s.id ORDER BY s.starts_on, s.id`,
    )
    .all(userId, nowIso()) as ReturnType<typeof loopShows>;
}

// ---- Taking part ----

export type LoopOption = Omit<LoopCardView, "title"> & {
  id: number;
  marked: boolean;
  /** Why it cannot be marked. */
  unavailable: string | null;
  /** How many people at the show are looking for it. */
  wanted: number;
  /** Marking it closes a loop: what comes back ("Umbreon"; "" when that card's owner has not made it public). */
  gets: string | null;
};

/** An attendee's own cards for "I'd trade these here": what would close a loop first, then what people want. */
export function loopOptions(userId: number, showId: number, at?: Clock): LoopOption[] {
  const show = openShow(showId, at);
  const db = getDb();
  const cards = db.prepare("SELECT * FROM cards WHERE owner_id = ? AND intent <> 'pc' ORDER BY name COLLATE NOCASE, id LIMIT 2000").all(userId) as Card[];
  const taken = unavailableCollectionCards(cards.map((c) => c.id));
  const marked = new Set((db.prepare("SELECT card_id AS id FROM loop_offers WHERE user_id = ? AND show_id = ?").all(userId, showId) as { id: number }[]).map((r) => r.id));
  const pool = loadPool(show, userId, at);
  const own = markable(userId);
  const gets = new Map(search(pool, userId, own, 20).map(hintOf).map((h) => [h.give, h.get ?? ""]));
  const people = new Map<number, Set<number>>();
  const find = wantMatcher(own);
  for (const w of pool.wants) for (const c of find(w)) if (!pool.back(c.card_id, w.user_id)) people.set(c.card_id, (people.get(c.card_id) ?? new Set()).add(w.user_id));
  const values = ownValues(cards.map((c) => c.id), userId);
  const options = cards.map((c): LoopOption & { rank: number } => {
    const wanted = people.get(c.id)?.size ?? 0;
    const get = gets.get(c.id) ?? null;
    const unavailable = taken.get(c.id) ?? null;
    return {
      id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition,
      grader: c.grader, grade: c.grade, image_url: c.image_url, value: values[c.id] ?? null, marked: marked.has(c.id), unavailable, wanted, gets: get,
      rank: unavailable ? -1 : (get !== null ? 1000 : 0) + (marked.has(c.id) ? 500 : 0) + wanted * 10 + (c.intent === "for_sale" ? 0 : 5),
    };
  });
  return options.sort((a, b) => b.rank - a.rank).map(({ rank: _rank, ...o }) => (void _rank, o));
}

function openShow(showId: number, at?: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show has ended");
  return show;
}

/**
 * Attendee: "I'd trade these at this show". Replaces what was marked before; an empty list means taking no part.
 * A card promised in an agreed loop stays marked: calling that loop off is a decision of its own.
 */
export function saveLoopOffers(userId: number, showId: number, cardIds: readonly number[], at?: Clock): number {
  assertActive(userId);
  openShow(showId, at);
  if (getRegistration(userId, showId)) throw new NotAllowedError("You have a case at this show. The cards marked for trade in it take part");
  const ids = assertOwnsCards(userId, cardIds);
  if (ids.length > MAX_LOOP_OFFERS) throw new ValidationError(`You can mark ${MAX_LOOP_OFFERS} cards for one show`);
  const db = getDb();
  const before = new Set((db.prepare("SELECT card_id AS id FROM loop_offers WHERE user_id = ? AND show_id = ?").all(userId, showId) as { id: number }[]).map((r) => r.id));
  const fresh = ids.filter((id) => !before.has(id));
  const taken = unavailableCollectionCards(fresh);
  for (const id of fresh) {
    const c = db.prepare("SELECT * FROM cards WHERE id = ?").get(id) as Card;
    if (c.intent === "pc") throw new ValidationError(`${c.name} is in your personal collection. Change that in My cards first`);
    if (taken.has(id)) throw new ValidationError(`${c.name} ${taken.get(id)}`);
  }
  tx(() => {
    const now = nowIso();
    const keep = new Set(ids);
    for (const id of before) {
      if (keep.has(id)) continue;
      db.prepare(
        `DELETE FROM loop_offers WHERE user_id = ? AND show_id = ? AND card_id = ? AND NOT EXISTS
           (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE l.status = 'agreed' AND l.show_id = loop_offers.show_id AND g.card_id = loop_offers.card_id)`,
      ).run(userId, showId, id);
    }
    const add = db.prepare("INSERT OR IGNORE INTO loop_offers (user_id, show_id, card_id, created_at) VALUES (?, ?, ?, ?)");
    for (const id of fresh) add.run(userId, showId, id, now);
  });
  settleLoopsOf(userId);
  alertNewLoops(userId, showId, fresh, at);
  return ids.length;
}

/** Vendor: leave me out of loops at this show, or back in. Being left out ends loops that nobody has finished agreeing on. */
export function setLoopsPaused(userId: number, showId: number, paused: boolean): void {
  assertActive(userId);
  if (!getRegistration(userId, showId)) throw new NotAllowedError("You are not a vendor at this show");
  const db = getDb();
  if (!paused) return void db.prepare("DELETE FROM loop_optouts WHERE user_id = ? AND show_id = ?").run(userId, showId);
  tx(() => {
    db.prepare("INSERT OR IGNORE INTO loop_optouts (user_id, show_id) VALUES (?, ?)").run(userId, showId);
    const open = db
      .prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = ? AND l.show_id = ? AND l.status = 'open'")
      .all(userId, showId) as LoopRow[];
    for (const l of open) {
      db.prepare("UPDATE loop_legs SET answer = 'no' WHERE loop_id = ? AND giver_id = ?").run(l.id, userId);
      endLoop(l, loopLegs(l.id), "declined", declinedText(l), userId);
    }
  });
}

// ---- Saying yes ----

/** A card in a suggestion went, or a want list changed, between looking at it and saying yes. */
export class LoopGoneError extends ValidationError {}

/** The same whoever it was, and it does not say that it was anybody. */
const declinedText = (l: LoopRow) => `A ${tradeName(l.size)} at ${showById(l.show_id).name} did not come together. Nothing was held.`;
const sizeWord = (n: number) => (n === 2 ? "A straight swap" : "A three-way trade");

function loadLoop(userId: number, loopId: number): LoopRow {
  const l = getDb().prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE l.id = ? AND g.giver_id = ?").get(loopId, userId) as LoopRow | undefined;
  if (!l) throw new NotFoundError("Trade not found");
  return l;
}
const reload = (id: number) => getDb().prepare("SELECT * FROM loops WHERE id = ?").get(id) as LoopRow;

/** One of its people only; anyone else is told it does not exist. */
export function getLoop(userId: number, loopId: number, at?: Clock): LoopView {
  const l = loadLoop(userId, loopId);
  tx(() => settleLoop(l, at));
  return toView(reload(loopId), userId, at);
}

/**
 * Checks a loop the browser names, card by card, against the show as it is now. Nothing about it is taken on trust: every
 * card must be open to trade here, every next person must want it, and the viewer must be in it.
 */
function checkKey(show: Show, userId: number, key: string, at?: Clock): LoopCard[] {
  const gone = new LoopGoneError("That loop is no longer possible: a card in it has gone, or somebody’s list changed");
  const ids = parseLoopKey(key);
  if (!ids) throw gone;
  const pool = loadPool(show, userId, at);
  const cards = ids.flatMap((id) => pool.cards.find((c) => c.card_id === id) ?? []);
  const owners = new Set(cards.map((c) => c.owner_id));
  if (cards.length !== ids.length || owners.size !== ids.length || !owners.has(userId)) throw gone;
  if (!cards.some((c) => c.show_card_id !== null) || pool.hidden.has(key) || apartCheck()([...owners])) throw gone;
  const values = marketValues(ids);
  if (scoreLoop(ids.map((id) => values[id]?.cents ?? null)) <= 0) throw gone;
  cards.forEach((c, i) => {
    const next = cards[(i + 1) % cards.length];
    const wanted = wantMatcher([c]);
    if (!pool.wants.some((w) => w.user_id === next.owner_id && wanted(w).length) && !(next.owner_id === userId && pool.holes.includes(c))) throw gone;
    if (pool.back(c.card_id, next.owner_id) || pool.passes.has(passKey(next.owner_id, next.card_id, c.card_id))) throw gone;
  });
  return cards;
}

/**
 * Say yes to a loop that was found. The first yes writes it down and asks the others. If one of them said yes to the same
 * loop a moment ago, this is an answer to theirs.
 */
export function joinLoop(userId: number, showId: number, key: string, at?: Clock): LoopView {
  assertActive(userId);
  const show = openShow(showId, at);
  return tx(() => {
    const db = getDb();
    settleLoopsAt(showId);
    const live = db.prepare("SELECT * FROM loops WHERE show_id = ? AND key = ? AND status IN ('open','agreed')").get(showId, key) as LoopRow | undefined;
    if (live) return answerYes(userId, live.id, at);
    const cards = checkKey(show, userId, key, at);
    const { n } = db
      .prepare("SELECT COUNT(*) AS n FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.giver_id = ? AND g.answer = 'yes' AND l.status = 'open'")
      .get(userId) as { n: number };
    if (n >= MAX_OPEN_LOOPS) throw new ValidationError(`You are waiting for answers on ${MAX_OPEN_LOOPS} loops already. Take one back first`);

    const now = nowIso();
    const minutes = ANSWER_MINUTES[showPhase(show, at) === "live" ? "live" : "upcoming"];
    const from = at instanceof Date ? at.getTime() : at && at.length > 10 ? Date.parse(at) : Date.now();
    const id = Number(
      db
        .prepare("INSERT INTO loops (show_id, key, size, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(showId, key, cards.length, new Date(from + minutes * 60_000).toISOString(), now, now).lastInsertRowid,
    );
    const add = db.prepare("INSERT INTO loop_legs (loop_id, pos, giver_id, receiver_id, card_id, from_case, show_card_id, title, answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const full = cards.map((c) => db.prepare("SELECT * FROM cards WHERE id = ?").get(c.card_id) as Card);
    cards.forEach((c, i) => {
      const next = cards[(i + 1) % cards.length];
      add.run(id, i, c.owner_id, next.owner_id, c.card_id, c.show_card_id === null ? 0 : 1, c.show_card_id, cardTitle(full[i]), c.owner_id === userId ? "yes" : "");
    });
    const loop = reload(id);
    const today = showToday(show.timezone, at);
    const until = new Date(loop.expires_at);
    cards.forEach((c, i) => {
      if (c.owner_id === userId) return;
      notify(c.owner_id, {
        kind: "loop", dedupeKey: `loop:${rowKey(loop)}:ask`, href: loopHref(show, id),
        text: `${sizeWord(cards.length)} at ${show.name} needs your yes: you give your ${full[i].name} and get ${full[(i + cards.length - 1) % cards.length].name}. Answer by ${whenText(showToday(show.timezone, until), minuteAt(show, until), today)}.`,
      });
    });
    return toView(loop, userId, at);
  });
}

/** Say yes to a loop somebody else started. The last yes holds the cards. Saying it twice changes nothing. */
export function acceptLoop(userId: number, loopId: number, at?: Clock): LoopView {
  assertActive(userId);
  loadLoop(userId, loopId);
  return tx(() => answerYes(userId, loopId, at));
}

/**
 * Runs inside a transaction. A loop that turns out to be off is returned as it is and not thrown, because throwing would
 * also undo ending it and telling the others.
 */
function answerYes(userId: number, loopId: number, at?: Clock): LoopView {
  const db = getDb();
  const loop = loadLoop(userId, loopId);
  if (loop.status === "open" && settleLoop(loop, at)) {
    db.prepare("UPDATE loop_legs SET answer = 'yes' WHERE loop_id = ? AND giver_id = ? AND answer = ''").run(loopId, userId);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM loop_legs WHERE loop_id = ? AND answer = 'yes'").get(loopId) as { n: number };
    if (n === loop.size) agree(loop, userId, at);
  } else if (loop.status === "agreed") settleLoop(loop, at);
  return toView(reload(loopId), userId, at);
}

/** What is assumed when the organizer has not said when the doors open and close. */
const USUAL = { opens: 10 * 60, closes: 17 * 60 };

/**
 * When a loop that was just agreed meets: the next quarter of an hour that gives people time to finish what they are doing and
 * walk over, while the doors are open. Too close to closing it waits for the next day, if there is one.
 */
export function meetingTime(show: Show, at: Clock = new Date()): { day: string; minute: number } {
  const quarter = (m: number) => Math.ceil(m / 15) * 15;
  const hours = getShowHours(show);
  // An hour after the doors open, once the queue is in.
  const morning = (n: number) => {
    const { opens, closes } = hours[n] ?? NO_HOURS;
    const from = opens ?? USUAL.opens;
    return closes === null ? quarter(from + 60) : Math.max(opens ?? 0, Math.min(quarter(from + 60), closes - 30));
  };
  const doors = doorsNow(show, at);
  if (!doors) return { day: show.starts_on, minute: morning(0) };
  const { day, now } = doors;
  const closes = doors.closes ?? USUAL.closes;
  const left = closes - now;
  const minute = Math.max(quarter(now + (left > 60 ? 30 : 15)), doors.opens === null ? USUAL.opens : quarter(doors.opens + 15));
  // Late in the day the tables are being packed.
  if (left < 30 || minute > closes - 15) {
    if (day < show.ends_on) return { day: new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), minute: morning(Math.round((Date.parse(day) - Date.parse(show.starts_on)) / 86_400_000) + 1) };
    // The last minutes of the show: as soon as they can, before the doors close.
    if (doors.closes !== null && left > 0) return { day, minute: Math.min(now + 5, closes - 1) };
  }
  return { day, minute: Math.min(minute, 23 * 60 + 45) };
}

/** Everybody is in: hold every card that comes from a case for the person who gets it, and name the place. */
function agree(loop: LoopRow, last: number, at?: Clock): void {
  const db = getDb();
  const show = showById(loop.show_id);
  const legs = loopLegs(loop.id);
  for (const g of legs) if (g.grader_now) db.prepare("UPDATE loop_legs SET grader = ?, cert_number = ? WHERE loop_id = ? AND pos = ?").run(g.grader_now, g.cert_now ?? "", loop.id, g.pos);
  const link = db.prepare("UPDATE loop_legs SET reservation_id = ?, made_hold = ? WHERE loop_id = ? AND pos = ?");
  for (const g of legs) {
    if (!g.from_case) continue;
    // An open request of theirs is used as it is, with its time and note.
    const open = getMyOpenReservation(g.receiver_id, g.show_card_id!) ?? requestReservation(g.receiver_id, g.show_card_id!, `Agreed ${tradeName(legs.length)}. See “Three-way trades” on the show page.`, "", true);
    const wasConfirmed = open.status === "confirmed";
    if (!wasConfirmed) confirmReservation(g.giver_id, open.id, true);
    if (g.receiver_id === last) hushHold(last, open.id);
    link.run(open.id, wasConfirmed ? 0 : 1, loop.id, g.pos);
  }
  const host = pickHost(show, legSeats(legs));
  const meet = meetingTime(show, at);
  db.prepare("UPDATE loops SET status = 'agreed', host_vendor_id = ?, meet_day = ?, meet_minute = ?, updated_at = ? WHERE id = ?")
    .run(host?.id ?? null, meet.day, meet.minute, nowIso(), loop.id);
  // Other loops with one of these cards cannot happen any more. Holding did that for cards from a case.
  settleLoops(legs.flatMap((g) => g.card_id ?? []));
  const when = whenText(meet.day, meet.minute, showToday(show.timezone, at));
  for (const g of legs) {
    if (g.giver_id === last) continue;
    const gets = legs.find((o) => o.receiver_id === g.giver_id)!;
    const place = meetAt(g.giver_id, host?.id ?? null, when);
    const where = !place ? "" : place.me ? ` They come to your table at ${when}.` : ` Meet at ${place.booth ? `booth ${place.booth}, ` : ""}${place.vendor_name}, ${when}.`;
    notify(g.giver_id, {
      kind: "loop", dedupeKey: loopOkKey(loop), href: loopHref(show, loop.id),
      text: `Everyone is in for the trade at ${show.name}.${where} Bring your ${g.title}; you leave with ${gets.title}.`,
    });
  }
}

function addPass(userId: number, showId: number, give: number | null, get: number | null): void {
  if (give === null || get === null) return;
  getDb().prepare("INSERT OR IGNORE INTO loop_passes (user_id, show_id, give_card_id, get_card_id) VALUES (?, ?, ?, ?)").run(userId, showId, give, get);
}

/** "Not for me" to a loop nobody has said yes to yet. That swap is not suggested to you again at this show. Nobody hears about it. */
export function passOnLoop(userId: number, showId: number, key: string, at?: Clock): void {
  openShow(showId, at);
  const ids = parseLoopKey(key) ?? [];
  const mine = ids.length ? (getDb().prepare(`SELECT id FROM cards WHERE owner_id = ? AND id IN (${placeholders(ids.length)})`).get(userId, ...ids) as { id: number } | undefined) : undefined;
  const i = ids.indexOf(mine?.id ?? 0);
  const get = ids[(i + ids.length - 1) % ids.length];
  if (i < 0 || !getDb().prepare("SELECT 1 FROM cards WHERE id = ?").get(get)) throw new ValidationError("That loop is no longer possible");
  addPass(userId, showId, ids[i], get);
}

/**
 * Say no to a loop, take back a yes, or call off one that everybody had agreed to. Before that point the others learn only
 * that it did not come together. Afterwards they know each other, and are told who called it off.
 */
export function leaveLoop(userId: number, loopId: number, at?: Clock): LoopView {
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId);
    if (settleLoop(loop, at)) {
      const legs = loopLegs(loopId);
      const me = legs.find((g) => g.giver_id === userId)!;
      addPass(userId, loop.show_id, me.card_id, legs.find((g) => g.receiver_id === userId)!.card_id);
      getDb().prepare("UPDATE loop_legs SET answer = 'no', said_at = ? WHERE loop_id = ? AND giver_id = ?").run(nowIso(), loopId, userId);
      const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
      if (loop.status === "agreed" && hasGone(me)) throw new ValidationError("You have said that you swapped the cards");
      if (loop.status === "open") endLoop(loop, legs, "declined", declinedText(loop), userId);
      else if (legs.some((g) => g.says)) {
        sayLeg(loopId, me.pos, "", "no");
        endLoop(loop, legs, "cancelled", `${name} says that your ${tradeName(loop.size)} at ${showById(loop.show_id).name} did not happen.`, userId);
      } else endLoop(loop, legs, "cancelled", `${name} stopped your ${tradeName(loop.size)} at ${showById(loop.show_id).name}.`, userId);
    } else if (loop.status === "done") throw new ValidationError("That trade is already done");
    return toView(reload(loopId), userId, at);
  });
}

/**
 * Anybody in the loop: the cards have gone round. Each speaks for their own card only: it is marked traded, and whoever got it can add it.
 * The others are asked whether that is right, and their cards stay on hold or promised until they say so. Without an answer it stays like that.
 * The loop is done once everybody has said it. Twice is the same as once.
 */
export function finishLoop(userId: number, loopId: number, at?: Clock): LoopView {
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId), db = getDb();
    if (loop.status === "open") throw new ValidationError("Not everybody has said yes yet");
    const before = loopLegs(loopId), g = before.find((x) => x.giver_id === userId)!;
    if (loop.status !== "agreed" || hasGone(g) || !settleLoop(loop, at)) return toView(reload(loopId), userId, at);
    const show = showById(loop.show_id), others = before.filter((x) => x !== g), left = others.filter((x) => !hasGone(x));
    // First, so that marking the card below does not look like the loop breaking.
    sayLeg(loopId, g.pos, "yes");
    if (g.from_case) {
      if (g.reservation_id !== null && g.hold_status === "confirmed") completeReservation(userId, g.reservation_id, "traded");
    } else {
      db.prepare("DELETE FROM loop_offers WHERE user_id = ? AND card_id = ?").run(userId, g.card_id);
      if (g.card_id !== null) db.prepare("UPDATE loop_legs SET card_id = ? WHERE loop_id = ? AND pos = ?").run(gaveAway(g.card_id, g.receiver_id), loopId, g.pos);
    }
    sayLeg(loopId, g.pos, "yes"); // the time after that of the mark
    db.prepare("UPDATE loops SET status = ?, updated_at = ? WHERE id = ?").run(left.length ? "agreed" : "done", nowIso(), loopId);
    forgetKey(userId, loopAskKey(loop));
    forgetKey(userId, loopOkKey(loop));
    const { name } = db.prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
    for (const x of left) {
      notify(x.giver_id, { kind: "loop", dedupeKey: loopAskKey(loop), href: loopHref(show, loopId), text: `${name} says you swapped the cards of your ${tradeName(loop.size)} at ${show.name}. Is that right?` });
    }
    for (const x of left.length ? [] : others) {
      const gets = before.find((o) => o.receiver_id === x.giver_id)!;
      notify(x.giver_id, {
        kind: "loop", dedupeKey: `loop:${rowKey(loop)}:done`, href: loopHref(show, loopId),
        text: `Trade done: you got ${gets.title}. Your ${x.title} is marked traded.`,
      });
    }
    return toView(reload(loopId), userId, at);
  });
}
const sayLeg = (loopId: number, pos: number, says: LegRow["says"], answer: LegRow["answer"] = "yes") => void getDb().prepare("UPDATE loop_legs SET says = ?, answer = ?, said_at = ? WHERE loop_id = ? AND pos = ?").run(says, answer, nowIso(), loopId, pos);
/**
 * After somebody's no: each can still say what they know, or change it, for their own card only. "yes": it went, and is marked traded. "back":
 * "I still have it", so it is theirs and on sale again. "no": you did not swap. The trade is done once everybody says yes. The others read it on
 * the page and hear once that somebody has changed their answer.
 */
export function answerEnded(userId: number, loopId: number, says: "yes" | "no" | "back"): LoopView {
  assertActive(userId);
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId), legs = loopLegs(loopId), g = legs.find((x) => x.giver_id === userId)!, was = saidOf(g), db = getDb();
    if (!isDisputed(loop, legs)) throw new ValidationError("This trade has changed. Look at it again");
    if (says === was || (says !== "yes" && was === "back")) return toView(loop, userId);
    const name = g.title;
    if (says === "yes") {
      if (g.from_case) {
        if (g.show_card_id !== null && g.sc_status !== "available") throw new ValidationError(`${name} is ${g.sc_status === "reserved" ? "on hold" : `marked ${g.sc_status}`} in your case. Put it back on sale there first`);
        if (g.show_card_id !== null) {
          const e = setStatus(userId, g.show_card_id, "traded", undefined, false, undefined, false, true);
          db.prepare("UPDATE loop_legs SET show_card_id = ?, card_id = ? WHERE loop_id = ? AND pos = ?").run(e.id, e.card_id, loopId, g.pos);
        }
      } else if (g.card_id !== null) {
        const why = unavailableCollectionCards([g.card_id], { exceptLoopId: loopId }).get(g.card_id);
        if (why) throw new ValidationError(`${name} ${why}`);
        db.prepare("UPDATE loop_legs SET card_id = ? WHERE loop_id = ? AND pos = ?").run(gaveAway(g.card_id, g.receiver_id), loopId, g.pos);
      }
    } else if (was === "yes" && stillGone(loop, g)) {
      if (!g.from_case) notTraded(userId, g.card_id!);
      else {
        const e = setStatus(userId, g.show_card_id!, "available");
        db.prepare("UPDATE loop_legs SET show_card_id = ?, card_id = ? WHERE loop_id = ? AND pos = ?").run(e.id, e.card_id, loopId, g.pos);
        // Putting it back wakes the hold that the trade had made. The trade is over.
        const hold = g.made_hold && g.reservation_id !== null ? (db.prepare("SELECT status FROM reservations WHERE id = ?").get(g.reservation_id) as { status: string } | undefined) : undefined;
        if (hold?.status === "confirmed") declineReservation(userId, g.reservation_id!, true);
      }
    }
    if (says === "no" && was !== "yes") sayLeg(loopId, g.pos, "", "no");
    else sayLeg(loopId, g.pos, says === "yes" ? "yes" : "back");
    const all = loopLegs(loopId).every(hasGone), show = showById(loop.show_id);
    db.prepare("UPDATE loops SET status = ?, ended = ?, ended_text = ?, updated_at = ? WHERE id = ?").run(all ? "done" : "off", all ? "" : loop.ended, all ? "" : loop.ended_text, nowIso(), loopId);
    const of = `loop:${rowKey(loop)}`, people = legs.map((x) => x.giver_id);
    if (!toView(reload(loopId), userId).record?.split) notApart(people, of);
    for (const x of legs) if (x !== g) notify(x.giver_id, says === "no" ? { kind: "loop", dedupeKey: notKey(of, loop.show_id, `denied:${userId}`), href: loopHref(show, loopId), text: `${nameOf(userId)} says you did not swap ${x.title} and the other cards of your ${tradeName(loop.size)} at ${show.name}. See what to do now.` } : { kind: "loop", dedupeKey: `loop:${rowKey(loop)}:answers`, href: loopHref(show, loopId), text: `${nameOf(userId)} has ${was ? "changed their answer" : "answered"} about your ${tradeName(loop.size)} at ${show.name}.` });
    return toView(reload(loopId), userId);
  });
}
/** After somebody else stopped an agreed one: "they_have" is said once of one's own card, "have_it" and "have_not" is the answer of whoever was to get it, "got_back" ends it. */
export function cardOut(userId: number, loopId: number, op: "they_have" | "have_it" | "have_not" | "got_back"): LoopView {
  if (op !== "got_back") assertActive(userId);
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId), legs = loopLegs(loopId), db = getDb(), { out } = outOf(loop, legs, userId), g = legs.find((x) => x.giver_id === userId)!;
    const href = loopHref(showById(loop.show_id), loopId), trade = `${tradeName(loop.size)} at ${showById(loop.show_id).name}`, cards = g.card_id === null ? [] : [g.card_id];
    if (op === "they_have") {
      if (out.mine) return toView(loop, userId);
      if (!out.ask) throw new ValidationError("You can say that once, after somebody else has stopped an agreed trade, until two days after the show");
      sayLeg(loopId, g.pos, "has");
      offSale(userId, cards);
      settleLoops(cards);
      for (const x of legs) if (x !== g) notify(x.giver_id, { kind: "loop", dedupeKey: notKey(`loop:${rowKey(loop)}`, loop.show_id, `has:${g.pos}`), href, text: x.giver_id === g.receiver_id
        ? `${nameOf(userId)} says that you have their ${g.title} from the ${trade}, which was stopped. See what to do now.`
        : `${nameOf(userId)} says that ${nameOf(g.receiver_id)} has their ${g.title} from the ${trade}, which was stopped. See what to do now.` });
    } else if (op === "got_back") {
      if (!out.mine) throw new ValidationError("There is nothing to take back here. Look at the trade again");
      sayLeg(loopId, g.pos, "got");
      if (!loopLegs(loopId).some((x) => x.says === "has")) notApart(legs.map((x) => x.giver_id), `loop:${rowKey(loop)}`);
      onSaleAgain(userId, cards);
    } else {
      const theirs = legs.find((x) => x.receiver_id === userId && x.says === "has"), got = op === "have_it" ? "yes" : "no";
      if (!theirs) throw new ValidationError("Nobody says that you have their card. Look at the trade again");
      if (theirs.got === got) return toView(loop, userId);
      db.prepare("UPDATE loop_legs SET got = ?, got_at = ? WHERE loop_id = ? AND pos = ?").run(got, nowIso(), loopId, theirs.pos);
      notify(theirs.giver_id, { kind: "loop", dedupeKey: notKey(`loop:${rowKey(loop)}`, loop.show_id, `has:${theirs.pos}:${got}`), href, text: `${nameOf(userId)} says that they ${got === "yes" ? "have" : "do not have"} your ${theirs.title} from the ${trade}. See what to do now.` });
    }
    return toView(reload(loopId), userId);
  });
}
/** After a yes: "wrong" is said of the card they got, "wrong_yes" and "wrong_no" is the giver's answer, "settled" takes it back. Nothing else changes. */
export function wrongCard(userId: number, loopId: number, op: "wrong" | "wrong_yes" | "wrong_no" | "settled"): LoopView {
  if (op !== "settled") assertActive(userId);
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId), legs = loopLegs(loopId), db = getDb(), { wrong } = wrongIn(loop, legs, userId), show = showById(loop.show_id);
    const of = `loop:${rowKey(loop)}`, href = loopHref(show, loopId), trade = `${tradeName(loop.size)} at ${show.name}`, got = legs.find((g) => g.receiver_id === userId)!, gave = legs.find((g) => g.giver_id === userId)!;
    const set = (pos: number, column: "wrong_at" | "wrong_says", value: string) => void db.prepare(column === "wrong_at" ? "UPDATE loop_legs SET wrong_at = ?, wrong_says = '', wrong_says_at = '' WHERE loop_id = ? AND pos = ?" : `UPDATE loop_legs SET wrong_says = ?, wrong_says_at = '${nowIso()}' WHERE loop_id = ? AND pos = ?`).run(value, loopId, pos);
    if (op === "wrong") {
      if (wrong.mine) return toView(loop, userId);
      if (!wrong.ask) throw new ValidationError(`You can say that of a card you got in a trade, until ${WRONG_DAYS} days after the show`);
      set(got.pos, "wrong_at", nowIso());
      for (const x of legs) if (x.giver_id !== userId) notify(x.giver_id, { kind: "loop", dedupeKey: notKey(of, loop.show_id, `wrong:${got.pos}`), href, text: `${nameOf(userId)} says about your ${trade}: ${wrongWhat([got.title])}. See what to do now.` });
    } else if (op === "settled") {
      if (!wrong.mine) throw new ValidationError("There is nothing to take back here. Look at the trade again");
      set(got.pos, "wrong_at", "");
      if (!loopLegs(loopId).some((x) => x.wrong_at || x.back_open)) notApart(legs.map((x) => x.giver_id), of);
    } else {
      const says = op === "wrong_yes" ? "yes" : "no";
      if (wrong.asked === null) throw new ValidationError("Nobody says that you gave another card. Look at the trade again");
      if (wrong.asked === says) return toView(loop, userId);
      set(gave.pos, "wrong_says", says);
      if (isGoneAccount(gave.receiver_id)) notApart([userId], of);
      else notify(gave.receiver_id, { kind: "loop", dedupeKey: notKey(of, loop.show_id, `wrong:${gave.pos}:${says}`), href, text: `${nameOf(userId)} says that ${says === "yes" ? "it was another card" : "you got the card you agreed on"}: ${gave.title}. See what to do now.` });
    }
    return toView(reload(loopId), userId);
  });
}
/**
 * "I gave it back" was said of a card (giveBack in ./trade-happened.ts), and its giver is asked. "have_again": it is with them, and only now for sale
 * as it was. "not_again": the two do not agree, and nothing moves. "claim_off" is of whoever said it, as long as there is no yes.
 */
export function legAgain(userId: number, loopId: number, op: "have_again" | "not_again" | "claim_off"): LoopView {
  if (op !== "claim_off") assertActive(userId);
  loadLoop(userId, loopId);
  return tx(() => {
    const loop = loadLoop(userId, loopId), legs = loopLegs(loopId), db = getDb(), show = showById(loop.show_id), of = `loop:${rowKey(loop)}`, people = legs.map((x) => x.giver_id);
    const g = legs.find((x) => (op === "claim_off" ? x.receiver_id : x.giver_id) === userId && (x.back_open || (op === "have_again" && x.back_says === "yes")));
    if (!g) throw new ValidationError(op === "claim_off" ? "There is nothing to take back here. Look at the trade again" : "Nobody says that you have your card again. Look at the trade again");
    if (!g.back_open || (op === "not_again" && g.back_says === "no")) return toView(loop, userId);
    const deal = `l:${loopId}:${g.pos}`, copy = db.prepare("SELECT id, new_card_id AS card FROM handovers WHERE deal = ? AND status = 'done' ORDER BY id DESC LIMIT 1").get(deal) as { id: number; card: number | null };
    const say = (what: string, text: string) => {
      if (!isGoneAccount(g.receiver_id)) notify(g.receiver_id, { kind: "loop", dedupeKey: notKey(of, loop.show_id, `gave:${what}:${g.pos}`), href: loopHref(show, loopId), text: `${nameOf(userId)} says that they ${text} from your ${tradeName(loop.size)} at ${show.name}.` });
    };
    if (op === "claim_off") {
      db.prepare("UPDATE loop_legs SET back_at = '', back_says = '', back_says_at = '' WHERE loop_id = ? AND pos = ?").run(loopId, g.pos);
      if (copy.card) unfreeze(copy.card);
      forgetKey(g.giver_id, notKey(of, loop.show_id, `gave:said:${g.pos}`));
    } else {
      db.prepare("UPDATE loop_legs SET back_says = ?, back_says_at = ? WHERE loop_id = ? AND pos = ?").run(op === "have_again" ? "yes" : "no", nowIso(), loopId, g.pos);
      if (op === "have_again") {
        if (isGoneAccount(g.receiver_id)) copyDenied(userId, copy.id);
        else if (copy.card) returnCard(g.receiver_id, copy.card, new Date(), false);
        else haveItAgain(userId, copy.id);
        const now = loopLegs(loopId).find((x) => x.pos === g.pos)!;
        if (!g.from_case) { if (g.card_id !== null) notTraded(userId, g.card_id); }
        else if (now.show_card_id !== null && now.sc_status === "traded") {
          const e = setStatus(userId, now.show_card_id, "available");
          db.prepare("UPDATE loop_legs SET show_card_id = ?, card_id = ? WHERE loop_id = ? AND pos = ?").run(e.id, e.card_id, loopId, g.pos);
        }
        say("yes", `have their ${g.title} again,`);
      } else say("no", `do not have their ${g.title} again,`);
      notApart([userId], of);
    }
    if (!loopLegs(loopId).some((x) => x.wrong_at || x.back_open)) notApart(people.filter((id) => op === "claim_off" || id !== g.receiver_id), of);
    return toView(reload(loopId), userId);
  });
}
/** Loops where somebody says that the cards went round, and this person has not answered. */
export function loopsToConfirm(userId: number, showId: number): { id: number; who: string; give: string[]; get: string[] }[] {
  const rows = getDb().prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = ? AND l.show_id = ? AND l.status = 'agreed' AND g.says = '' AND EXISTS (SELECT 1 FROM loop_legs o WHERE o.loop_id = l.id AND o.says = 'yes') ORDER BY l.id").all(userId, showId) as LoopRow[];
  return rows.flatMap((l) => {
    const legs = loopLegs(l.id), mine = legs.find((g) => g.giver_id === userId)!;
    return hasGone(mine) ? [] : [{ id: l.id, who: told(legs, userId).says, give: [mine.title], get: [legs.find((g) => g.receiver_id === userId)!.title] }];
  });
}

/** Loops where this person has said today that the cards went round, and somebody has not answered. */
export function loopsTheySaid(userId: number, show: Pick<Show, "id" | "timezone">, at?: Clock): { id: number; who: string; card: string }[] {
  const rows = getDb().prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = ? AND l.show_id = ? AND l.status = 'agreed' AND g.says = 'yes' ORDER BY l.id DESC").all(userId, show.id) as LoopRow[];
  return rows.filter((l) => showToday(show.timezone, l.updated_at) === showToday(show.timezone, at)).flatMap((l) => { const legs = loopLegs(l.id); if (legs.some((g) => g.wrong_at || g.back_open)) return []; const card = legs.find((g) => g.receiver_id === userId)!.title; return told(legs, userId).left.map((who) => ({ id: l.id, who, card })); });
}

// ---- Alerts, walk and packing list ----

/**
 * New cards can go round: tell the people a good loop would go through. Only about even loops with every value known, and
 * one alert per person, show and day: a later one only changes the text of an alert already there. Never throws.
 */
export function alertNewLoops(ownerId: number, showId: number, cardIds: readonly number[], at?: Clock): number {
  try {
    const ids = new Set(cleanIds(cardIds));
    const show = ids.size ? getShow(showId) : null;
    if (!show || showPhase(show, at) === "past") return 0;
    // Most cards are only for sale, and most people want nothing here: find that out before reading the whole show.
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) LIMIT 1").get(ownerId, showId)) return 0;
    if (!db.prepare("SELECT 1 FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ? AND c.intent IN ('for_trade','sale_or_trade') LIMIT 1").get(JSON.stringify([...ids]), ownerId)) return 0;
    const pool = loadPool(show, ownerId, at);
    const found = search(pool, ownerId, pool.cards.filter((c) => c.owner_id === ownerId && ids.has(c.card_id)), 3).filter(
      (l) => l.values.every((v, i) => (share(v, l.values[(i + l.values.length - 1) % l.values.length]) ?? 0) >= EVEN_SHARE),
    );
    let sent = 0;
    const told = new Set<number>();
    for (const l of found) {
      const names = l.cards.map((c) => (db.prepare("SELECT name FROM cards WHERE id = ?").get(c.card_id) as { name: string }).name);
      l.cards.forEach((c, i) => {
        if (told.has(c.owner_id)) return;
        told.add(c.owner_id);
        sent += Number(notify(c.owner_id, {
          kind: "loop", href: `/shows/${show.slug}/loops`, dedupeKey: `loop-new:${rowKey(show)}:${showToday(show.timezone, at)}`,
          text: `${sizeWord(l.cards.length)} has opened up for you at ${show.name}: you give your ${names[i]}, you get ${names[(i + names.length - 1) % names.length]}. See if you like it.`,
        }));
      });
    }
    return sent;
  } catch (err) {
    console.error("loop alerts failed", err);
    return 0;
  }
}

/** An agreed loop as one stop on a person's walk. */
export interface LoopStop {
  id: number;
  since: string;
  /** The host's card in the loop: it stands for the booth to walk to. */
  host_card: number;
  host_name: string;
  /** What this person gets, when it comes from a case. */
  gets_card: number | null;
  give: string;
  get: string;
  others: string[];
  size: number;
  day: string;
  minute: number;
}
/** Data-layer use: agreed loops at a show, for one person who has to walk to the meeting booth. The host does not. */
export function loopStops(userId: number, showId: number): LoopStop[] {
  const db = getDb();
  const loops = db
    .prepare("SELECT l.* FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = ? AND l.show_id = ? AND l.status = 'agreed' AND g.says = '' ORDER BY l.meet_day, l.meet_minute, l.id")
    .all(userId, showId) as LoopRow[];
  return loops.flatMap((l): LoopStop[] => {
    const legs = loopLegs(l.id);
    const names = new Map(legs.map((g) => [g.giver_id, (db.prepare("SELECT name FROM users WHERE id = ?").get(g.giver_id) as { name: string }).name]));
    const host = db.prepare("SELECT user_id AS id FROM show_vendors WHERE id = ?").get(l.host_vendor_id) as { id: number } | undefined;
    const table = legs.find((g) => g.giver_id === host?.id);
    const gets = legs.find((g) => g.receiver_id === userId);
    const mine = legs.find((g) => g.giver_id === userId);
    if (!host || !table?.show_card_id || !gets || !mine || l.meet_minute === null) return [];
    return [{
      id: l.id, since: l.updated_at, host_card: table.show_card_id, host_name: names.get(host.id)!, gets_card: gets.show_card_id,
      give: mine.title, get: gets.title, others: legs.filter((g) => g.giver_id !== userId && g.giver_id !== host.id).map((g) => names.get(g.giver_id)!), size: l.size, day: l.meet_day, minute: l.meet_minute,
    }];
  });
}
/** What became of the last loop a person had with this card as its meeting place, if they had one. */
export function loopOutcome(userId: number, showCardId: number): LoopStatus | null {
  const l = getDb()
    .prepare(
      `SELECT l.status FROM loops l JOIN loop_legs g ON g.loop_id = l.id JOIN loop_legs m ON m.loop_id = l.id
       WHERE g.show_card_id = ? AND m.giver_id = ? AND l.meet_day <> '' ORDER BY l.id DESC LIMIT 1`,
    )
    .get(showCardId, userId) as { status: LoopStatus } | undefined;
  return l?.status ?? null;
}

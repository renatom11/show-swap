// "What now?": gathers what one person could do at one show and lets src/lib/what-now decide what comes first. Only facts are
// collected here, each with one query or from the walk, which has worked most of them out already. Nothing is stored but what
// they said "Not now" to.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { LOOK_MINUTES } from "@/lib/eyes/items";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { formatDateRange, showPhase, showToday, type Clock } from "@/lib/format";
import { shortTime } from "@/lib/hours";
import { stepsFrom } from "@/lib/route/steps";
import { saysWords } from "@/lib/dig/boxes";
import type { Show, Want } from "@/lib/types";
import { PASS_MINUTES, whatNow as rank, type Fact, type Level, type Moment, type Place, type Suggestion } from "@/lib/what-now";
import { calledCards, type CalledCard } from "./called";
import { dayToShow } from "./day";
import { READABLE } from "./eyes-settle";
import { cameIn, type CameIn } from "./fresh";
import { dealCards } from "./handover";
import { doorsNow, getShowHours, opensOn, type Doors } from "./hours";
import { organizerWaits } from "./organizer";
import { FEWEST_PEOPLE } from "./small-groups";
import { lentAsks } from "./lent";
import { holesHere } from "./set-room";
import { justListed, listShows } from "./shows";
import { closedTo } from "./standing";
import { floorOf } from "./knock";
import { canWarmUp } from "./taste";
import type { Hall } from "@/lib/tables/hall";
import { knownSmall, needsVendors, type Floor } from "@/lib/tables/needs";
import { turnAhead } from "./line";
import { turnSays } from "@/lib/line/words";
import { noCards } from "@/lib/tables/none";
import { loopsTheySaid, loopsToConfirm } from "./loops";
import { apartAt } from "./news";
import { backOpenAt, tradesTheySaid, tradesToConfirm } from "./trades";
import { countTrail } from "./trail";
import { countCase } from "./vendors";
import { tx } from "./util";
import { wantMatcher, type MatchableCard } from "./want-match";
import { forThem, getWalk, minuteAt, type Walk, type WalkItem, type WalkStop } from "./walk";

/** A new card (./fresh) is news for this long, and at a table they had been at already until they go back. */
const FRESH_MINUTES = 90;
/** At 4 seconds a square and 4 steps to a square. */
const STEPS_PER_MINUTE = 60;
/** Stops of the walk that can be named: the next one, and what comes after "Not now". */
const STOPS = 4;
/** Cards vendors are leaving at home to ask for, before a show. */
const MAX_ASKS = 3;

export interface WhatNow {
  suggestions: Suggestion[];
  /** How many things were put off with "Not now" and are still being kept quiet. */
  passed: number;
  /** The number that is next or called, "12.called", or "". */
  turn: string;
  /** What the other ways into the show hold for this person. Zero: nothing in particular. */
  has: {
    booths: number;
    /** Those booths, as show_vendor ids, the next one first. A long walk has more of them than it lists. */
    stops: number[];
    /** Trades around three or more people, and shared lots, that need their answer. */
    loops: number;
    /** Cards here that their sets are missing. */
    holes: number;
    /** Cards on last call that are for them. */
    called: number;
    canWarmUp: boolean;
    map: boolean;
    /** New on the tables: put out today, and since they were at a table, with the booth when that is one. */
    fresh: { today: number; since: number; tables: number; at: string; /** Of those since they were there, how many are for them. */ mine: number };
    /** Where their day is, as a picture, once its doors have closed. "" when there is none. */
    day: string;
  };
  /** What lies on the tables (src/lib/tables/needs.ts). */
  floor: Floor;
}
export interface WhatNowInput {
  /** They have said yes or no in the warm-up. */
  hasTaste?: boolean;
  /** Read already for the page. Left out: read here. */
  called?: readonly CalledCard[];
  doors?: Doors | null;
}

const minutesUntil = (iso: string, at: number) => (Date.parse(iso) - at) / 60_000;
const joined = (names: readonly string[]) =>
  names.length < 3 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`;

/** Small things about the person, in one query. */
function aboutMe(userId: number, show: Show, at: string): { listless: boolean; table: [expires: string, id: number, name: string, booth: string] | null } {
  const r = getDb()
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM wants WHERE user_id = @me) AS wants,
         (SELECT json_array(h.expires_at, sv.id, u.name, sv.booth) FROM handshakes h JOIN show_vendors sv ON sv.id = h.show_vendor_id JOIN users u ON u.id = sv.user_id
          WHERE h.visitor_id = @me AND sv.show_id = @show AND sv.removed_at = '' AND h.expires_at > @at) AS open`,
    )
    .get({ me: userId, show: show.id, at }) as { wants: number; open: string | null };
  return { listless: !r.wants, table: r.open ? JSON.parse(r.open) : null };
}

/** What is waiting for an answer from them, whoever's trade it is. One query each. */
function answers(userId: number, show: Show, now: number): Fact[] {
  const db = getDb();
  const at = new Date(now).toISOString();
  const loops = db
    .prepare(
      `SELECT l.id, l.size, l.expires_at, COALESCE((SELECT c.name FROM cards c WHERE c.id = g.card_id), g.title) AS give,
         (SELECT COALESCE(c.name, o.title) FROM loop_legs o LEFT JOIN cards c ON c.id = o.card_id WHERE o.loop_id = l.id AND o.receiver_id = g.giver_id) AS get,
         (SELECT COUNT(*) FROM loop_legs o WHERE o.loop_id = l.id AND o.answer = 'yes') AS yes
       FROM loop_legs g JOIN loops l ON l.id = g.loop_id
       WHERE g.giver_id = ? AND g.answer = '' AND l.status = 'open' AND l.expires_at > ? AND l.show_id = ? ORDER BY l.id`,
    )
    .all(userId, at, show.id) as { id: number; size: number; expires_at: string; give: string; get: string; yes: number }[];
  const splits = db
    .prepare(
      `SELECT s.id, s.lot_id, s.size, s.expires_at, l.name, (SELECT COUNT(*) FROM lot_split_people o WHERE o.split_id = s.id AND o.answer = 'yes') AS yes
       FROM lot_split_people p JOIN lot_splits s ON s.id = p.split_id JOIN lots l ON l.id = s.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id
       WHERE p.user_id = ? AND p.answer = '' AND s.status = 'asking' AND s.expires_at > ? AND sv.show_id = ? AND sv.removed_at = '' ORDER BY s.id`,
    )
    .all(userId, at, show.id) as { id: number; lot_id: number; size: number; expires_at: string; name: string; yes: number }[];
  const trades = db
    .prepare(
      `SELECT t.id, t.thread_id, u.name AS who, t.attendee_id = @me AS attendee,
         (SELECT json_group_array(json_array(c.side, c.name)) FROM trade_cards c WHERE c.trade_id = t.id) AS cards
       FROM trades t JOIN users u ON u.id = t.proposer_id
       WHERE t.status = 'pending' AND t.show_id = @show AND (t.attendee_id = @me OR t.vendor_id = @me) AND t.proposer_id <> @me
         -- With a card of the table gone there is nothing left to say yes to.
         AND NOT EXISTS (SELECT 1 FROM trade_cards c LEFT JOIN show_cards sc ON sc.id = c.show_card_id WHERE c.trade_id = t.id AND c.side = 'vendor' AND (sc.id IS NULL OR sc.status IN ('sold','traded')))
       ORDER BY t.updated_at, t.id`,
    )
    .all({ me: userId, show: show.id }) as { id: number; thread_id: number; who: string; attendee: number; cards: string }[];
  return [
    ...apart(userId, show),
    ...toConfirm(userId, show),
    ...loops.map((l): Fact => ({ kind: "loop", id: l.id, size: l.size, yes: l.yes, get: l.get, give: l.give, left: minutesUntil(l.expires_at, now) })),
    ...splits.map((s): Fact => ({ kind: "split", id: s.id, lot: s.lot_id, name: s.name, size: s.size, yes: s.yes, left: minutesUntil(s.expires_at, now) })),
    ...trades.map((t): Fact => {
      const cards = JSON.parse(t.cards) as [side: string, name: string][];
      const of = (side: string) => joined(cards.filter(([s]) => s === side).map(([, name]) => name));
      return { kind: "trade", id: t.id, thread: t.thread_id, who: t.who, get: of(t.attendee ? "vendor" : "attendee"), give: of(t.attendee ? "attendee" : "vendor") };
    }),
  ];
}

/** Somebody says that you did not swap, or that somebody has their card. Until it was opened or is settled. Whether cards were given back: until it is settled. */
function apart(userId: number, show: Show): Fact[] {
  const told = apartAt(userId, show.id), open = backOpenAt(userId, show.id);
  return [...open, ...told.filter((a) => !open.some((o) => o.of === a.of))].map((a) => ({ kind: "apart", ...a }));
}
const toConfirm = (userId: number, show: Show): Fact[] => [...tradesToConfirm(userId, show.id), ...loopsToConfirm(userId, show.id).map((l) => ({ ...l, thread_id: 0 }))]
  .map((t) => ({ kind: "done", id: t.id, thread: t.thread_id, who: t.who, get: joined(t.get), give: joined(t.give) }));

/** What they have called done themselves today, and the other person has not: one line for all of it, about the newest. */
function theirs(userId: number, show: Show, at: Clock): Fact[] {
  const all = [...tradesTheySaid(userId, show, at), ...loopsTheySaid(userId, show, at).map((l) => ({ ...l, thread_id: 0 }))], [first] = all;
  return first ? [{ kind: "said", id: first.id, thread: first.thread_id, trades: new Set(all.map((t) => `${t.thread_id && 1}:${t.id}`)).size, who: [...new Set(all.map((t) => t.who))], cards: [...new Map(all.map((t) => [`${t.thread_id && 1}:${t.id}`, t.card])).values()] }] : [];
}

/** Second looks: one somebody took for them and they have not thanked for yet, and one they said they would take. */
function eyes(userId: number, show: Show, now: number, place: PlaceOf): Fact[] {
  const rows = getDb()
    .prepare(
      `SELECT r.id, r.name, r.status, r.taken_at, sv.id AS vendor, u.name AS vendor_name, ${CARD_BOOTH} AS booth FROM eyes_requests r
       LEFT JOIN show_cards sc ON sc.id = r.show_card_id LEFT JOIN show_vendors sv ON sv.id = sc.show_vendor_id LEFT JOIN users u ON u.id = sv.user_id
       WHERE r.show_id = @show AND ((r.looker_id = @me AND r.status = 'open') OR (r.asker_id = @me AND r.status = 'answered'
         AND EXISTS (SELECT 1 FROM eyes_answers a WHERE a.request_id = r.id AND a.role = 'looker' AND a.thanked_at IS NULL AND ${READABLE})))
       ORDER BY r.updated_at DESC, r.id DESC LIMIT 10`,
    )
    .all({ me: userId, show: show.id }) as { id: number; name: string; status: string; taken_at: string | null; vendor: number | null; vendor_name: string; booth: string }[];
  return rows.flatMap((r): Fact[] => {
    if (r.status === "answered") return [{ kind: "seen", request: r.id, name: r.name }];
    const left = r.taken_at ? minutesUntil(r.taken_at, now) + LOOK_MINUTES : 0;
    return left > 0 && r.vendor !== null ? [{ kind: "look", request: r.id, name: r.name, at: place(r.vendor, r.vendor_name, r.booth), left }] : [];
  });
}

type PlaceOf = (id: number, name: string, booth: string) => Place;
/** Distances only from a booth they said they are at. */
function places(walk: Walk | null): PlaceOf {
  const index = walk?.map && walk.here ? boothIndex(walk.map.booths.map((b) => b.label)) : null;
  const steps = index ? stepsFrom(walk!.map!, [walk!.here]) : null;
  const away = new Map(walk?.stops.flatMap((s) => (s.away ? [[s.show_vendor_id, s.away.about] as const] : [])));
  return (id, name, written) => {
    const booth = isNoBooth(written) ? "" : written;
    const n = steps && booth ? steps(matchBooths(booth, index!)) : null;
    return { id, name, booth, steps: n, walk: n === null ? null : n / STEPS_PER_MINUTE, back: away.get(id) };
  };
}

/** What the vendors did for them: cards they asked for that are here, or on their way. */
function brought(userId: number, show: Show, live: boolean, place: PlaceOf): Fact[] {
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS card, c.name, c.intent, sc.location, b.status, sv.id AS vendor, u.name AS vendor_name, ${CARD_BOOTH} AS booth
       FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       JOIN users u ON u.id = sv.user_id LEFT JOIN walk_cards w ON w.show_card_id = sc.id AND w.user_id = b.user_id
       WHERE b.user_id = ? AND sv.show_id = ? AND sv.removed_at = '' AND b.status IN ('waiting','coming') AND sc.status = 'available' AND w.done_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.requester_id = b.user_id AND r.status IN ('pending','confirmed'))
       ORDER BY b.id`,
    )
    .all(userId, show.id) as { card: number; name: string; intent: string; location: string; status: string; vendor: number; vendor_name: string; booth: string }[];
  return rows.flatMap((r): Fact[] =>
    live
      ? r.location === "off_site" ? [] : [{ kind: "brought", card: r.card, name: r.name, at: place(r.vendor, r.vendor_name, r.booth), more: 0 }]
      : r.status === "coming" && r.intent !== "pc" ? [{ kind: "coming", card: r.card, name: r.name, who: r.vendor_name }] : []);
}

/** Cards on their want list that a vendor owns and is not bringing, and that nobody told the vendor about yet. */
function leftAtHome(userId: number, show: Show): Fact[] {
  const db = getDb();
  const wants = db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id").all(userId, show.id) as Want[];
  if (!wants.length) return [];
  const cards = db
    .prepare(
      `SELECT sc.id AS id, c.name AS name, u.id AS vendor, u.name AS who, c.owner_id AS owner_id, c.grader AS grader, c.grade AS grade, t.text AS text
       FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id JOIN users u ON u.id = sv.user_id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND sc.location = 'off_site' AND sc.status = 'available' AND c.intent <> 'pc'
         AND NOT EXISTS (SELECT 1 FROM bring_requests b WHERE b.show_card_id = sc.id AND b.user_id = ?) ORDER BY sc.id`,
    )
    .all(show.id, userId) as (MatchableCard & { id: number; name: string; vendor: number; who: string })[];
  // Somebody they cannot send a request to cannot be asked.
  const closed = cards.length ? closedTo(userId) : null;
  const find = wantMatcher(cards.filter((c) => !closed!.has(c.vendor)));
  const found = new Map(wants.flatMap((w) => find(w).map((c) => [c.id, c] as const)));
  return [...found.values()].slice(0, MAX_ASKS).map((c) => ({ kind: "ask", card: c.id, name: c.name, who: c.who }));
}

/** The walk, as things to do: what is promised, what is on last call, what is new, and the next booths. */
/** "The Snorlax and the box with Evolving Skies". */
function things(s: WalkStop): { names: string[]; more: number } {
  // The same card raw and in a slab is said once: "the Charizard and the Charizard" helps nobody.
  const all = [...new Set(s.items.map((i) => i.cards[0]?.name ?? i.title)), ...s.digs.map((d) => `${d.kind} with ${saysWords(d.sets.map((x) => x.name), 2)}`)];
  return { names: all.slice(0, 2), more: Math.max(0, all.length - 2) };
}
function fromWalk(walk: Walk, open: boolean, now: number, place: PlaceOf, news: CameIn): Fact[] {
  const out: Fact[] = [];
  const ahead = walk.stops.filter((s) => !s.skipped);
  const looking = (i: WalkItem) => i.tie !== null && i.cards[0]?.status === "available";
  const fresh = new Map(open ? news.fresh.map((f) => [f.card.id, Math.max(0, (now - f.at) / 60_000)]) : []);
  for (const [n, s] of ahead.entries()) {
    const at = place(s.show_vendor_id, s.vendor_name, s.booth);
    const more = s.items.length - 1;
    for (const i of s.items) {
      const card = i.cards[0];
      if (!card) continue;
      const base = { at, more, card: card.show_card_id };
      if (i.meet) {
        const [of, id] = i.key.split(":");
        if (i.window?.from != null) out.push({ ...base, kind: "meet", of: of as "loop" | "lot", id: Number(id), who: i.meet.who, what: i.meet.what, minute: i.window.from, href: i.href });
      } else if (i.reason === "trade") {
        out.push({ kind: "deal", at, more, trade: Number(i.key.slice(6)), cards: i.cards.map((c) => c.show_card_id), give: joined(i.bring), get: joined(i.cards.map((c) => c.name)), eta: i.eta, window: i.window });
      } else if (i.reason === "held" || i.reason === "asked") {
        // Held for another day: nothing to do about it now.
        if (!i.eta || i.window || !walk.aside.some((a) => a.key === `later:${card.show_card_id}`)) {
          out.push({ ...base, kind: "hold", name: card.name, confirmed: i.reason === "held", eta: i.eta, window: i.window });
        }
      } else if (open && looking(i) && i.called) out.push({ ...base, kind: "called", name: card.name, tie: i.tie!, want: i.want, only: i.only });
      else if (looking(i) && fresh.has(card.show_card_id)) {
        const minutes = fresh.get(card.show_card_id)!, back = s.since && forThem(s, s.since).includes(card) ? { when: s.since.when, cards: s.since.cards.length } : undefined;
        if (back || minutes < FRESH_MINUTES) out.push({ ...base, kind: "fresh", name: card.name, tie: i.tie!, minutes, back });
      }
    }
    if (n < STOPS) out.push({ kind: "stop", at, turn: n, ...things(s) });
  }
  return out;
}

/** What waits for somebody with a table at this show. One query. */
function forVendor(userId: number, show: Show, at: string): Fact[] {
  const r = getDb()
    .prepare(
      `SELECT sv.id, sv.partial,
         (SELECT COUNT(*) FROM reservations h JOIN show_cards c ON c.id = h.show_card_id WHERE c.show_vendor_id = sv.id AND h.status = 'pending') AS holds,
         (SELECT COUNT(*) FROM handshakes h WHERE h.show_vendor_id = sv.id AND h.expires_at > ?) AS visitors,
         (SELECT json_array(l.id, l.name) FROM lot_splits s JOIN lots l ON l.id = s.lot_id WHERE l.show_vendor_id = sv.id AND s.status = 'agreed' ORDER BY s.id LIMIT 1) AS lot
       FROM show_vendors sv WHERE sv.show_id = ? AND sv.user_id = ?`,
    )
    .get(at, show.id, userId) as { id: number; partial: number; holds: number; visitors: number; lot: string | null } | undefined;
  if (!r) return [];
  const { there, gone, pieces } = countCase(r.id, userId), out: Fact[] = [{ kind: "case", cards: there, ...(pieces && { pieces }), ...(gone && !there && { gone }), ...(noCards(r) && { none: true }) }];
  if (r.holds) out.push({ kind: "requests", people: r.holds });
  if (r.visitors) out.push({ kind: "visitors", people: r.visitors });
  if (r.lot) {
    const [lot, name] = JSON.parse(r.lot) as [number, string];
    out.push({ kind: "groups", lot, name });
  }
  return out;
}

function forOrganizer(show: Show, hasMap: boolean, hall: Hall, phase: Moment["phase"], at: Clock): Fact[] {
  const soon = phase === "upcoming" && Date.parse(show.starts_on) - Date.parse(showToday(show.timezone, at)) <= 86_400_000;
  const out: Fact[] = [{ kind: "sign", ...(soon && { soon }) }];
  if (phase === "upcoming" && needsVendors(hall)) out.push({ kind: "invite", ...hall, ...(soon && { soon }) });
  if (!hasMap) out.push({ kind: "map" });
  if (phase === "live" && doorsNow(show, at)?.state !== "closed") {
    const waits = organizerWaits(show, at);
    if (hall.joined || waits.apart || waits.reports || waits.off_map) out.push({ kind: "tables", ...waits });
  }
  if (getShowHours(show).every((h) => h.opens === null && h.closes === null)) out.push({ kind: "hours" });
  return out;
}

function afterwards(userId: number | null, show: Show, at: Clock, cards: number): Fact[] {
  const out: Fact[] = [{ kind: "over", cards }];
  // Only where the page behind it has something to say.
  if (userId !== null && show.organizer_id === userId) {
    const asked = getDb().prepare("SELECT COUNT(DISTINCT asker) AS n FROM show_asks WHERE show_id = ?").get(show.id) as { n: number };
    if (asked.n >= FEWEST_PEOPLE) out.push({ kind: "looked" });
  }
  if (userId !== null) {
    const asked = toConfirm(userId, show), open = new Set(asked.map((f) => "thread" in f && f.thread && f.id));
    out.push(...apart(userId, show), ...asked);
    const mine = getDb()
      .prepare(
        `SELECT DISTINCT r.id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         WHERE r.requester_id = @me AND sv.show_id = @show AND r.status = 'completed'`,
      )
      .all({ me: userId, show: show.id }) as { id: number }[];
    const trades = getDb().prepare("SELECT id FROM trades WHERE (attendee_id = @me OR vendor_id = @me) AND show_id = @show AND status = 'completed'").all({ me: userId, show: show.id }) as { id: number }[];
    if (mine.length || trades.length) {
      const refs = { reservation: new Set(mine.map((r) => r.id)), trade: new Set(trades.map((t) => t.id).filter((id) => !open.has(id))) };
      const waiting = dealCards(userId, at).filter((d) => d.card_id === null && !d.added && (d.kind === "reservation" || d.kind === "trade") && refs[d.kind].has(d.ref));
      if (waiting.length) out.push({ kind: "add", cards: waiting.length, from: waiting.some((d) => d.kind === "reservation") ? "reservation" : "trade" });
    }
    const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM stamps WHERE user_id = ? AND show_id = ?").get(userId, show.id) as { n: number };
    if (n) out.push({ kind: "stamps", cards: n });
  }
  const others = listShows({ upcoming: true, today: typeof at === "string" ? at : at.toISOString() }).filter((s) => s.id !== show.id), next = others.find((s) => !justListed(s)) ?? others[0];
  if (next) out.push({ kind: "next", name: next.name, slug: next.slug, when: formatDateRange(next.starts_on, next.ends_on) });
  return out;
}

/** The best next thing for this person at this show, and what the rest of the page needs to know. `userId` null: not signed in. */
export function whatNow(show: Show, userId: number | null, input: WhatNowInput = {}, at: Clock = new Date()): WhatNow {
  const phase = showPhase(show, at);
  const now = at instanceof Date ? at.getTime() : Date.parse(at);
  const has: WhatNow["has"] = { booths: 0, stops: [], loops: 0, holes: 0, called: 0, canWarmUp: false, map: false, fresh: { today: 0, since: 0, tables: 0, at: "", mine: 0 }, day: "" };
  const doors = input.doors !== undefined ? input.doors : doorsNow(show, at);
  const moment: Moment = { phase, now: phase === "live" ? minuteAt(show, at) : 0, left: doors?.state === "open" ? doors.left : null, here: "", base: `/shows/${show.slug}`, slug: show.slug };
  const passed = userId === null ? [] : (getDb().prepare("SELECT key, level, passed_at FROM what_now_passed WHERE user_id = ? AND show_id = ? AND passed_at > ?")
    .all(userId, show.id, new Date(now - PASS_MINUTES * 60_000).toISOString()) as { key: string; level: number; passed_at: string }[])
    .map((p) => ({ key: p.key, level: p.level, ago: Math.max(0, (now - Date.parse(p.passed_at)) / 60_000) }));
  const floor = floorOf(show, at);
  let turn = "";
  const done = (facts: readonly Fact[]): WhatNow => {
    const { suggestions, passed: put } = rank(facts, moment, passed), [first, second] = suggestions;
    if (first?.key.startsWith("turn:") && second?.key.startsWith("hold:")) first.text += ` After that: ${second.short}.`;
    // One tap of somebody they may still stand with: said beside whatever comes first, and not only among what comes after it.
    const ask = suggestions.find((s) => s.key.startsWith("said:"));
    if (ask && ask !== first) first.text += ` And ask${ask.short.slice(3)}.`;
    return { suggestions, passed: put, turn, has, floor };
  };

  if (phase === "past" || userId === null || show.called_off) has.map = getDb().prepare("SELECT 1 FROM show_maps WHERE show_id = ?").get(show.id) !== undefined;
  const today = phase === "live" ? showToday(show.timezone, at) : "";
  const news = cameIn(show, userId, at, doors), back = [...news.since.values()];
  has.fresh = { today: news.fresh.filter((f) => f.today).length, since: back.reduce((n, b) => n + b.cards.length, 0), tables: back.length, at: back.length === 1 ? (isNoBooth(back[0].booth) ? back[0].vendor_name : back[0].booth) : "", mine: 0 };
  const past = userId === null ? null : dayToShow(userId, show.id, at);
  if (past) has.day = `?${past.side === "table" ? "side=table&" : ""}day=${past.day || "all"}`;
  const look: Fact[] = past ? [{ kind: "day", ...past, when: phase === "past" ? "" : past.day === today ? "today" : new Date(`${past.day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) }] : [];
  if (phase === "past") return done([...afterwards(userId, show, at, countTrail(show.id)), ...look]);
  // Called off: nothing to look for and nothing to get ready. What waits for an answer still does.
  if (show.called_off) return done(userId === null ? [] : [...answers(userId, show, now), ...forVendor(userId, show, new Date(now).toISOString()).filter((f) => f.kind !== "case")]);
  // "We will find your booths" is no help where there are three.
  has.canWarmUp = !knownSmall(floor.hall) && canWarmUp(show, at);
  const start: Fact[] = input.hasTaste ? [{ kind: "taste" }] : has.canWarmUp ? [{ kind: "warmup", signedIn: userId !== null }] : [];
  // One line for somebody we know nothing about. With no cards to show them yet there is only the search box above it.
  if (userId === null) return done(start);

  const walk = getWalk(userId, show.id, at, input.called ?? calledCards(show, at), news);
  has.fresh.mine = walk.stops.reduce((n, s) => n + (s.since ? forThem(s, s.since).length : 0), 0);
  moment.here = walk.here;
  has.booths = walk.stops.length + walk.more;
  has.stops = walk.stops.map((s) => s.show_vendor_id);
  has.called = walk.called;
  has.holes = walk.holes ?? holesHere(userId, show.id);
  const me = aboutMe(userId, show, new Date(now).toISOString());
  has.map = walk.map !== null;
  const place = places(walk);
  const closed = doors?.state === "closed";
  const open = phase === "live" && doors?.state === "open";

  const facts = [...answers(userId, show, now), ...look], hands = lentAsks(userId, show.id, at);
  if (hands) facts.push({ kind: "lent", ...hands });
  if (phase === "live") facts.push(...theirs(userId, show, at));
  has.loops = facts.filter((f) => f.kind === "loop").length;
  facts.push(...eyes(userId, show, now, place).filter((f) => f.kind === "seen" || open));
  facts.push(...forVendor(userId, show, new Date(now).toISOString()));
  if (show.organizer_id === userId) facts.push(...forOrganizer(show, has.map, floor.hall, phase, at));
  if (!closed) facts.push(...brought(userId, show, phase === "live", place));
  if (phase === "live" && !closed) {
    facts.push(...fromWalk(walk, open, now, place, news));
    const line = turnAhead(userId, show, walk.start?.kind === "booth" ? walk.start.label : "", at);
    if (line) {
      const { n, there } = line, called = n.state === "called";
      turn = `${n.id}.${n.state}`;
      facts.push({ kind: "turn", id: n.id, called, there, table: n.table, href: n.href, ...turnSays(n, there) });
    }
    if (me.table) {
      const [expires, id, name, booth] = me.table;
      facts.push({ kind: "table", at: place(id, name, booth), left: minutesUntil(expires, now) });
    }
  } else if (phase === "live") {
    const opens = show.ends_on > showToday(show.timezone, at) ? opensOn(show, nextDay(showToday(show.timezone, at))) : null;
    const again = show.ends_on <= showToday(show.timezone, at) ? "This was the last day." : `They open again tomorrow${opens === null ? "" : ` at ${shortTime(opens)}`}, and your route will be here.`;
    facts.push({ kind: "closed", again });
  } else {
    for (const s of walk.stops) for (const i of s.items) {
      if (i.reason === "trade" && i.bring.length) facts.push({ kind: "pack", trade: i.key, name: joined(i.bring), who: s.vendor_name });
    }
    facts.push(...leftAtHome(userId, show));
    if (has.booths) facts.push({ kind: "plan", booths: has.booths });
  }
  if (has.holes) facts.push({ kind: "sets", cards: has.holes });
  // The warm-up is for somebody with no list. What they said there keeps standing in for one.
  if (me.listless) facts.push(...start);
  if (!has.booths && phase === "live" && !closed) facts.push(me.listless ? { kind: "search" } : { kind: "nothing" });
  return done(facts);
}
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** "Not now". The keys are names of things on this person's own list, and mean nothing to anybody else. */
export function passWhatNow(userId: number, showId: number, key: string, level: number, at: Clock = new Date()): void {
  const name = String(key ?? "").trim();
  if (!name || name.length > 60 || !/^[a-z:0-9]+$/.test(name)) return;
  if (!getDb().prepare("SELECT 1 FROM shows WHERE id = ?").get(showId)) return;
  const now = new Date(at).toISOString();
  tx(() => {
    const db = getDb();
    // Yesterday's are of no use to anybody.
    db.prepare("DELETE FROM what_now_passed WHERE user_id = ? AND passed_at < ?").run(userId, new Date(Date.parse(now) - PASS_MINUTES * 60_000).toISOString());
    db.prepare("INSERT INTO what_now_passed (user_id, show_id, key, level, passed_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, show_id, key) DO UPDATE SET level = excluded.level, passed_at = excluded.passed_at")
      .run(userId, showId, name, Math.min(2, Math.max(0, Math.round(Number(level)) || 0)) as Level, now);
  });
}
/** "Bring them back": everything put off at this show. */
export function unpassWhatNow(userId: number, showId: number): void {
  getDb().prepare("DELETE FROM what_now_passed WHERE user_id = ? AND show_id = ?").run(userId, showId);
}

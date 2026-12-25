// The last call: the final stretch of a show day, when a vendor would rather talk about a card than carry it home.
//
// - The vendor picks the cards, from a list that is ready picked (lastCallPicker). It means "come and talk to me". There is no
//   amount anywhere in it, and why a card was picked is for the vendor's eyes only.
// - A visitor gets the ones that are for them first, then a short loop of booths that fits the time left (getLastCall).
// - People with a real match get one alert per show day (sweepLastCall).
//
// Nothing here runs on a timer. Which cards are on last call is worked out from the clock (./called), so it ends by itself when
// the doors close. Alerts are looked at when a vendor saves their picks and when somebody opens a page of the show: the last two
// hours are exactly when both happen. A Durable Object alarm would do it to the minute, but there is one per object and the
// whole site is one object, a local run has none, and a minute's precision is worth nothing here.
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import { boothIndex, isNoBooth, matchBooths, type FloorMap } from "@/lib/floormap";
import { shortTime } from "@/lib/hours";
import { LAST_CALL_MINUTES, LAST_CALL_PHRASE } from "@/lib/last-call";
import { planLoop } from "@/lib/route/loop";
import type { Cell } from "@/lib/route";
import type { CaseEntry, Show } from "@/lib/types";
import { MATCH_ORDER, SPOKEN_FOR, calledCards, matchCalled, type CalledMatch, type MatchKind } from "./called";
import { getCase, getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { doorsNow, type Doors } from "./hours";
import { getShowMap } from "./maps";
import { caseValues, getCaseEntries } from "./market";
import { notify, rowKey } from "./notifications";
import { comingTo } from "./set-room";
import { counted, enough } from "./small-groups";
import { getShow } from "./shows";
import { atShow, cleanIds, nowIso, tx } from "./util";
import { getRegistration } from "./vendors";
import { finishStop, getWalk, setWalkHere, type WalkItem, type WalkStop } from "./walk";
import { listedIn } from "./sheets";
import { activeWantsFor, caseMatcher } from "./want-match";
import { assertActive } from "./standing";

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------- the vendor

/** Enough to be worth a visit, few enough that it stays an invitation and not a clearance. */
export const callLimit = (cards: number) => Math.min(24, Math.max(6, Math.ceil(cards / 3)));
/** From here a card is picked without being asked for. */
const PICKED_AT = 3;
/** A quiet show day still starts with a few. */
const HANDFUL = 5;
/** Copies that make a box heavy. */
const MANY = 4;
const BULKY = /\b(box|boxes|lot|case|display|tin|tins|bundle|bulk|deck|decks|binder|etb|packs)\b/i;

export interface PickCard {
  card: CaseEntry;
  /** Ticked when the page opens: what is on last call already, or else what ShowSwap would pick. */
  picked: boolean;
  /** For the vendor only. Never any amount, and never who. */
  reasons: string[];
}
export interface LastCallPicker {
  show: Show;
  show_vendor_id: number;
  phase: ShowPhase;
  doors: Doors | null;
  /** The heaviest to carry first. */
  cards: PickCard[];
  /** Cards of theirs that are on last call now. */
  called: number;
  limit: number;
  /** Cards at the show that are not offered here: somebody counts on them, or they are personal collection. */
  promised: number;
  pc: number;
}

function vendorAt(userId: number, showId: number): { show: Show; reg: { id: number; booth: string } } {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  return { show, reg };
}

/** This vendor's cards that can be on last call now. */
function callable(show: Show, showVendorId: number, at: Clock): Set<number> {
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS id FROM show_cards sc JOIN cards c ON c.id = sc.card_id
       WHERE sc.show_vendor_id = ? AND sc.lent = 0 AND sc.location <> 'off_site' AND c.intent <> 'pc' AND NOT ${SPOKEN_FOR}
         AND NOT EXISTS (SELECT 1 FROM pack_marks m WHERE m.show_card_id = sc.id AND m.back_day = ?)`,
    )
    .all(showVendorId, showToday(show.timezone, at)) as { id: number }[];
  return new Set(rows.map((r) => r.id));
}

/** So many different people, and what they did for themselves only (a search for it, a look, a place on their walk) may count here. */
/** Everybody who asked this vendor about a card of this case, so the vendor knows. One query each: a UNION may have five parts and no more. */
const ASKED = [
  "SELECT r.show_card_id AS id, r.requester_id AS person FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE sc.show_vendor_id = ?",
  "SELECT tc.show_card_id AS id, t.attendee_id AS person FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id JOIN show_cards sc ON sc.id = tc.show_card_id WHERE sc.show_vendor_id = ?",
  "SELECT h.show_card_id AS id, h.starter_id AS person FROM threads h JOIN show_cards sc ON sc.id = h.show_card_id WHERE sc.show_vendor_id = ?",
  "SELECT b.show_card_id AS id, b.user_id AS person FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id WHERE sc.show_vendor_id = ?",
];
/** What people did without telling anybody. With too few of them (./small-groups) it must not show here in any way, not even in what is left unsaid. */
const PRIVATE = [
  "SELECT w.show_card_id AS id, w.user_id AS person FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id WHERE sc.show_vendor_id = ? AND w.saved_at IS NOT NULL",
  "SELECT l.show_card_id AS id, l.user_id AS person FROM card_looks l JOIN show_cards sc ON sc.id = l.show_card_id WHERE sc.show_vendor_id = ?",
];

/** Card id -> how many earlier shows it came home from. Shows that ended, where it was on the table and still theirs after. */
function cameHome(userId: number, show: Show, at: Clock): Map<number, { shows: number; called: boolean }> {
  const rows = getDb()
    .prepare(
      `SELECT sc.card_id AS card_id, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone, l.show_card_id IS NOT NULL AS called
       FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN show_cards sc ON sc.show_vendor_id = sv.id
       LEFT JOIN last_calls l ON l.show_card_id = sc.id LEFT JOIN pack_marks m ON m.show_card_id = sc.id
       WHERE sv.user_id = ? AND s.id <> ? AND s.ends_on <= ? AND sc.status IN ('available','reserved') AND (sc.location <> 'off_site' OR m.back_day <> '')`,
    )
    .all(userId, show.id, show.ends_on) as (Pick<Show, "starts_on" | "ends_on" | "timezone"> & { card_id: number; called: number })[];
  const out = new Map<number, { shows: number; called: boolean }>();
  for (const r of rows) {
    if (showPhase(r, at) !== "past") continue;
    const have = out.get(r.card_id) ?? { shows: 0, called: false };
    out.set(r.card_id, { shows: have.shows + 1, called: have.called || r.called === 1 });
  }
  // Shows in its passport since it last changed hands: this owner took it there and brought it back.
  const pages = getDb()
    .prepare(
      `SELECT p.card_id AS card_id, COUNT(DISTINCT p.show_name || p.at) AS n FROM passport_pages p JOIN cards c ON c.id = p.card_id
       WHERE c.owner_id = ? AND p.kind = 'show' AND p.at > COALESCE((SELECT MAX(m.at) FROM passport_pages m WHERE m.card_id = p.card_id AND m.kind = 'move'), '') GROUP BY p.card_id`,
    )
    .all(userId) as { card_id: number; n: number }[];
  for (const p of pages) {
    const have = out.get(p.card_id) ?? { shows: 0, called: false };
    out.set(p.card_id, { ...have, shows: have.shows + p.n });
  }
  return out;
}

/** Vendor only. The case with the cards ShowSwap would rather not carry home already ticked. */
export function lastCallPicker(userId: number, showId: number, at: Clock = new Date()): LastCallPicker {
  const { show, reg } = vendorAt(userId, showId);
  const db = getDb();
  const doors = doorsNow(show, at);
  const there = getCase(reg.id).filter((e) => (e.status === "available" || e.status === "reserved") && e.location !== "off_site");
  const can = callable(show, reg.id, at);
  const cards = there.filter((e) => can.has(e.show_card_id));
  const limit = callLimit(there.length);
  const called = new Set(calledCards(show, at).filter((c) => c.show_vendor_id === reg.id).map((c) => c.show_card_id));

  const peopleIn = (queries: readonly string[]) => {
    const people = new Map<number, Set<number>>();
    for (const sql of queries) {
      for (const r of db.prepare(sql).all(reg.id) as { id: number; person: number }[]) {
        if (r.person !== userId) people.set(r.id, (people.get(r.id) ?? new Set()).add(r.person));
      }
    }
    return people;
  };
  const asked = peopleIn(ASKED), quiet = peopleIn(PRIVATE);
  const lists = db.prepare("SELECT n.show_card_id AS id FROM handshake_counts n JOIN show_cards sc ON sc.id = n.show_card_id WHERE sc.show_vendor_id = ?").all(reg.id) as { id: number }[];
  const shown = new Set(lists.map((r) => r.id));
  const home = cameHome(userId, show, at);

  // People coming here want it: exactly who a last call can find.
  const coming = counted(userId, comingTo(showId));
  const find = caseMatcher(listedIn(reg.id, userId));
  const wanted = new Map<number, Set<number>>();
  for (const w of activeWantsFor(userId, showId)) {
    if (coming.has(w.user_id)) for (const c of find(w)) wanted.set(c.id, (wanted.get(c.id) ?? new Set()).add(w.user_id));
  }

  const values = caseValues(reg.id, listedIn(reg.id, userId));
  const scored = cards.map((card) => {
    const reasons: string[] = [];
    let score = 0;
    const unseen = quiet.get(card.show_card_id)?.size ?? 0;
    const interest = (asked.get(card.show_card_id)?.size ?? 0) + (enough(unseen) ? unseen : 0) + (shown.has(card.show_card_id) ? 1 : 0);
    if (card.quantity >= MANY) reasons.push(`${card.quantity} copies to carry`);
    else if (BULKY.test(`${card.name} ${card.variant}`)) reasons.push("Takes up room in the box");
    if (reasons.length) score += 3;
    const past = home.get(card.id);
    if (past) {
      score += Math.min(past.shows, 3) * 2 + (past.called ? 1 : 0);
      reasons.push(past.shows === 1 ? "Came home from an earlier show" : `Came home from ${past.shows} earlier shows`);
    }
    if (interest) score -= interest * 2;
    else {
      score += 2;
      reasons.push("Nobody has asked about it here");
      if (enough(wanted.get(card.show_card_id)?.size ?? 0)) { score += 1; reasons.push("Several people coming here are looking for one"); }
    }
    return { card, score, interest, reasons };
  });
  scored.sort(
    (a, b) => b.score - a.score || Number(a.card.location === "behind_case") - Number(b.card.location === "behind_case") ||
      (values[a.card.id]?.cents ?? 0) - (values[b.card.id]?.cents ?? 0) || a.card.show_card_id - b.card.show_card_id,
  );
  const sure = scored.filter((s) => s.score >= PICKED_AT);
  const ready = called.size ? called : new Set(
    [...sure, ...scored.filter((s) => s.score < PICKED_AT && !s.interest).slice(0, Math.max(0, HANDFUL - sure.length))].slice(0, limit).map((s) => s.card.show_card_id),
  );
  scored.sort((a, b) => Number(ready.has(b.card.show_card_id)) - Number(ready.has(a.card.show_card_id)));
  const pc = there.filter((e) => e.intent === "pc").length;
  const back = new Set((db.prepare("SELECT m.show_card_id AS id FROM pack_marks m WHERE m.back_day = ?").all(showToday(show.timezone, at)) as { id: number }[]).map((r) => r.id));
  return {
    show, show_vendor_id: reg.id, phase: showPhase(show, at), doors, limit, called: called.size, pc,
    cards: scored.map(({ card, reasons }) => ({ card, reasons, picked: ready.has(card.show_card_id) })),
    promised: there.filter((e) => e.intent !== "pc" && !can.has(e.show_card_id) && !back.has(e.show_card_id)).length,
  };
}

/**
 * Put exactly these cards on last call until the doors close; an empty list takes all of them off. Cards somebody asked for in
 * the meantime are passed over. Vendor only, on a day the show is on.
 */
export function saveLastCall(userId: number, showId: number, showCardIds: readonly number[], at: Clock = new Date()): { called: number; skipped: number } {
  assertActive(userId);
  const { show, reg } = vendorAt(userId, showId);
  const doors = doorsNow(show, at);
  if (!doors) throw new ValidationError(showPhase(show, at) === "past" ? "This show has ended" : "You can do this on a day the show is on");
  if (doors.state === "closed") throw new ValidationError("The doors are closed for today");
  const can = callable(show, reg.id, at);
  const wanted = cleanIds(showCardIds);
  const ids = wanted.filter((id) => can.has(id));
  const all = getCase(reg.id).filter((e) => (e.status === "available" || e.status === "reserved") && e.location !== "off_site").length;
  const limit = callLimit(all);
  if (ids.length > limit) throw new ValidationError(`Pick up to ${limit} cards, so it stays an invitation`);
  const db = getDb();
  const now = (at instanceof Date ? at : new Date(at)).toISOString();
  tx(() => {
    // Earlier days stay: having been on last call before counts the next time.
    db.prepare(
      `DELETE FROM last_calls WHERE (day = ? OR ? = 1) AND show_card_id IN (SELECT id FROM show_cards WHERE show_vendor_id = ?)
         AND show_card_id NOT IN (SELECT value FROM json_each(?))`,
    ).run(doors.day, Number(doors.demo), reg.id, JSON.stringify(ids));
    // Saving again is not calling again.
    const put = db.prepare(
      `INSERT INTO last_calls (show_card_id, day, called_at) VALUES (?, ?, ?) ON CONFLICT (show_card_id) DO UPDATE SET
         called_at = CASE WHEN last_calls.day = excluded.day THEN last_calls.called_at ELSE excluded.called_at END, day = excluded.day`,
    );
    for (const id of ids) put.run(id, doors.day, now);
  });
  return { called: ids.length, skipped: wanted.length - ids.length };
}

// ---------------------------------------------------------------- the visitor

export interface LastCallCard { card: CaseEntry; kind: MatchKind | null; /** "Fills #4 in your Base Set." Empty when it is no match. */ why: string }
export interface LastCallBooth {
  show_vendor_id: number;
  vendor_name: string;
  booth: string;
  /** Cards for this person first; then a few others, never a count of them. */
  cards: LastCallCard[];
  /** Agreed trades and held cards still waiting for them here. */
  promises: Pick<WalkItem, "key" | "title" | "ask" | "href">[];
  /** Has something of theirs. */
  pulls: boolean;
  /** Place on the loop, or null when it is not on it. */
  number: number | null;
  path: Cell[];
  directions: string[];
  on_map: boolean;
}
export interface LastCall {
  show: Show;
  phase: ShowPhase;
  doors: Doors | null;
  map: FloorMap | null;
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
  here: string;
  /** Booths to visit, the loop first and in walking order. */
  booths: LastCallBooth[];
  /** Minutes on foot for the loop, with the way back to the entrance. Null without a map. */
  walking: number | null;
  /** Cards on last call that are for this person, wherever they are. */
  matches: number;
  /** Visited since. */
  done: { show_vendor_id: number; vendor_name: string; booth: string }[];
}

const SHOWN_CARDS = 3;
const PLANNED = 16;

/** Categories this person collects or looks at, for choosing between booths that have nothing on their lists. */
function tastes(userId: number, showId: number): Set<string> {
  const db = getDb();
  const own = db.prepare("SELECT DISTINCT category FROM cards WHERE owner_id = ? AND category <> ''").all(userId) as { category: string }[];
  const seen = db
    .prepare(
      `SELECT DISTINCT c.category AS category FROM card_looks l JOIN show_cards sc ON sc.id = l.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       JOIN cards c ON c.id = sc.card_id WHERE l.user_id = ? AND sv.show_id = ? AND c.category <> ''`,
    )
    .all(userId, showId) as { category: string }[];
  return new Set([...own, ...seen].map((r) => r.category));
}

/** The last call for one person, or for nobody in particular (null). */
export function getLastCall(userId: number | null, showId: number, at: Clock = new Date()): LastCall {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const doors = doorsNow(show, at);
  const map = getShowMap(showId);
  const out: LastCall = { show, phase: showPhase(show, at), doors, map, start: null, here: "", booths: [], walking: null, matches: 0, done: [] };
  const called = calledCards(show, at).filter((c) => c.owner_id !== userId);
  if (!doors || doors.state === "closed") return out;

  const mine = new Map<number, CalledMatch>((userId === null ? [] : matchCalled(show, called, [userId]).get(userId) ?? []).map((m) => [m.show_card_id, m]));
  out.matches = mine.size;
  const walk = userId === null ? null : getWalk(userId, showId, at);
  out.here = walk?.here ?? "";
  const promised = new Map(
    (walk?.stops ?? []).flatMap((s) => {
      const items = s.items.filter((i) => i.reason === "held" || i.reason === "trade" || i.reason === "loop" || i.reason === "lot");
      return items.length ? [{ stop: s, items }] : [];
    }).reduce((of, w) => {
      // A vendor with several tables may be two stops of the walk, and is one here.
      const had = of.get(w.stop.show_vendor_id);
      return of.set(w.stop.show_vendor_id, had ? { stop: { ...had.stop, booth: `${had.stop.booth}, ${w.stop.booth}` }, items: [...had.items, ...w.items] } : w);
    }, new Map<number, { stop: WalkStop; items: WalkItem[] }>()),
  );
  const visited = new Map(
    (userId === null ? [] : getDb().prepare("SELECT show_card_id, done_at FROM walk_cards WHERE user_id = ? AND done_at IS NOT NULL").all(userId) as { show_card_id: number; done_at: string }[])
      .map((r) => [r.show_card_id, r.done_at]),
  );
  const likes = userId === null ? new Set<string>() : tastes(userId, showId);
  const entries = new Map(getCaseEntries(called.map((c) => c.show_card_id)).map((e) => [e.show_card_id, e]));

  interface Draft { booth: LastCallBooth; rank: number }
  const drafts: Draft[] = [];
  const byVendor = new Map<number, typeof called>();
  for (const c of called) byVendor.set(c.show_vendor_id, [...(byVendor.get(c.show_vendor_id) ?? []), c]);
  for (const id of new Set([...promised.keys(), ...byVendor.keys()])) {
    const cards = (byVendor.get(id) ?? []).filter((c) => entries.has(c.show_card_id));
    const waiting = promised.get(id);
    const first = cards[0] && entries.get(cards[0].show_card_id)!;
    const name = first?.vendor_name ?? waiting?.stop.vendor_name;
    if (name === undefined) continue;
    const where = [...new Set(cards.map((c) => entries.get(c.show_card_id)!.booth))].join(", ") || waiting!.stop.booth;
    // Been to this booth since these cards were called.
    if (!waiting && cards.every((c) => (visited.get(c.show_card_id) ?? "") >= c.called_at)) {
      out.done.push({ show_vendor_id: id, vendor_name: name, booth: where });
      continue;
    }
    const list = cards.map((c): LastCallCard => {
      const m = mine.get(c.show_card_id);
      return { card: entries.get(c.show_card_id)!, kind: m?.kind ?? null, why: m?.why ?? "" };
    });
    const own = list.filter((c) => c.kind).sort((a, b) => MATCH_ORDER.indexOf(a.kind!) - MATCH_ORDER.indexOf(b.kind!));
    const rest = list.filter((c) => !c.kind).sort((a, b) => Number(likes.has(b.card.category)) - Number(likes.has(a.card.category)));
    const near = rest.some((c) => likes.has(c.card.category));
    drafts.push({
      rank: waiting ? 0 : own.length ? 1 + MATCH_ORDER.indexOf(own[0].kind!) - Math.min(own.length, 9) / 10 : near ? 6 : 7,
      booth: {
        show_vendor_id: id, vendor_name: name, booth: where, cards: [...own, ...rest.slice(0, own.length ? 1 : SHOWN_CARDS)],
        promises: (waiting?.items ?? []).map(({ key, title, ask, href }) => ({ key, title, ask, href })),
        pulls: Boolean(waiting || own.length), number: null, path: [], directions: [], on_map: false,
      },
    });
  }
  drafts.sort((a, b) => a.rank - b.rank || a.booth.booth.localeCompare(b.booth.booth, "en", { numeric: true }) || a.booth.show_vendor_id - b.booth.show_vendor_id);

  if (map) {
    const index = boothIndex(map.booths.map((b) => b.label));
    const own = userId === null ? undefined : matchBooths(getRegistration(userId, showId)?.booth ?? "", index)[0];
    const loop = planLoop({
      map, here: out.here || own || null, left: doors.left,
      stops: drafts.slice(0, PLANNED).map(({ booth: b }) => ({ id: b.show_vendor_id, booths: matchBooths(b.booth, index), pulls: b.pulls })),
    });
    out.start = loop.start;
    out.walking = loop.legs.length ? loop.walking : null;
    loop.legs.forEach((leg, i) => {
      const b = drafts.find((d) => d.booth.show_vendor_id === leg.id)!.booth;
      Object.assign(b, { number: i + 1, booth: leg.booth, path: leg.path, directions: leg.steps, on_map: true });
    });
  }
  out.booths = drafts.map((d) => d.booth).sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  return out;
}

/** "Been there": this booth is done for today, here and on the walk, and the person is standing at it. */
export function passBooth(userId: number, showId: number, showVendorId: number, at: Clock = new Date()): void {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  finishStop(userId, showId, showVendorId, at);
  const reg = getDb().prepare("SELECT booth FROM show_vendors WHERE id = ?").get(showVendorId) as { booth: string };
  const now = nowIso();
  const mark = getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET done_at = excluded.done_at");
  tx(() => {
    for (const c of calledCards(show, at)) if (c.show_vendor_id === showVendorId && c.owner_id !== userId) mark.run(userId, c.show_card_id, now);
  });
  const map = getShowMap(showId);
  const [label] = map && !isNoBooth(reg.booth) ? matchBooths(reg.booth, boothIndex(map.booths.map((b) => b.label))) : [];
  if (label) setWalkHere(userId, showId, label, at);
}

// ---------------------------------------------------------------- the one alert

/** With no closing time given, alerts wait until the afternoon: most shows close around five. Never shown to anyone. */
const AFTERNOON = 15 * 60;
/** Somebody may have added a want since. */
const SWEEP_EVERY_MS = 15 * 60_000;

/** Is it late enough in the day for alerts? */
export function isLastStretch(doors: Doors | null): boolean {
  return doors?.state === "open" && (doors.left === null ? doors.now >= AFTERNOON : doors.left <= LAST_CALL_MINUTES);
}

/**
 * Tell the people at this show for whom a card on last call is a real match: on their want list, a hole in their set, or saved
 * for their walk. One alert per person and show day, about the best match, and nobody else hears a thing. Safe to call on every
 * page visit: most calls end after two small queries. Returns how many were told.
 */
export function sweepLastCall(showId: number, at: Clock = new Date()): number {
  const show = getShow(showId);
  if (!show) return 0;
  const doors = doorsNow(show, at);
  if (!doors || !isLastStretch(doors)) return 0;
  const db = getDb();
  const newest = db
    .prepare("SELECT MAX(l.called_at) AS at FROM last_calls l CROSS JOIN show_cards sc ON sc.id = l.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND (l.day = ? OR ? = 1)")
    .get(showId, doors.day, Number(doors.demo)) as { at: string | null };
  if (!newest.at) return 0;
  const now = (at instanceof Date ? at : new Date(at)).toISOString();
  const last = db.prepare("SELECT day, swept_at FROM last_call_sweeps WHERE show_id = ?").get(showId) as { day: string; swept_at: string } | undefined;
  if (last?.day === doors.day && last.swept_at > newest.at && Date.parse(now) - Date.parse(last.swept_at) < SWEEP_EVERY_MS) return 0;
  db.prepare("INSERT INTO last_call_sweeps (show_id, day, swept_at) VALUES (?, ?, ?) ON CONFLICT (show_id) DO UPDATE SET day = excluded.day, swept_at = excluded.swept_at").run(showId, doors.day, now);

  const key = `last-call:${rowKey(show)}:${doors.day}`;
  const looked = db
    .prepare(`SELECT DISTINCT x.user_id AS id FROM ${atShow("card_looks")} WHERE sv.show_id = ?`)
    .all(showId) as { id: number }[];
  const maybe = [...new Set([...comingTo(showId), ...looked.map((r) => r.id)])];
  // By person, for which there is an index. Asked by the key alone it goes through every alert of the site.
  const told = new Set((db.prepare("SELECT user_id FROM notifications WHERE user_id IN (SELECT value FROM json_each(?)) AND dedupe_key = ?").all(JSON.stringify(maybe), key) as { user_id: number }[]).map((r) => r.user_id));
  const people = maybe.filter((id) => !told.has(id));
  const best = [...matchCalled(show, calledCards(show, at), people)].flatMap(([user, found]) => (found[0].kind === "looked" ? [] : [[user, found[0]] as const]));
  const entries = new Map(getCaseEntries([...new Set(best.map(([, m]) => m.show_card_id))]).map((e) => [e.show_card_id, e]));
  // The demo's doors never close, so its alert does not name a time that will be wrong by the time it is read.
  const until = doors.closes !== null && !doors.demo ? `, and the doors close at ${shortTime(doors.closes)}` : "";
  let n = 0;
  for (const [user, m] of best) {
    const e = entries.get(m.show_card_id);
    if (!e) continue;
    const place = isNoBooth(e.booth) ? "" : ` at booth ${e.booth}`;
    const text = `${LAST_CALL_PHRASE}, says ${e.vendor_name}${place} about their ${cardTitle(e)}${until}. ${m.why}`;
    if (notify(user, { kind: "last-call", text, href: `/shows/${show.slug}/last-call`, dedupeKey: key })) n++;
  }
  return n;
}

// ---------------------------------------------------------------- cards somebody looked at

export const LOOKS_KEPT_DAYS = 60;
let prunedAt = 0;
/** Delete looks at shows that ended more than LOOKS_KEPT_DAYS ago. */
export function pruneLooks(at: Date = new Date()): number {
  const before = new Date(at.getTime() - LOOKS_KEPT_DAYS * DAY_MS).toISOString().slice(0, 10);
  const db = getDb();
  // Mostly there is no such show, and then nothing has to be gone through.
  if (!db.prepare("SELECT 1 FROM shows WHERE ends_on < ? LIMIT 1").get(before)) return 0;
  return db
    .prepare("DELETE FROM card_looks WHERE EXISTS (SELECT 1 FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.id = card_looks.show_card_id AND s.ends_on < ?)")
    .run(before).changes;
}

/** A signed-in person opened a card's page. Not their own cards, and nothing once the show is over. Never throws. */
export function recordLook(userId: number, showCardId: number, at: Date = new Date()): boolean {
  try {
    const e = getCaseEntry(showCardId);
    const show = e && getShow(e.show_id);
    if (!e || !show || e.vendor_id === userId || showPhase(show, at) === "past") return false;
    getDb()
      .prepare("INSERT INTO card_looks (user_id, show_card_id, looked_at) VALUES (?, ?, ?) ON CONFLICT (user_id, show_card_id) DO UPDATE SET looked_at = excluded.looked_at")
      .run(userId, showCardId, at.toISOString());
    if (at.getTime() - prunedAt > DAY_MS) { prunedAt = at.getTime(); pruneLooks(at); }
    return true;
  } catch (err) {
    console.error("look not recorded", err);
    return false;
  }
}

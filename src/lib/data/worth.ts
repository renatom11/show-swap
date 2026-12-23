// Is it worth the drive? What the cases of shows that have not opened yet already hold for one person: cards on their want list and
// holes in their sets, or failing both the kind of card they said yes to. Made only of what those cases show in public.
//
// The page asks about every show at once, and the alert about every person at once, so nothing here goes show by show or person by
// person: what the shows hold is read once (Rooms) and everybody is matched against that.
import { getDb } from "@/lib/db";
import { formatDateRange, showPhase, showToday, type Clock } from "@/lib/format";
import { portrait, traitsOf, type TasteCard } from "@/lib/taste";
import type { Show, Want } from "@/lib/types";
import { isThin, isWorthIt, scoreOf, verdict, worthAlert, type ShowFacts, type Verdict } from "@/lib/worth/words";
import { slotLabel } from "@/lib/sets/checklist";
import { sameCardKey } from "./demand";
import { NotFoundError, ValidationError } from "./errors";
import { notify } from "./notifications";
import { holdsAt, holesAtShows } from "./set-room";
import { builtSetsOf, myBuiltSets, type BuiltSet, type SetChase } from "./sets";
import { getShow, listShows } from "./shows";
import { getTaste } from "./taste";
import { nowIso } from "./util";
import { caseMatcher, meantBy, type MatchableCard } from "./want-match";

// ---------------------------------------------------------------- "I'm going" and "too far"

export type ShowPlan = "going" | "far";
/** Show id -> what this person said about it. Theirs alone: "going" counts towards who is coming (set-room.ts), never with a name. */
export function showPlans(userId: number): Map<number, ShowPlan> {
  const rows = getDb().prepare("SELECT show_id, plan FROM show_plans WHERE user_id = ?").all(userId) as { show_id: number; plan: ShowPlan }[];
  return new Map(rows.map((r) => [r.show_id, r.plan]));
}
/** Null takes it back. */
export function planShow(userId: number, showId: number, plan: ShowPlan | null, at: Clock = new Date()): void {
  const db = getDb();
  if (plan === null) return void db.prepare("DELETE FROM show_plans WHERE user_id = ? AND show_id = ?").run(userId, showId);
  if (plan !== "going" && plan !== "far") throw new ValidationError("Choose “I’m going” or “Too far”");
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (showPhase(show, at) === "past") throw new ValidationError("That show is over");
  db.prepare("INSERT INTO show_plans (user_id, show_id, plan, at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET plan = excluded.plan, at = excluded.at")
    .run(userId, showId, plan, nowIso());
}

// ---------------------------------------------------------------- what each show has

/** Something at a show that they are after. Two copies of one card are one find. */
export interface WorthFind { key: string; title: string; show_card_id: number }
export interface ShowWorth extends Verdict {
  show_id: number;
  facts: ShowFacts;
  score: number;
  thin: boolean;
  finds: Map<string, WorthFind>;
}
export interface Worth {
  /** Nothing to go by: no active want, no set with a hole, no clear taste. */
  blank: boolean;
  plans: Map<number, ShowPlan>;
  /** Shows that are on or coming up, without those marked as too far. */
  shows: Map<number, ShowWorth>;
}

interface RoomCard extends Omit<MatchableCard, "text"> {
  show_id: number; show_card_id: number; card_id: number; status: string; name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string;
}

/** What people could walk away with at these shows. `wants`: only cards one of them means; null: every card. In no order but that of the cases. */
function cardsAt(showIds: readonly number[], wants: readonly Want[] | null): RoomCard[] {
  const only = wants && meantBy(wants);
  return getDb()
    .prepare(
      `SELECT sv.show_id AS show_id, sc.id AS show_card_id, sc.card_id AS card_id, sc.status AS status, sv.user_id AS owner_id, c.grader AS grader, c.grade AS grade, c.name AS name,
              c.category AS category, c.set_name AS set_name, c.card_number AS card_number, c.year AS year, c.variant AS variant
       FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
       WHERE sv.show_id IN (SELECT value FROM json_each(?)) AND sv.removed_at = '' AND c.intent <> 'pc' AND sc.location <> 'off_site' AND sc.status IN ('available','reserved')
         ${only ? `AND ${only.sql}` : ""}
       ORDER BY sc.id`,
    )
    .all(JSON.stringify(showIds), ...(only?.params ?? [])) as RoomCard[];
}

/** What a number of shows hold, read once for everybody who is compared with it. */
interface Rooms {
  find(want: Want): RoomCard[];
  holes: ReturnType<typeof holesAtShows>;
  /** Held cards are only for whoever holds them. */
  holds: Set<string>;
  posted: ReturnType<typeof postedAt>;
  key(card: RoomCard): string;
}
/** `holesOf`: the shows whose cards for a set matter. */
function readRooms(showIds: readonly number[], wants: readonly Want[], sets: readonly BuiltSet[], holesOf = showIds): Rooms {
  const holds = holdsAt(showIds);
  const keys = new Map<number, string>();
  return {
    holds, posted: postedAt(showIds),
    find: wants.length ? caseMatcher(cardsAt(showIds, wants)) : () => [],
    holes: holesAtShows(holesOf, sets.map((s) => s.key), holds),
    key: (c) => {
      let k = keys.get(c.card_id);
      if (k === undefined) keys.set(c.card_id, (k = sameCardKey(c)));
      return k;
    },
  };
}
const canHave = (rooms: Pick<Rooms, "holds">, userId: number) => (c: RoomCard) => c.owner_id !== userId && (c.status === "available" || rooms.holds.has(`${c.show_card_id}:${userId}`));

/** Show id -> vendors signed up, and those with a card in their case. */
function postedAt(showIds: readonly number[]): Map<number, { vendors: number; posted: number }> {
  const rows = getDb()
    .prepare(
      `SELECT sv.show_id AS id, COUNT(*) AS vendors, SUM(EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = sv.id)) AS posted
       FROM show_vendors sv WHERE sv.removed_at = '' AND sv.show_id IN (SELECT value FROM json_each(?)) GROUP BY sv.show_id`,
    )
    .all(JSON.stringify(showIds)) as { id: number; vendors: number; posted: number }[];
  return new Map(rows.map((r) => [r.id, r]));
}

/** What they said yes to, as a test for cards; null when their answers show no pattern. */
function liking(userId: number): { things: string; fits: (c: TasteCard) => boolean } | null {
  const answers = getTaste(userId);
  const who = answers.length ? portrait(answers) : null;
  if (who?.kind !== "clear") return null;
  const { interest, words } = who.likings[0];
  return { things: words.things, fits: (c) => { const has = traitsOf(c); return interest.traits.every((t) => has[t.facet].some((x) => x.key === t.key)); } };
}

/** Every show that is on or coming up, for one person. */
export function worthOf(userId: number, at: Clock = new Date(), shows: readonly Show[] = listShows({ upcoming: true, today: at })): Worth {
  const wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 ORDER BY id").all(userId) as Want[];
  const sets = myBuiltSets(userId).filter((s) => s.missing.length);
  return worthFor({ id: userId, plans: showPlans(userId), wants, sets, taste: wants.length || sets.length ? null : liking(userId) }, at, shows);
}

/** Somebody, with what they are after. */
interface Seeker { id: number; plans: Map<number, ShowPlan>; wants: readonly Want[]; /** Sets with a hole. */ sets: readonly BuiltSet[]; taste: ReturnType<typeof liking> }
/** `known`: what these shows hold, when it has been read for others too. */
function worthFor({ id: userId, plans, wants, sets, taste }: Seeker, at: Clock, shows: readonly Show[], known?: Rooms): Worth {
  const near = shows.filter((s) => plans.get(s.id) !== "far");
  const ids = near.map((s) => s.id);
  const out: Worth = { blank: !wants.length && !sets.length && !taste, plans, shows: new Map() };
  if (out.blank || !ids.length) return out;

  // Show -> what is there for them.
  const answered = new Map<number, Set<number>>(), found = new Map<number, Map<number, RoomCard>>(), showsWith = new Map<string, Set<number>>();
  const rooms = known ?? readRooms(ids, wants, sets);
  const here = new Set(ids), theirs = canHave(rooms, userId);
  for (const w of wants) {
    for (const c of rooms.find(w)) {
      if (!here.has(c.show_id) || (w.show_id !== null && w.show_id !== c.show_id) || !theirs(c)) continue;
      answered.set(c.show_id, (answered.get(c.show_id) ?? new Set()).add(w.id));
      found.set(c.show_id, (found.get(c.show_id) ?? new Map()).set(c.show_card_id, c));
      const key = rooms.key(c);
      showsWith.set(key, (showsWith.get(key) ?? new Set()).add(c.show_id));
    }
  }
  const holes = Map.groupBy(rooms.holes(userId, sets).filter((h) => here.has(h.show_id)), (h) => h.show_id);
  const liked = new Map<number, number>();
  if (taste) for (const c of cardsAt(ids, null)) if (theirs(c) && taste.fits({ ...c, id: c.show_card_id, cents: null })) liked.set(c.show_id, (liked.get(c.show_id) ?? 0) + 1);

  const { posted } = rooms;
  const limited = near.length < shows.length;
  for (const show of near) {
    const mine = [...(found.get(show.id)?.values() ?? [])];
    const finds = new Map<string, WorthFind>();
    for (const c of mine) if (!finds.has(rooms.key(c))) finds.set(rooms.key(c), { key: rooms.key(c), title: [c.name, c.set_name].filter(Boolean).join(", "), show_card_id: c.show_card_id });
    const perSet = new Map<number, { name: string; slots: Set<string> }>();
    for (const h of holes.get(show.id) ?? []) {
      const s = perSet.get(h.set_id) ?? { name: h.set_name, slots: new Set() };
      s.slots.add(h.slot);
      perSet.set(h.set_id, s);
      if (!finds.has(h.hole)) finds.set(h.hole, { key: h.hole, title: `#${slotLabel(h.slot)} for your ${h.set_name}`, show_card_id: h.show_card_id });
    }
    const facts: ShowFacts = {
      phase: showPhase(show, at), vendors: posted.get(show.id)?.vendors ?? 0, posted: posted.get(show.id)?.posted ?? 0,
      cards: mine.length, only: near.length > 1 ? mine.filter((c) => showsWith.get(rooms.key(c))!.size === 1).length : 0, wants: answered.get(show.id)?.size ?? 0,
      sets: [...perSet.values()].map((s) => ({ name: s.name, holes: s.slots.size })).sort((a, b) => b.holes - a.holes),
      liked: taste && { cards: liked.get(show.id) ?? 0, things: taste.things },
    };
    out.shows.set(show.id, { ...verdict(facts, limited), show_id: show.id, facts, score: scoreOf(facts), thin: isThin(facts), finds });
  }
  return out;
}

// ---------------------------------------------------------------- which one

/** Shows further apart than this are not a choice between two weekends. */
const CHOICE_DAYS = 31;
export interface Choice<S> {
  /** going: they are going to `first` already, so it is about what `second` would add. close: neither is clearly ahead. */
  kind: "pick" | "close" | "going";
  first: S; second: S;
  /** What only one of the two has. With `going`, firstOnly is left empty. */
  firstOnly: WorthFind[]; secondOnly: WorthFind[];
  /** One of them has so little posted that this may turn around. */
  early: boolean;
}
/**
 * The show of the coming month with the most for them, and the one that has the most the first has not (or one just as good, when
 * there is one). Null when there is nothing to choose.
 */
export function chooseShow<S extends Show>(worth: Worth, shows: readonly S[], at: Clock = new Date()): Choice<S> | null {
  const inReach = (s: S) => (Date.parse(s.starts_on) - Date.parse(showToday(s.timezone, at))) / 86_400_000 <= CHOICE_DAYS;
  const ranked = shows.flatMap((show) => {
    const w = worth.shows.get(show.id);
    return w && w.score > 0 && inReach(show) ? [{ show, w, going: worth.plans.get(show.id) === "going" }] : [];
  }).sort((a, b) => Number(b.going) - Number(a.going) || b.w.score - a.w.score || (a.show.starts_on < b.show.starts_on ? -1 : 1));
  const [first] = ranked;
  const rest = ranked.filter((r) => r !== first && !r.going);
  if (!rest.length) return null;
  const have = new Set((first.going ? ranked.filter((r) => r.going) : [first]).flatMap((r) => [...r.w.finds.keys()]));
  const adds = (r: (typeof ranked)[number]) => [...r.w.finds.keys()].filter((k) => !have.has(k)).length;
  const second = !first.going && first.w.score - rest[0].w.score < 2 ? rest[0] : rest.reduce((a, b) => (adds(b) > adds(a) ? b : a));
  const secondOnly = [...second.w.finds.values()].filter((f) => !have.has(f.key));
  if (first.going && !secondOnly.length) return null;
  return {
    kind: first.going ? "going" : first.w.score - second.w.score < 2 ? "close" : "pick",
    first: first.show, second: second.show,
    firstOnly: first.going ? [] : [...first.w.finds.values()].filter((f) => !second.w.finds.has(f.key)), secondOnly,
    early: first.w.thin || second.w.thin,
  };
}

// ---------------------------------------------------------------- the one alert

/** Everybody with an active want or a hole in a set but these, by id. */
function everyoneLooking(skip: ReadonlySet<number>): Seeker[] {
  const db = getDb();
  const people = new Map<number, Seeker & { wants: Want[]; sets: BuiltSet[] }>();
  const of = (id: number) => {
    let p = people.get(id);
    if (!p) people.set(id, (p = { id, plans: new Map(), wants: [], sets: [], taste: null }));
    return p;
  };
  for (const w of db.prepare("SELECT * FROM wants WHERE paused = 0 ORDER BY id").all() as Want[]) if (!skip.has(w.user_id)) of(w.user_id).wants.push(w);
  const chases = (db.prepare("SELECT * FROM set_chases WHERE status = 'on' ORDER BY id").all() as SetChase[]).filter((c) => !skip.has(c.user_id));
  for (const s of builtSetsOf(chases)) if (s.missing.length) of(s.user_id).sets.push(s);
  for (const r of db.prepare("SELECT user_id, show_id, plan FROM show_plans").all() as { user_id: number; show_id: number; plan: ShowPlan }[]) people.get(r.user_id)?.plans.set(r.show_id, r.plan);
  return [...people.values()].sort((a, b) => a.id - b.id);
}

/** Show id -> what its cases looked like when they were gone through last. Lost at a restart, which costs one look and no second alert. */
const swept = new Map<string, string>();
/** Working this out keeps everybody else waiting. One look tells people for this long, and the next one goes on from there. */
const SWEEP_MS = 60;
/** A look at a big show that took this long or longer is followed by a rest of twenty times as long, however often its cases change. */
const SLOW_MS = 50;
const rest = new Map<string, number>();
/** Even asking whether anything changed takes some milliseconds at a show with more cards than this, so there it is asked this often at most. */
const MANY = 2000;
const CHECK_MS = 5000;
/** A round that is not finished: the last person dealt with, what the cases were when it began, and everything that was read for it. */
interface Round { after: number; looks: string; began: number; shows: Show[]; seekers: Seeker[]; rooms: Rooms }
const rounds = new Map<string, Round>();
/** What was read for a round is not relied on for longer than this. */
const ROUND_MS = 5 * 60_000;
/** Everybody with something to look for, and what all the shows they could go to hold, read once for all of them. */
function beginRound(after: number, showId: number, looks: string, skip: ReadonlySet<number>, at: Clock, began: number): Round {
  const shows = listShows({ upcoming: true, today: at });
  const seekers = everyoneLooking(skip).filter((p) => p.id > after);
  // The alert says which cards are at no other show, but nothing about sets at the others.
  const rooms = readRooms(shows.map((s) => s.id), seekers.flatMap((p) => p.wants), seekers.flatMap((p) => p.sets), [showId]);
  return { after, looks, began, shows, seekers, rooms };
}
const worthKey = (show: Show) => `worth:show:${show.id}:${show.created_at}`;

/**
 * Tell people that a show has become clearly worth the drive: once per person and show, and never about one they marked as going or
 * too far, vend at, or whose cases are too few to judge. Safe to call on every view of the show: without new cards it is one query, and at a big show it does a part each time.
 * Returns how many were told.
 */
export function sweepWorth(showId: number, at: Clock = new Date()): number {
  const show = getShow(showId);
  if (!show || showPhase(show, at) !== "upcoming") return 0;
  const db = getDb(), key = worthKey(show), began = Date.now();
  if (began < (rest.get(key) ?? 0)) return 0;
  const cases = db
    .prepare("SELECT COUNT(DISTINCT sv.id) AS posted, COUNT(*) AS cards, COALESCE(MAX(sc.id), 0) AS newest, COALESCE(MAX(sc.updated_at), '') AS changed FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.removed_at = ''")
    .get(showId) as { posted: number; cards: number; newest: number; changed: string };
  const looks = Object.values(cases).join("|");
  if (swept.get(key) === looks) {
    if (cases.cards > MANY) rest.set(key, began + CHECK_MS);
    return 0;
  }
  swept.set(key, looks);
  const { vendors, posted } = postedAt([showId]).get(showId) ?? { vendors: 0, posted: 0 };
  if (isThin({ vendors, posted })) return 0;

  const skip = new Set((db
    .prepare("SELECT user_id AS id FROM notifications WHERE dedupe_key = ? UNION SELECT user_id FROM show_plans WHERE show_id = ? UNION SELECT user_id FROM show_vendors WHERE show_id = ? UNION SELECT user_id FROM accounts_off")
    .all(key, showId, showId) as { id: number }[]).map((r) => r.id));
  const left = rounds.get(key);
  const round = left && began - left.began < ROUND_MS ? left : beginRound(left?.after ?? 0, showId, left?.looks ?? looks, skip, at, began);
  const { shows, rooms } = round;
  let told = 0;
  rounds.delete(key);
  // Cards that came after the round began were not there for the first people in it.
  if (round.looks !== looks) swept.delete(key);
  const until = Date.now() + SWEEP_MS;
  let last = 0;
  const wantsNow = db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 ORDER BY id");
  for (const person of round.seekers) {
    const { id } = person;
    if (id <= round.after || skip.has(id)) continue;
    // At least one person each time, so that it always gets further.
    if (last && Date.now() > until) {
      rounds.set(key, { ...round, after: last });
      swept.delete(key);
      break;
    }
    last = id;
    const worth = worthFor(round === left ? { ...person, wants: wantsNow.all(id) as Want[] } : person, at, shows, rooms), w = worth.shows.get(showId);
    if (!w || !isWorthIt(w.facts)) continue;
    const text = worthAlert({ name: show.name, city: show.city, when: formatDateRange(show.starts_on, show.ends_on) }, w.facts, worth.shows.size < shows.length);
    if (notify(id, { kind: "worth", text, href: `/shows/${show.slug}`, dedupeKey: key })) told++;
  }
  const took = Date.now() - began;
  if (took >= SLOW_MS) rest.set(key, Date.now() + took * 20);
  return told;
}

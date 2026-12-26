// Is it worth the drive? What the cases of shows that have not opened yet already hold for one person: cards on their want list and
// holes in their sets, or failing both the kind of card they said yes to. Made only of what those cases show in public.
//
// The page asks about every show at once, and the alert about every person at once, so nothing here goes show by show or person by
// person: what the shows hold is read once (Rooms) and everybody is matched against that.
import { getDb, kept } from "@/lib/db";
import { formatDateRange, showPhase, showToday, type Clock } from "@/lib/format";
import { portrait, traitsOf, type TasteCard } from "@/lib/taste";
import type { Show, Want } from "@/lib/types";
import { againAlert, goneAlert, isThin, isWorthIt, noLonger, scoreOf, verdict, WORTH_IT, waitsForEve, worthAlert, type ShowFacts, type Verdict } from "@/lib/worth/words";
import { slotLabel } from "@/lib/sets/checklist";
import { sameCardKey } from "./demand";
import { NotFoundError, ValidationError } from "./errors";
import { stir } from "./news";
import { notify } from "./notifications";
import { doorsNow } from "./hours";
import { holdsAt, holesAtShows } from "./set-room";
import { builtSetsOf, myBuiltSets, type BuiltSet, type SetChase } from "./sets";
import { getShow, listShows } from "./shows";
import { getTaste } from "./taste";
import { nowIso } from "./util";
import { caseMatcher, meantBy, type MatchableCard } from "./want-match";
import { twinsOf, wantKey } from "./want-twins";
import { toldGone } from "./told-gone";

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
/** `card`: the same for every copy of a card. */
type Counted = [show_card_id: number, what: string, card: string, title: string];
const titleOf = (c: Pick<RoomCard, "name" | "set_name" | "grader" | "grade">) => [c.name, c.set_name, [c.grader, c.grade].filter(Boolean).join(" ")].filter(Boolean).join(", ");
export interface ShowWorth extends Verdict {
  show_id: number;
  facts: ShowFacts;
  score: number;
  thin: boolean;
  finds: Map<string, WorthFind>;
  /** Every card and every hole that is counted, with what it is for. */
  counted: Counted[];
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
  const answered = new Map<number, Set<number>>(), found = new Map<number, Map<number, RoomCard>>(), showsWith = new Map<string, Set<number>>(), whose = new Map<number, string>();
  const rooms = known ?? readRooms(ids, wants, sets);
  // A want that stands there twice counts once.
  const here = new Set(ids), theirs = canHave(rooms, userId), twin = twinsOf(wants);
  for (const w of wants) {
    for (const c of rooms.find(w)) {
      if (!here.has(c.show_id) || (w.show_id !== null && w.show_id !== c.show_id) || !theirs(c)) continue;
      answered.set(c.show_id, (answered.get(c.show_id) ?? new Set()).add(twin.get(w.id)!));
      found.set(c.show_id, (found.get(c.show_id) ?? new Map()).set(c.show_card_id, c));
      if (!whose.has(c.show_card_id)) whose.set(c.show_card_id, wantKey(w));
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
    const counted: Counted[] = mine.map((c) => [c.show_card_id, whose.get(c.show_card_id)!, rooms.key(c), titleOf(c)]);
    const perSet = new Map<number, { name: string; slots: Set<string> }>();
    for (const h of holes.get(show.id) ?? []) {
      const s = perSet.get(h.set_id) ?? { name: h.set_name, slots: new Set() };
      if (!s.slots.has(h.slot) && !found.get(show.id)?.has(h.show_card_id)) counted.push([h.show_card_id, `s${h.hole}`, h.hole, `#${slotLabel(h.slot)} for your ${h.set_name}`]);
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
    out.shows.set(show.id, { ...verdict(facts, limited), show_id: show.id, facts, score: scoreOf(facts), thin: isThin(facts), finds, counted });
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
  for (const table of ["show_looks", "told_gone"]) getDb().prepare(`DELETE FROM ${table} WHERE show_id IN (SELECT id FROM shows WHERE ends_on < date(?, '-2 days'))`).run(showToday(null, at));
  const shows = listShows({ upcoming: true, today: at });
  const seekers = everyoneLooking(skip).filter((p) => p.id > after);
  // The alert says which cards are at no other show, but nothing about sets at the others.
  const rooms = readRooms(shows.map((s) => s.id), seekers.flatMap((p) => p.wants), seekers.flatMap((p) => p.sets), [showId]);
  return { after, looks, began, shows, seekers, rooms };
}
const worthKey = (show: Show) => `worth:show:${show.id}:${show.created_at}`;

const placed = (show: Show) => ({ name: show.name, city: show.city, when: formatDateRange(show.starts_on, show.ends_on) });
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const daysTo = (day: string, from: string) => Math.round((Date.parse(day) - Date.parse(from)) / 86_400_000);

// ---------------------------------------------------------------- what is gone again

/**
 * `seen`: what was there for them when they looked last, or were told. `had`: everything they knew of from the day before the one they looked on, which their
 * list compares with. `less`: what the last alert about less counted from. Its numbers, also when they are put right, and the names behind its link are made of that.
 */
interface Look { user_id: number; seen: string; had: string; now: string; looked: string; told: string; less: string; /** Cards that alerts have said are gone. One that is there again is taken out: if it goes once more, that is news. */ gone: string; /** Rang, as JSON. */ rang: string }
const FOR_ONE = 300;
const pack = (c: readonly Counted[]) => JSON.stringify(c.slice(0, FOR_ONE));
const unpack = (s: string) => JSON.parse(s) as Counted[];
const NEW_LOOK = { had: "[]", looked: "", told: "", less: "[]", gone: "[]", rang: "{}" };
const saveLook = (showId: number, l: Look) =>
  void getDb().prepare(
    `INSERT INTO show_looks (user_id, show_id, seen, had, now, looked, told, less, gone, rang) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, show_id) DO UPDATE SET seen = excluded.seen, had = excluded.had, now = excluded.now, looked = excluded.looked, told = excluded.told, less = excluded.less, gone = excluded.gone, rang = excluded.rang`,
  ).run(l.user_id, showId, l.seen, l.had, l.now, l.looked, l.told, l.less, l.gone, l.rang);

/** Without what they stopped looking for themselves. A card that lies in another case there as well is not gone, nor is a hole that another card fills. */
function gone(then: readonly Counted[], now: readonly Counted[], still: ReadonlySet<string>): { was: Counted[]; lost: Counted[] } {
  const cards = new Set(now.map(([, , card]) => card)), holes = new Set(now.flatMap(([, what]) => (what.startsWith("s") ? [what] : [])));
  const was = [...new Map(then.filter(([, what]) => still.has(what)).map((c) => [c[2], c])).values()];
  return { was, lost: was.filter(([, what, card]) => !cards.has(card) && !holes.has(what)) };
}
/** One list of them all, each place and what it is for once. */
const together = (...lists: Counted[][]): Counted[] => [...new Map(lists.flat().map((c) => [`${c[0]} ${c[1]}`, c])).values()];
/** They read that these are gone, so they hear of them when they are back. */
const sayGone = (userId: number, showId: number, lost: readonly Counted[]) => toldGone(userId, showId, lost.flatMap(([, what, card]) => (what.startsWith("w") ? [card] : [])));
const howMany = (c: readonly Counted[]) => new Set(c.map(([, , card]) => card)).size;

/** What alerts have said is gone. From before this was kept: what the last one counted from and is not there. */
function saidGone(l: Pick<Look, "told" | "less" | "now" | "gone">): Set<string> {
  if (l.gone) return new Set(JSON.parse(l.gone) as string[]);
  const then = new Set(unpack(l.now).map(([, , card]) => card));
  return new Set(l.told ? unpack(l.less).flatMap(([, , card]) => (then.has(card) ? [] : [card])) : []);
}
/** Of these, the ones they have themselves now: bought there, or handed over. */
function without(userId: number, c: readonly Counted[]): Counted[] {
  if (!c.length) return [];
  const theirs = new Set((getDb().prepare(
    `SELECT j.value AS id FROM json_each(@ids) j WHERE EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = j.value AND r.requester_id = @me AND r.status = 'completed' AND r.outcome IN ('sold','traded'))
       OR j.value IN (SELECT show_card_id FROM bought WHERE user_id = @me) OR EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = j.value AND h.to_id = @me AND h.status IN ('held','done'))`,
  ).all({ ids: JSON.stringify(c.map(([id]) => id)), me: userId }) as { id: number }[]).map((r) => r.id));
  return c.filter(([id]) => !theirs.has(id));
}

/** Held for somebody else is not gone: that hold may end. */
function held(then: readonly Counted[]): Counted[] {
  const ids = new Set((getDb().prepare(
    `SELECT sc.id AS id FROM json_each(?) j JOIN show_cards sc ON sc.id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
     WHERE sc.status = 'reserved' AND sc.location <> 'off_site' AND c.intent <> 'pc' AND sv.removed_at = ''`,
  ).all(JSON.stringify(then.map(([id]) => id))) as { id: number }[]).map((r) => r.id));
  return then.filter(([id]) => ids.has(id));
}
/** What they are after now, as far as `counted` says it. */
const stillAfter = (wants: readonly Want[], sets: readonly BuiltSet[]) => new Set([...wants.map(wantKey), ...sets.flatMap((s) => s.missing.map((slot) => `s${s.id}:${slot}`))]);

/** When the cases of a show were gone through last for people whose cards are gone, and how far that got. */
const checked = new Map<string, string>(), upTo = new Map<string, number>();
/**
 * How often the line may be New again after they have read it. Unread it only counts on.
 * On the day before the show and on its days: at once for every card that they have not heard of on that day. For cards that went, came back and go again: half an hour
 * after the line was New last, then two hours, then eight (`AGAIN_MS`, each time `SLOWER` times as long). A vendor who changes something and signs up again is back within
 * minutes, and one who does it all evening lights the bell six times at the most (gone-again.test.ts has the times).
 * Before that, when nobody packs the car yet: once more a day.
 * That the cards are back is New once for each time that the line was New because they went, or twice when only some come first. So it cannot be more often either.
 */
export const AGAIN_MS = 30 * 60_000, MORE_A_DAY = 1;
const SLOWER = 4;
interface Rang {
  /** The day at the show that the next three are about. */
  day: string;
  /** New again on this day, a show further away. */
  more: number;
  /** New again on this day for what they had heard of already. */
  turns: number;
  /** The cards that it said were gone on this day. */
  cards: string[];
  /** When it was New last. */
  at: number;
  /** What it said when it was New last, or was put right without anybody hearing of it. some: some are back. seen: that cards are gone, which was not New but stood there when they looked. */
  last: "gone" | "some" | "back" | "seen";
  /** What they read last is that cards are gone. */
  knew: boolean;
  /** They were told that it is worth the drive. That alert has made room for the line, and there is no second one. */
  worth: boolean;
}
/** `now`: the line of somebody from before this was kept says that cards are gone. */
function rangOf(l: Look, day: string, line: { read: string | null } | undefined, now: boolean): Rang {
  const r: Rang = { day: "", more: 0, turns: 0, cards: [], at: 0, last: now ? "gone" : "back", knew: false, worth: false, ...(JSON.parse(l.rang) as Partial<Rang>) };
  if (line?.read) r.knew = r.last !== "back";
  return r.day === day ? r : { ...r, day, more: 0, turns: 0, cards: [] };
}
/** Told and put right, one line for a show. The ones with a day behind them are from before there was only one. */
const lineOf = (userId: number, key: string) =>
  getDb().prepare("SELECT created_at AS at, read_at AS read FROM notifications WHERE user_id = ? AND dedupe_key >= ? AND dedupe_key < ? ORDER BY id DESC LIMIT 1").get(userId, `${key}:less`, `${key}:less;`) as { at: string; read: string | null } | undefined;
/** The alert of their want list says so already, and is New (tellBack in ./want-match). */
const saysBack = (userId: number, showId: number) =>
  getDb().prepare("SELECT 1 FROM notifications WHERE user_id = ? AND read_at IS NULL AND dedupe_key > 'back:' AND dedupe_key < 'back;' AND instr(dedupe_key, ?) > 0").get(userId, `:show:${showId}:by:`) !== undefined;
/** When nobody has said when the doors close. */
const LATE = 16 * 60;
/** The show is still to come, or it is one of its days and the doors have not closed: afterwards tables are packed up, and that is no news. */
function toCome(show: Show, at: Clock): boolean {
  if (showPhase(show, at) === "upcoming") return true;
  const doors = doorsNow(show, at);
  return doors !== null && doors.now < (doors.closes ?? LATE);
}
/**
 * Whoever had cards at a show to come hears of it when they go: at once when nothing is left there for something they want, when more than half of it all is
 * gone, or when it was "worth the drive" and is not any more. Less than that waits for the day before, and the page of their alerts says so (`waits`). It is ONE line for each
 * show, which always says how it stands. When more goes it is New again, on top and with the time of that, and when what they read is gone is there again (Rang says how often).
 * Gone and back before they have read it is no news. Nothing is written for a sale: this looks at what each person had.
 * Not about a show they marked as too far, and not for what they bought or stopped looking for themselves. `only`: this person, who is looking at their alerts.
 */
function tellOfLess(show: Show, at: Clock, only?: number): { told: number; done: boolean; waits: string[] } {
  const db = getDb(), key = worthKey(show), less = `${key}:less`, day = showToday(show.timezone, at), days = daysTo(show.starts_on, day), when = days < 1 ? "today" : days === 1 ? "tomorrow" : "", until = Date.now() + SWEEP_MS;
  const after = only === undefined ? upTo.get(key) ?? 0 : 0;
  const rows = db.prepare(
    `SELECT p.id AS user_id, l.seen AS seen, l.had AS had, l.now AS now, l.looked AS looked, l.told AS told, l.less AS less, l.gone AS gone, l.rang AS rang
     FROM (SELECT user_id AS id FROM show_looks WHERE show_id = @show UNION SELECT user_id FROM notifications WHERE dedupe_key = @key) p LEFT JOIN show_looks l ON l.user_id = p.id AND l.show_id = @show
     WHERE p.id > @after ${only === undefined ? "" : "AND p.id = @only"}
       AND NOT EXISTS (SELECT 1 FROM show_plans x WHERE x.user_id = p.id AND x.show_id = @show AND x.plan = 'far') AND NOT EXISTS (SELECT 1 FROM accounts_off f WHERE f.user_id = p.id)
       AND (l.now IS NULL OR l.told <> '' ${only === undefined && !when ? "" : "OR l.now <> l.seen"} OR EXISTS (SELECT 1 FROM json_each(l.now) j WHERE NOT EXISTS (
         SELECT 1 FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
         WHERE sc.id = json_extract(j.value, '$[0]') AND sc.status IN ('available','reserved') AND sc.location <> 'off_site' AND c.intent <> 'pc' AND sv.removed_at = '')))
     ORDER BY p.id`,
  ).all({ key, show: show.id, after, ...(only !== undefined && { only }) }) as (Look | { user_id: number; now: null })[];
  let told = 0;
  const waits: string[] = [], rewrite = (id: number, text: string) => void db.prepare("UPDATE notifications SET text = ? WHERE user_id = ? AND dedupe_key = ? AND text <> ?").run(text, id, key, text);
  for (const [i, l] of rows.entries()) {
    if (i && Date.now() > until) return { told, done: false, waits };
    const id = l.user_id;
    if (only === undefined) upTo.set(key, id);
    const wants = db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 ORDER BY id").all(id) as Want[], sets = myBuiltSets(id).filter((s) => s.missing.length);
    const w = worthFor({ id, plans: new Map(), wants, sets, taste: null }, at, [show]).shows.get(show.id), worth = w !== undefined && scoreOf(w.facts) >= WORTH_IT;
    // Told before this was remembered: nobody knows how many it was.
    if (l.now === null) {
      const now = pack(w?.counted ?? []);
      saveLook(show.id, { user_id: id, ...NEW_LOOK, seen: now, now });
      if (!worth) rewrite(id, noLonger(show.name));
      continue;
    }
    const seen = unpack(l.seen), from = unpack(l.less), now = [...(w?.counted ?? []), ...held(together(seen, from))], after = stillAfter(wants, sets), are = howMany(now);
    const all = gone(seen, now, after), kept = without(id, all.lost), own = new Set(all.lost.filter((c) => !kept.includes(c))), was = all.was.filter((c) => !own.has(c)), lost = kept;
    const here = new Set(now.map(([, , card]) => card)), had = saidGone(l), known = new Set([...had].filter((card) => !here.has(card))), came = known.size < had.size;
    const fresh = lost.filter(([, , card]) => !known.has(card));
    // The numbers go on from what the line counted from, also when they have looked since.
    const base = l.told && from.length ? from : seen, so = gone(base, now, after), then = without(id, so.lost);
    const first = db.prepare("SELECT read_at AS read FROM notifications WHERE user_id = ? AND dedupe_key = ?").get(id, key) as { read: string | null } | undefined;
    const line = lineOf(id, key), r = rangOf(l, day, line, l.told !== "" && had.size > 0), wasWorth = r.worth || (first !== undefined && first.read !== null), over = wasWorth && !worth;
    // What they know of is what is there, when all of it is there again.
    const next: Look = { ...l, now: pack(now), gone: JSON.stringify([...known]), ...(came && !lost.length && { seen: pack(now) }) };
    const answered = new Set(now.map(([, what]) => what)), nothing = fresh.some(([, what]) => what.startsWith("w") && !answered.has(what)), much = are < was.length && (lost.length * 2 > was.length || ((first !== undefined || r.worth) && !worth));
    const say = (c: readonly Counted[]) => goneAlert(show.name, howMany(c), are, c.some(([, what]) => what.startsWith("s")), when, over);
    const right = (text: string) => void db.prepare("UPDATE notifications SET text = ? WHERE user_id = ? AND dedupe_key >= ? AND dedupe_key < ? AND text <> ?").run(text, id, less, `${less};`, text);
    /** On top, with the time of now, and New. */
    const tell = (text: string, last: Rang["last"]) => {
      db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key >= ? AND dedupe_key < ?").run(id, less, `${less};`);
      if (notify(id, { kind: "worth", text, href: `/wants?at=${show.slug}#gone`, dedupeKey: less })) told++;
      Object.assign(r, { last, at: ms(at) });
    };
    /** `heard`: they have heard of all of it on this day. */
    const may = (heard: boolean): boolean => {
      if (!line?.read || (when && !heard)) return true;
      if (when ? ms(at) - r.at < AGAIN_MS * SLOWER ** r.turns : r.more >= MORE_A_DAY) return false;
      if (when) r.turns++;
      else r.more++;
      return true;
    };
    const tells = fresh.length > 0 && (when !== "" || nothing || much), cardsOf = (c: readonly Counted[]) => c.map(([, , card]) => card);
    if (tells && may(cardsOf(fresh).every((card) => r.cards.includes(card)))) {
      const longer = then.length >= lost.length ? then : lost;
      tell(say(longer), "gone");
      r.cards = [...new Set([...r.cards, ...cardsOf(lost)])];
      Object.assign(next, { told: day, less: pack(longer === then ? base : seen), gone: JSON.stringify([...new Set([...known, ...cardsOf(lost)])]) });
      sayGone(id, show.id, lost);
    } else {
      if (fresh.length && !tells) waits.push(waitsForEve(show.name, howMany(lost), are));
      if (line) {
        if (!from.length && lost.length) next.less = l.seen;
        if (then.length) {
          if (came && line.read && r.last === "gone" && !saysBack(id, show.id)) tell(say(then), "some");
          else right(say(then));
          if (came && r.last === "gone" && line.read) r.last = "some";
          if (only !== undefined && r.last === "back") r.last = "seen";
        } else if (are && so.was.length) {
          const text = againAlert(placed(show), are, r.worth && worth);
          if (line.read && r.last !== "back" && !saysBack(id, show.id) && (r.last !== "seen" || may(true))) tell(text, "back");
          else {
            right(text);
            // Nobody has to come and read that nothing has happened. But whoever has read that they are gone has not read this yet.
            if (!r.knew && db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND dedupe_key >= ? AND dedupe_key < ? AND read_at IS NULL").run(nowIso(), id, less, `${less};`).changes) stir(id);
            if (r.last !== "seen" || only !== undefined || saysBack(id, show.id)) r.last = "back";
          }
        }
        sayGone(id, show.id, then);
      }
    }
    // One line says it all. The alert that it is worth the drive makes room for it, and whoever has not read that one was never told so.
    if (first && (lost.length || then.length || came)) {
      if (worth) rewrite(id, worthAlert(placed(show), w.facts));
      else if (!lost.length && !then.length) { /* They stopped looking themselves. */ }
      else if (!lineOf(id, key)) rewrite(id, noLonger(show.name));
      else {
        db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(id, key);
        stir(id);
        r.worth = wasWorth;
      }
    }
    saveLook(show.id, { ...next, rang: JSON.stringify(r) });
  }
  if (only === undefined) upTo.delete(key);
  return { told, done: true, waits };
}
/** For somebody who opens their alerts: what stands there is true now. Returns a sentence for each show where something went that waits for the day before. */
export function correctMyWorth(userId: number, at: Clock = new Date()): string[] {
  const looks = getDb().prepare("SELECT s.* FROM show_looks l JOIN shows s ON s.id = l.show_id WHERE l.user_id = ? AND s.removed_at = '' ORDER BY s.starts_on").all(userId) as Show[];
  return looks.flatMap((show) => {
    if (toCome(show, at)) return tellOfLess(show, at, userId).waits;
    // The doors have closed: nothing is counted any more, and "is today" is not so for long.
    const text = (when: string) => `${show.name} is ${when}. `;
    getDb().prepare("UPDATE notifications SET text = replace(replace(text, @today, @plain), @tomorrow, @plain) WHERE user_id = @user AND dedupe_key = @key AND (instr(text, @today) = 1 OR instr(text, @tomorrow) = 1)")
      .run({ today: text("today"), tomorrow: text("tomorrow"), plain: `${show.name}: `, user: userId, key: `${worthKey(show)}:less` });
    return [];
  });
}
/** A page has just told them what there is for them at the shows to come. If some of that goes, they hear of it, also when no new card came there since they wrote their list. Writes only what is new. */
export function noteWorth(userId: number, worth: Worth): void {
  const looks = new Map((getDb().prepare("SELECT * FROM show_looks WHERE user_id = ?").all(userId) as (Look & { show_id: number })[]).map((l) => [l.show_id, l]));
  for (const [id, w] of worth.shows) {
    if (w.facts.phase !== "upcoming" || !w.counted.length) continue;
    const l = looks.get(id), seen = l ? unpack(l.seen) : [], known = new Set(seen.map(([, what, card]) => `${what} ${card}`)), more = w.counted.filter(([, what, card]) => !known.has(`${what} ${card}`));
    if (!more.length || seen.length >= FOR_ONE) continue;
    const all = pack([...seen, ...more]);
    saveLook(id, l ? { ...l, seen: all, now: pack(together(unpack(l.now), more)) } : { user_id: userId, ...NEW_LOOK, seen: all, now: all });
  }
}

export interface GoneSince { show: Show; /** What it was, and why it cannot be had there now. */ cards: { title: string; why: string }[]; /** Cards for them that are there. */ left: number; /** How many of these are only for a set of theirs. */ sets: number }
/**
 * For somebody who opens their want list: what is gone from the shows to come since the day they looked last, and from now on that is today. It stands
 * there until they look on another day. `told`: the show whose alert led them here. There it is everything that the numbers in that alert are made of, on any day.
 */
export function lookAtShows(userId: number, at: Clock = new Date(), told = ""): GoneSince[] {
  const db = getDb(), worth = worthOf(userId, at), out: GoneSince[] = [];
  const looks = new Map((db.prepare("SELECT * FROM show_looks WHERE user_id = ?").all(userId) as (Look & { show_id: number })[]).map((l) => [l.show_id, l]));
  const wants = db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused = 0 ORDER BY id").all(userId) as Want[], after = stillAfter(wants, myBuiltSets(userId));
  for (const show of listShows({ upcoming: true, today: at })) {
    const l = looks.get(show.id), w = worth.shows.get(show.id);
    if ((showPhase(show, at) !== "upcoming" && (show.slug !== told || !l)) || worth.plans.get(show.id) === "far" || (!l && !w?.counted.length)) continue;
    const day = showToday(show.timezone, at), now = [...(w?.counted ?? []), ...(l ? held(together(unpack(l.seen), unpack(l.had), unpack(l.less))) : [])], had = !l ? now : l.looked === day ? together(unpack(l.had), unpack(l.seen)) : unpack(l.seen);
    const here = new Set(now.map(([, , card]) => card));
    const next: Look = { user_id: userId, seen: pack(now), had: pack(had), now: pack(now), looked: day, told: l?.told ?? "", less: l?.less ?? "[]", rang: l?.rang ?? "{}", gone: JSON.stringify(l ? [...saidGone(l)].filter((card) => !here.has(card)) : []) };
    if (!l || next.seen !== l.seen || next.had !== l.had || next.now !== l.now || next.gone !== l.gone || l.looked !== day) saveLook(show.id, next);
    const { lost } = gone(show.slug === told && l ? together(had, unpack(l.less)) : had, now, after);
    if (!lost.length) continue;
    sayGone(userId, show.id, lost);
    // Of the number and the card together: long ago a number could go to another card, and that one may be the one that was sold.
    const sold = new Map((db.prepare("SELECT sc.id, c.name, c.set_name, c.grader, c.grade FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.status IN ('sold','traded') AND sc.id IN (SELECT value FROM json_each(?))")
      .all(JSON.stringify(lost.map(([id]) => id))) as (Pick<RoomCard, "name" | "set_name" | "grader" | "grade"> & { id: number })[]).map((r) => [r.id, titleOf(r)]));
    const wanted = howMany(now.filter(([, what]) => what.startsWith("w"))), left = howMany(now);
    out.push({ show, cards: lost.map(([id, what, , title]) => ({ title, why: sold.has(id) && (what.startsWith("s") || sold.get(id) === title) ? "Sold" : "No longer listed" })), left, sets: left - wanted });
  }
  return out;
}

/**
 * Tell people that a show has become clearly worth the drive: once per person and show, and never about one they marked as going or
 * too far, vend at, or whose cases are too few to judge. Safe to call on every view of the show: without new cards it is one query, and at a big show it does a part each time.
 * Returns how many were told.
 */
export function sweepWorth(showId: number, at: Clock = new Date()): number {
  const show = getShow(showId);
  if (!show || !toCome(show, at)) return 0;
  const db = getDb(), key = worthKey(show), began = Date.now();
  if (began < (rest.get(key) ?? 0)) return 0;
  const [cases] = kept<{ posted: number; cards: number; newest: number; changed: string }>("SELECT COUNT(DISTINCT sv.id) AS posted, COUNT(*) AS cards, COALESCE(MAX(sc.id), 0) AS newest, COALESCE(MAX(sc.updated_at), '') AS changed FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.removed_at = ''", showId);
  const stand = Object.values(cases).join("|");
  let fewer = 0;
  // Each half hour once more: a line that came too soon after the last one may be due by now.
  const seen = `${stand}|${showToday(show.timezone, at)}|${Math.floor(ms(at) / AGAIN_MS)}`;
  // Also at night: it rings nowhere, and whoever is still up packs for the show.
  if (checked.get(key) !== seen) {
    const { told, done } = tellOfLess(show, at);
    fewer = told;
    if (done) checked.set(key, seen);
  }
  // Once it is on, "worth the drive" is no alert any more. A show day is a sale every minute.
  if (showPhase(show, at) !== "upcoming") {
    const took = Date.now() - began;
    if (took >= SLOW_MS || cases.cards > MANY) rest.set(key, Date.now() + Math.max(took * 20, CHECK_MS));
    return fewer;
  }
  if (swept.get(key) === stand) {
    if (cases.cards > MANY) rest.set(key, began + CHECK_MS);
    return fewer;
  }
  swept.set(key, stand);

  const skip = new Set((db
    .prepare("SELECT user_id AS id FROM notifications WHERE dedupe_key = ? UNION SELECT user_id FROM show_looks WHERE show_id = ? AND json_extract(rang, '$.worth') = 1 UNION SELECT user_id FROM show_plans WHERE show_id = ? AND plan = 'far' UNION SELECT user_id FROM show_vendors WHERE show_id = ? UNION SELECT user_id FROM accounts_off")
    .all(key, showId, showId, showId) as { id: number }[]).map((r) => r.id));
  const left = rounds.get(key);
  const round = left && began - left.began < ROUND_MS ? left : beginRound(left?.after ?? 0, showId, left?.looks ?? stand, skip, at, began);
  const { shows, rooms } = round;
  let told = fewer;
  rounds.delete(key);
  // Cards that came after the round began were not there for the first people in it.
  if (round.looks !== stand) swept.delete(key);
  const until = Date.now() + SWEEP_MS, looks = new Map((db.prepare("SELECT * FROM show_looks WHERE show_id = ?").all(showId) as Look[]).map((l) => [l.user_id, l]));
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
    if (!w) continue;
    // More than they had there: that is what they would find. Less is for tellOfLess.
    const l = looks.get(id), counted = pack(w.counted);
    if (l ? l.now !== counted && l.now === l.seen && !gone(unpack(l.seen), w.counted, new Set(unpack(l.seen).map(([, what]) => what))).lost.length : w.counted.length) saveLook(showId, l ? { ...l, seen: counted, now: counted } : { user_id: id, ...NEW_LOOK, seen: counted, now: counted });
    if (!isWorthIt(w.facts) || person.plans.get(showId) === "going") continue;
    const text = worthAlert(placed(show), w.facts, worth.shows.size < shows.length);
    if (notify(id, { kind: "worth", text, href: `/shows/${show.slug}`, dedupeKey: key })) told++;
  }
  const took = Date.now() - began;
  if (took >= SLOW_MS) rest.set(key, Date.now() + took * 20);
  return told;
}

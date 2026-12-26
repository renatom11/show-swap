// What the home page reads. It is the most visited page, so everything that is the same for every visitor is read once and kept
// for a while, and somebody without a session costs no query at all.
import { getDb, keptWork } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { buildScene, type SceneRow } from "@/lib/home/build";
import { exampleScene } from "@/lib/home/example";
import type { Scene } from "@/lib/home/scene";
import { getCaseEntries } from "./case";
import { getShowMap } from "./maps";
import { listedAt, type Listed } from "./sheets";
import { justListed, listShows, type ShowWithStats } from "./shows";

/** Shows and counts. Also how long a show that was taken down can stay on the home page. */
export const HOME_SHOWS_MS = 30_000;
/** The hall: a card that was sold a moment ago does no harm here, and its own page says so. */
export const HOME_HALL_MS = 5 * 60_000;
/** Cards that go to the phone. A bigger show sends some from every table. */
export const HOME_CARDS = 240;
/** Live shows looked at to find one with a map and cards. */
const TRIES = 3;

interface Kept { shows?: { at: number; list: ShowWithStats[] }; hall?: { at: number; key: string; scene: Scene } }
// By connection, so that a new database starts with nothing.
const kept = new WeakMap<object, Kept>();
function mine(): Kept {
  const db = getDb();
  let k = kept.get(db);
  if (!k) kept.set(db, k = {});
  return k;
}
const time = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const fresh = (kept: { at: number } | undefined, now: number, ms: number) => kept !== undefined && now >= kept.at && now - kept.at < ms;

/** Shows that are on or coming up, soonest first, and after them those that hardly anybody has joined (justListed). At most HOME_SHOWS_MS old. */
export function homeShows(at: Clock = new Date()): ShowWithStats[] {
  const k = mine(), now = time(at);
  if (!fresh(k.shows, now, HOME_SHOWS_MS)) k.shows = { at: now, list: bareLast(listShows({ upcoming: true, today: at })) };
  return k.shows!.list;
}

/** Kept, because the home page is most often the first one somebody opens, on a server that has just started. */
const cardsAt = (showId: number): SceneRow[] =>
  keptWork(`hall ${showId}`, ["show_cards", "show_vendors", "cards~", "users~"], () => readCards(showId));
/** Cards somebody could walk up to now, one from every table before a second from any, and names that many tables have first. */
function readCards(showId: number): SceneRow[] {
  const listed = listedAt(showId), tables = new Map<string, Set<number>>();
  for (const l of listed) {
    const at = tables.get(l.name);
    if (at) at.add(l.show_vendor_id);
    else tables.set(l.name, new Set([l.show_vendor_id]));
  }
  const behind = (l: Listed) => Number(l.location === "behind_case"), many = (l: Listed) => tables.get(l.name)!.size;
  const ofTable = Map.groupBy(listed.filter((l) => l.status === "available" && l.location !== "off_site"), (l) => l.show_vendor_id);
  const picked = [...ofTable.values()]
    .flatMap((cards) => cards.sort((a, b) => behind(b) - behind(a) || many(b) - many(a) || a.id - b.id).slice(0, HOME_CARDS + 1).map((l, nth) => ({ id: l.id, table: l.show_vendor_id, nth })))
    .sort((a, b) => a.nth - b.nth || a.table - b.table).slice(0, HOME_CARDS + 1);
  return getCaseEntries(picked.map((p) => p.id)).map((r) => ({
    id: r.show_card_id, name: r.name, set_name: r.set_name, card_number: r.card_number, year: r.year, variant: r.variant, grader: r.grader, grade: r.grade,
    category: r.category, booth: r.booth, vendor: r.vendor_name, hidden: r.location === "behind_case", pc: r.intent === "pc",
  }));
}

/** The hall of a show that is open now, or the example. At most HOME_HALL_MS old. */
export function homeHall(at: Clock = new Date()): Scene {
  const live = homeShows(at).filter((s) => showPhase(s, at) === "live");
  if (!live.length) return exampleScene();
  const k = mine(), now = time(at);
  // Another show opens, or this one is taken down or renamed: look again at once.
  const key = live.map((s) => `${s.id}:${s.name}`).join();
  if (k.hall?.key !== key || !fresh(k.hall, now, HOME_HALL_MS)) k.hall = { at: now, key, scene: hallOf(live) };
  return k.hall!.scene;
}
function hallOf(live: readonly ShowWithStats[]): Scene {
  for (const show of [...live].sort((a, b) => b.card_count - a.card_count).slice(0, TRIES)) {
    const map = getShowMap(show.id);
    if (!map) continue;
    const rows = cardsAt(show.id);
    const scene = buildScene({ show: { slug: show.slug, name: show.name }, map, rows: rows.slice(0, HOME_CARDS), complete: rows.length <= HOME_CARDS });
    if (scene) return scene;
  }
  return exampleScene();
}

const bareLast = (list: ShowWithStats[]) => { const bare = new Set(list.filter(justListed)); return [...list.filter((s) => !bare.has(s)), ...bare]; };

/** The first of these that they did not call too far. */
function nearest(userId: number, shows: readonly ShowWithStats[]): ShowWithStats | undefined {
  if (!shows.length) return undefined;
  const far = new Set((getDb().prepare("SELECT show_id AS id FROM show_plans WHERE user_id = ? AND plan = 'far'").all(userId) as { id: number }[]).map((r) => r.id));
  return shows.find((s) => !far.has(s.id));
}

/**
 * The show that matters to somebody who is signed in: one they have something to do with that is on now, else the next one like
 * that, else whatever is on now or next and not too far for them. Null when there is no show at all.
 */
export function homeShowFor(userId: number, at: Clock = new Date()): { show: ShowWithStats; others: ShowWithStats[] } | null {
  const shows = homeShows(at);
  if (!shows.length) return null;
  const theirs = new Set((getDb()
    .prepare(
      `SELECT id FROM shows WHERE organizer_id = @me
       UNION SELECT show_id FROM show_vendors WHERE user_id = @me AND removed_at = ''
       UNION SELECT sv.show_id FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE w.user_id = @me
       UNION SELECT sv.show_id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         WHERE r.requester_id = @me AND r.status IN ('pending', 'confirmed')
       UNION SELECT show_id FROM show_plans WHERE user_id = @me AND plan = 'going'`,
    )
    .all({ me: userId }) as { id: number }[]).map((r) => r.id));
  const live = shows.filter((s) => showPhase(s, at) === "live");
  const show = live.find((s) => theirs.has(s.id)) ?? shows.find((s) => theirs.has(s.id)) ?? nearest(userId, live.filter((s) => !justListed(s))) ?? nearest(userId, shows) ?? shows[0];
  return { show, others: shows.filter((s) => s !== show) };
}
/** Somebody without a table at any show and without a card: perhaps here because of a box from an attic. */
export const onlyVisits = (userId: number): boolean =>
  getDb().prepare("SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM cards WHERE owner_id = @me) AND NOT EXISTS (SELECT 1 FROM show_vendors WHERE user_id = @me)").get({ me: userId }) !== undefined;

// What the home page reads. It is the most visited page, so everything that is the same for every visitor is read once and kept
// for a while, and somebody without a session costs no query at all.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { buildScene, type SceneRow } from "@/lib/home/build";
import { exampleScene } from "@/lib/home/example";
import type { Scene } from "@/lib/home/scene";
import { getShowMap } from "./maps";
import { listShows, type ShowWithStats } from "./shows";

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

/** Shows that are on or coming up, soonest first. At most HOME_SHOWS_MS old. */
export function homeShows(at: Clock = new Date()): ShowWithStats[] {
  const k = mine(), now = time(at);
  if (!fresh(k.shows, now, HOME_SHOWS_MS)) k.shows = { at: now, list: listShows({ upcoming: true, today: at }) };
  return k.shows!.list;
}

/** Cards somebody could walk up to now, one from every table before a second from any, and names that many tables have first. */
function cardsAt(showId: number): SceneRow[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM (
         SELECT sc.id, c.name, c.set_name, c.card_number, c.year, c.variant, c.grader, c.grade, c.category, sc.location, c.intent, sv.booth, u.name AS vendor, sv.id AS table_id,
           ROW_NUMBER() OVER (PARTITION BY sv.id ORDER BY sc.location = 'behind_case' DESC, names.n DESC, sc.id) AS nth
         FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id JOIN users u ON u.id = sv.user_id
           JOIN (SELECT c.name, COUNT(DISTINCT sv.id) AS n FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
                 WHERE sv.show_id = ? GROUP BY c.name) names ON names.name = c.name
         WHERE sv.show_id = ? AND sv.removed_at = '' AND sc.status = 'available' AND sc.location <> 'off_site')
       ORDER BY nth, table_id LIMIT ?`,
    )
    .all(showId, showId, HOME_CARDS + 1) as (Omit<SceneRow, "hidden" | "pc"> & { location: string; intent: string; table_id: number; nth: number })[];
  return rows.map((r) => ({
    id: r.id, name: r.name, set_name: r.set_name, card_number: r.card_number, year: r.year, variant: r.variant, grader: r.grader, grade: r.grade,
    category: r.category, booth: r.booth, vendor: r.vendor, hidden: r.location === "behind_case", pc: r.intent === "pc",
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
  const show = live.find((s) => theirs.has(s.id)) ?? shows.find((s) => theirs.has(s.id)) ?? nearest(userId, live) ?? nearest(userId, shows) ?? shows[0];
  return { show, others: shows.filter((s) => s !== show) };
}

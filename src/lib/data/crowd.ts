// Traffic for the aisles: about how full each stretch of aisle is, worked out from the walks people are on (./walk). Where they said
// they are, what they finished and when, and which stops come next. Nobody is located, and nothing is stored: it is all worked out
// from the rows a walk keeps anyway, and held in memory.
// - Routes use it to put full aisles off (crowdFor, asked by getWalk). A route somebody is given counts from that moment, so that the
//   next person is not sent to the same quiet aisle. What is lost when the server restarts is only that, and it fills up again.
// - The hall map shows it (crowdOn). That is public, so it is hard on itself: whole stretches of aisle, three levels, never a number;
//   nothing under MIN_CROWD people in a stretch or MIN_WALKERS in the hall; one picture for everybody that is taken every ten minutes
//   and does not move in between, however often somebody asks; and how many people it takes is not the same everywhere: an hour's
//   secret number decides, so that adding accounts of one's own does not count the others.
// - The organizer reads afterwards which rows routes went to and when aisles were full (whereTheCrowdGoes): rows, never vendors.
import { createHmac } from "node:crypto";
import { getDb, kept } from "@/lib/db";
import { MIN_WALKERS, Ledger, areasOf, costsFor, levelOf, levels, present, type Areas, type CrowdLevel, type Walker } from "@/lib/crowd";
import { MIN_CASES, busyLines, layoutLines, movedLine, type Jam, type RowFacts } from "@/lib/crowd/words";
import { boothIndex, matchBooths, rowOf, type BoothIndex, type FloorMap } from "@/lib/floormap";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { Arrival, RouteCrowd } from "@/lib/route";
import { stepsFrom } from "@/lib/route/steps";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError } from "./errors";
import { doorsNow } from "./hours";
import { getShowMap } from "./maps";
import { appSecret } from "./secrets";
import { getShow } from "./shows";
import { minuteAt } from "./walk";
import { atShow } from "./util";

const MIN = 60_000;
/** The database is read again after this long. In between, every step somebody takes is added as it happens. */
const FRESH_MS = 2 * MIN;
/** How long the public picture stands. */
const PICTURE_MS = 10 * MIN;
/** Somebody who has looked at their route and not tapped anything is on their way to its first stop for this long. */
const SETTING_OFF_MS = 25 * MIN;
/** And counts for this much. Some only wanted to see it. */
const MAYBE = 0.6;
/** A published level counts as "right now" for a stop this many minutes away. */
const SOON = 20;
/** Nothing is put off to the last minutes before the doors close. */
const LAST = 15;

interface Handed { at: number; order: number[]; walker: Walker }
interface State {
  map: string;
  areas: Areas;
  index: BoothIndex;
  readAt: number;
  ledger: Ledger;
  /** People who are walking, as last read. */
  walkers: Walker[];
  picture: { slot: number; levels: (CrowdLevel | null)[] } | null;
  /** Routes given to people who have not taken a step yet. */
  handed: Map<number, Handed>;
}
// One for the whole server, whichever bundle asks, and none left over from another database.
const all = (globalThis as unknown as { __showswapCrowds?: WeakMap<object, Map<number, State>> });
function states(): Map<number, State> {
  const byDb = (all.__showswapCrowds ??= new WeakMap());
  const db = getDb();
  let have = byDb.get(db);
  if (!have) byDb.set(db, (have = new Map()));
  return have;
}
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));

// ---------------------------------------------------------------- who is walking

/** What one step of a demo walker takes, and how long they are gone after a round, in minutes. */
const DEMO_STOP = 7, DEMO_REST = 15;
interface DemoWalker { n: number; stops: readonly number[]; ahead: number }
/** Made-up people on the floor of the demo show, nobody's account. They walk their round over and over, by the clock. */
function demoWalkers(showId: number): DemoWalker[] {
  return (getDb().prepare("SELECT n, stops, ahead FROM demo_walkers WHERE show_id = ? ORDER BY n").all(showId) as { n: number; stops: string; ahead: number }[])
    .map((r) => ({ n: r.n, ahead: r.ahead, stops: JSON.parse(r.stops) as number[] }));
}
const round = (w: DemoWalker) => (w.stops.length * DEMO_STOP + DEMO_REST) * MIN;
const roundStart = (w: DemoWalker, now: number) => now - ((now + w.ahead * MIN) % round(w));

function readWalkers(show: Show, index: BoothIndex, now: number): Walker[] {
  const db = getDb();
  const iso = (t: number) => new Date(t).toISOString();
  const texts = new Map<string, string[]>();
  const labels = (text: string) => {
    let l = texts.get(text);
    if (!l) texts.set(text, (l = matchBooths(text, index)));
    return l;
  };
  const out = new Map<number, { id: number; here: Walker["here"]; next: { booths: string[]; at: number }[] }>();
  // Who has not touched their walk for two hours has left it, and an unfinished route does not make them come back.
  const dues = db
    .prepare(
      `SELECT d.user_id AS id, sv.booth AS booth, d.due_at AS due FROM show_vendors sv JOIN walk_dues d ON d.show_vendor_id = sv.id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND d.left_at > ? AND d.left_at <= ? AND d.left_at <> 'demo'`,
    )
    .all(show.id, iso(now - 120 * MIN), iso(now + MIN)) as { id: number; booth: string; due: string }[];
  // Sorted here: in the query each row would be read twice.
  dues.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const get = (id: number) => {
    let w = out.get(id);
    if (!w) out.set(id, (w = { id, here: null, next: [] }));
    return w;
  };
  for (const d of dues) {
    const booths = labels(d.booth);
    if (booths.length) get(d.id).next.push({ booths, at: Date.parse(d.due) });
  }
  const heres = db
    .prepare("SELECT user_id AS id, here, updated_at AS at FROM walks WHERE show_id = ? AND day = ? AND updated_at > ? AND here NOT IN ('', '@')")
    .all(show.id, showToday(show.timezone, iso(now)), iso(now - 120 * MIN)) as { id: number; here: string; at: string }[];
  for (const h of heres) get(h.id).here = { booths: [h.here], at: Date.parse(h.at) };

  const demo = demoWalkers(show.id);
  if (demo.length) {
    const booth = new Map((db.prepare("SELECT id, booth FROM show_vendors WHERE show_id = ? AND removed_at = ''").all(show.id) as { id: number; booth: string }[]).map((r) => [r.id, r.booth]));
    for (const w of demo) {
      const began = roundStart(w, now);
      const stops = w.stops.map((id, i) => ({ booths: labels(booth.get(id) ?? ""), at: began + i * DEMO_STOP * MIN }));
      const gone = stops.filter((s) => s.at + (DEMO_STOP - 1) * MIN <= now);
      if (gone.length === stops.length) continue;
      const last = gone.at(-1);
      // Below every account's id.
      out.set(-1 - w.n, { id: -1 - w.n, here: last ? { booths: last.booths, at: last.at } : null, next: stops.slice(gone.length) });
    }
  }
  return [...out.values()];
}

/** Null when the show is not on, or has no map: without one there is no telling which booths share an aisle. */
function stateOf(show: Show, map: FloorMap | null, at: Clock): State | null {
  if (!map || showPhase(show, at) !== "live") return null;
  const now = ms(at);
  const known = states();
  const drawn = (getDb().prepare("SELECT updated_at AS at FROM show_maps WHERE show_id = ?").get(show.id) as { at: string } | undefined)?.at ?? "";
  let s = known.get(show.id);
  if (!s || s.map !== drawn) {
    const areas = areasOf(map);
    s = { map: drawn, areas, index: boothIndex(map.booths.map((b) => b.label)), readAt: -Infinity, ledger: new Ledger(areas), walkers: [], picture: null, handed: new Map() };
    known.set(show.id, s);
  }
  if (now - s.readAt >= FRESH_MS || now < s.readAt) {
    s.readAt = now;
    s.walkers = readWalkers(show, s.index, now);
    s.ledger = new Ledger(s.areas);
    for (const w of s.walkers) s.ledger.set(w, now);
    const walking = new Set(s.walkers.map((w) => w.id));
    for (const [id, h] of s.handed) {
      if (now - h.at > SETTING_OFF_MS || now < h.at || walking.has(id)) s.handed.delete(id);
      else s.ledger.set(h.walker, now);
    }
  }
  return s;
}

// ---------------------------------------------------------------- the public picture

/** How many more people than MIN_CROWD it takes here in this hour: 0, 1 or 2. */
function extra(show: Show, area: string, now: number): number {
  return createHmac("sha256", appSecret("crowd")).update(`${show.id}|${area}|${Math.floor(now / (60 * MIN))}`).digest()[0] % 3;
}
function pictureOf(show: Show, s: State, now: number): (CrowdLevel | null)[] {
  const slot = Math.floor(now / PICTURE_MS);
  if (s.picture?.slot !== slot) {
    const walkers = s.walkers.length;
    const people = present(s.areas, s.walkers, now);
    s.picture = { slot, levels: walkers < MIN_WALKERS ? s.areas.list.map(() => null) : levels(s.areas, people, (i) => extra(show, s.areas.list[i].key, now)) };
  }
  return s.picture.levels;
}

export interface CrowdArea { cells: [x: number, y: number][]; level: CrowdLevel }
export interface CrowdPicture {
  /** Only the stretches there is something to say about. */
  areas: CrowdArea[];
  /** "Packed: the aisle between rows B and C." */
  lines: string[];
}
/** Which aisles are full, for everybody. Null when there is nothing to say: no map, doors closed, or too few people walking. */
export function crowdOn(show: Show, map: FloorMap | null, at: Clock = new Date()): CrowdPicture | null {
  const s = stateOf(show, map, at);
  if (!s || doorsNow(show, at)?.state !== "open") return null;
  const shown = pictureOf(show, s, ms(at));
  const areas = s.areas.list.flatMap((a, i): CrowdArea[] => {
    const level = shown[i];
    return level ? [{ level, cells: a.cells.map((c) => [c.x, c.y]) }] : [];
  });
  return areas.length ? { areas, lines: busyLines(s.areas.list, shown) } : null;
}

// ---------------------------------------------------------------- for one route

export interface RouteTraffic {
  /** The stop this person was sent to and has not tapped anything since. It must not change while they walk there. */
  first: number | null;
  /** The order they were given before they took a step. */
  order: number[] | null;
  /** For planRoute(). `line` hears why the order changed, or null when it did not or nothing true can be said about it. */
  crowd(stops: readonly { id: number; booths: readonly string[] }[], keep: readonly number[], start: number, line: (text: string | null) => void): RouteCrowd;
  /** They have been given this route: from now on they count. */
  hand(stops: readonly { id: number; booths: readonly string[]; minute: number }[], order: readonly number[]): void;
}

/** What getWalk needs to go round full aisles. Null when that is not on: before the show, after closing, without a map, in a small show. */
export function crowdFor(userId: number, show: Show, map: FloorMap | null, at: Clock): RouteTraffic | null {
  const doors = map && doorsNow(show, at);
  if (!doors || doors.state === "closed") return null;
  const s = stateOf(show, map, at);
  if (!s) return null;
  const now = ms(at);
  const had = s.handed.get(userId);
  const few = s.ledger.people < MIN_WALKERS;
  const time = (minute: number) => now + (minute - doors.now) * MIN;
  return {
    first: !few && had && now - had.at < SETTING_OFF_MS ? had.order[0] ?? null : null,
    order: few ? null : had?.order ?? null,
    crowd(stops, keep, start, line) {
      if (few) return { costs: new Map(), slot: 1 };
      const { costs, slotMs } = costsFor(s.ledger, stops, userId, time(start));
      const booths = new Map(stops.map((x) => [x.id, x.booths]));
      return {
        costs, slot: slotMs / MIN, keep,
        accept: (plain, order) => {
          // Close to closing time, what is put off may not be seen at all.
          const before = new Map(plain.map((p) => [p.id, p.minute]));
          if (doors.closes !== null && order.some((o) => o.minute > before.get(o.id)! + 1 && o.minute + LAST > doors.closes!)) return false;
          const text = why(show, s, now, doors.now, plain, order.map((o) => o.id), booths, userId, time);
          line(text);
          return text !== null;
        },
      };
    },
    hand(stops, order) {
      const walker: Walker = { id: userId, here: null, next: stops.map((x) => ({ booths: x.booths, at: time(x.minute) })), weight: MAYBE };
      // Looking again is not setting off again.
      const since = had && had.order[0] === order[0] ? had.at : now;
      s.handed.set(userId, { at: since, order: [...order], walker: since === now ? walker : had!.walker });
      if (since === now) s.ledger.set(walker, now);
    },
  };
}

/** The sentence for a changed order: the first full aisle it puts off. Null when no aisle is full enough to say so. */
function why(
  show: Show, s: State, now: number, clock: number, plain: readonly Arrival[], order: readonly number[],
  booths: ReadonlyMap<number, readonly string[]>, me: number, time: (minute: number) => number,
): string | null {
  const shown = pictureOf(show, s, now);
  const place = new Map(order.map((id, i) => [id, i]));
  let later: string | null = null;
  for (const [i, p] of plain.entries()) {
    const behind = new Set(plain.slice(i + 1).map((x) => x.id));
    const label = booths.get(p.id)?.[0];
    const at = label ? s.areas.at.get(label) ?? [] : [];
    if (!label || !at.length) continue;
    const least = (level: (area: number) => CrowdLevel | null, of: readonly number[] = at) => of.reduce<number>((m, a) => Math.min(m, level(a) ?? 0), 3) as CrowdLevel | 0;
    // Only what is somewhere else, and where it is not as full: across the same aisle is no reason.
    const sooner = order.slice(0, place.get(p.id)).filter((id) => behind.has(id)).map((id) => booths.get(id)![0]).filter((b) => {
      const there = s.areas.at.get(b) ?? [];
      return !there.some((a) => at.includes(a)) && least((a) => shown[a], there) < Math.max(2, least((a) => shown[a]));
    });
    if (!sooner.length) continue;
    const whole = (level: CrowdLevel) => s.areas.list.every((a, j) => a.rows.join() !== s.areas.list[at[0]].rows.join() || (shown[j] ?? 0) >= level);
    const today = least((a) => shown[a]);
    if (today >= 2 && p.minute - clock <= SOON) return movedLine({ booth: label, whole: whole(today as CrowdLevel), level: today as CrowdLevel, minute: null, sooner });
    if (later) continue;
    const load = s.ledger.load(time(p.minute), me);
    const mean = s.ledger.mean(load);
    const then = least((a) => levelOf(load[a], s.areas.list[a].cells.length, mean, extra(show, s.areas.list[a].key, now)));
    if (then >= 2) later = movedLine({ booth: label, whole: false, level: then as CrowdLevel, minute: Math.max(p.minute, clock + 10), sooner });
  }
  return later;
}

/** Somebody took a step: what is known about them is replaced. Costs nothing while nobody has asked about this show. */
export function noteRoute(showId: number, userId: number, here: string, next: readonly { booths: string; at: number }[], now: number): void {
  const s = states().get(showId);
  if (!s) return;
  s.handed.delete(userId);
  s.ledger.set({ id: userId, here: here ? { booths: [here], at: now } : null, next: next.map((n) => ({ booths: matchBooths(n.booths, s.index), at: n.at })).filter((n) => n.booths.length) }, now);
}

// ---------------------------------------------------------------- for the organizer

/** Under this many routes a row that is on none of them says nothing about the hall. */
export const MIN_ROUTES = 20;
/** On fewer routes than this share of them, a row is one hardly any route reaches. */
const HARDLY = 0.1;
/** An hour needs this many stops before it can be called a jam, and an aisle this many of them. */
const JAM_HOUR = 20, JAM_AISLE = 8;
/** And this many times its share of the floor. */
const JAM = 1.8;

export interface CrowdReport {
  map: FloorMap;
  /** People who walked a route. */
  routes: number;
  /** Not enough of them yet to say anything: everything below is empty. */
  enough: boolean;
  over: boolean;
  quiet: string[];
  jams: string[];
  /** Rows with too few cases to say anything about. "" when there are none. */
  thin: string;
  idea: string;
  /** For the picture: the booths of quiet rows, and of rows nothing is known about, and the floor of aisles that jam. */
  quietBooths: string[];
  thinBooths: string[];
  jamCells: [x: number, y: number][];
}

/** "Where the crowd goes". Organizer only. Null without a map. Rows and aisles, never which vendor. */
export function whereTheCrowdGoes(userId: number, showId: number, at: Clock = new Date()): CrowdReport | null {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can see where the crowd goes");
  const map = getShowMap(showId);
  if (!map) return null;
  const phase = showPhase(show, at);
  const over = phase === "past";
  const out: CrowdReport = { map, routes: 0, enough: false, over, quiet: [], jams: [], thin: "", idea: "", quietBooths: [], thinBooths: [], jamCells: [] };
  if (phase === "upcoming") return out;

  const db = getDb();
  const areas = areasOf(map);
  const index = boothIndex(map.booths.map((b) => b.label));
  const vendors = db
    .prepare("SELECT sv.id, sv.booth, EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = sv.id) AS cased FROM show_vendors sv WHERE sv.show_id = ? AND sv.removed_at = ''")
    .all(showId) as { id: number; booth: string; cased: number }[];
  const booths = new Map(vendors.map((v) => [v.id, matchBooths(v.booth, index)]));
  const now = ms(at);
  const today = showToday(show.timezone, at);

  // Person -> vendors on their route. Only people who set off, whatever became of the rest of it.
  const routes = new Map<number, Set<number>>();
  for (const r of db.prepare("SELECT user_id AS id FROM walks WHERE show_id = ?").all(showId) as { id: number }[]) routes.set(r.id, new Set());
  const done = kept(
    `SELECT DISTINCT x.user_id AS id, sc.show_vendor_id AS at, x.done_at AS done FROM ${atShow("walk_cards")} WHERE sv.show_id = ? AND x.done_at IS NOT NULL`,
    showId,
  ) as { id: number; at: number; done: string }[];
  for (const r of done) routes.get(r.id)?.add(r.at);
  for (const r of db.prepare("SELECT DISTINCT user_id AS id, show_vendor_id AS at FROM walk_seen WHERE show_id = ?").all(showId) as { id: number; at: number }[]) routes.get(r.id)?.add(r.at);
  // One stop is one person at one table in one hour, however many cards they saw there.
  const visits = new Map<string, { hour: number; key: string; at: number }>();
  const visit = (id: number, vendor: number, t: string) => {
    const [day, hour] = [showToday(show.timezone, t), Math.floor(minuteAt(show, t) / 60)];
    // The hour that is running is left out: half of it says nothing, and it would show single steps.
    if (day === today && !over && hour >= Math.floor(minuteAt(show, at) / 60)) return;
    visits.set(`${id}|${vendor}|${day}|${hour}`, { hour, key: `${day}|${hour}`, at: vendor });
  };
  for (const r of done) if (routes.has(r.id)) visit(r.id, r.at, r.done);
  const demo = demoWalkers(showId);
  if (demo.length) {
    const doors = doorsNow(show, at);
    const since = doors ? now - (doors.now - Math.max(doors.opens ?? 0, doors.now - 360)) * MIN : now;
    for (const w of demo) {
      routes.set(-1 - w.n, new Set(w.stops));
      if (doors) for (let t = roundStart(w, now); t > since - round(w); t -= round(w)) {
        w.stops.forEach((id, i) => { const when = t + i * DEMO_STOP * MIN; if (when >= since && when < now) visit(-1 - w.n, id, new Date(when).toISOString()); });
      }
    }
  }
  out.routes = routes.size;
  if (routes.size < MIN_ROUTES) return out;
  out.enough = true;

  // ---- Rows
  const rowBooths = new Map<string, string[]>();
  for (const b of map.booths) { const row = rowOf(b.label); if (row) rowBooths.set(row, [...(rowBooths.get(row) ?? []), b.label]); }
  const steps = map.landmarks.some((m) => m.kind === "entrance") ? stepsFrom(map, null) : null;
  const far = new Map([...rowBooths].map(([row, labels]) => {
    const d = steps ? labels.flatMap((l) => steps([l]) ?? []) : [];
    return [row, d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0];
  }));
  const farthest = Math.max(...far.values());
  const facts = [...rowBooths].map(([row, labels]): RowFacts => {
    const there = new Set(vendors.filter((v) => v.cased && booths.get(v.id)!.some((l) => rowOf(l) === row)).map((v) => v.id));
    return { row, booths: labels.length, cases: there.size, routes: [...routes.values()].filter((r) => [...there].some((id) => r.has(id))).length, farthest: farthest > 0 && far.get(row) === farthest };
  });
  const quiet = facts.filter((r) => r.cases >= MIN_CASES && r.routes < routes.size * HARDLY).sort((a, b) => a.routes / a.cases - b.routes / b.cases).slice(0, 3);
  const thin = facts.filter((r) => r.cases < MIN_CASES).map((r) => r.row);

  // ---- Aisles, whole ones: where two halves differ, the picture is of no more use to the next layout
  const whole = new Map<string, { rows: string[]; squares: number; cells: [number, number][]; list: Set<number> }>();
  areas.list.forEach((a, i) => {
    const key = a.rows.includes("~") ? a.key : a.key.replace(/#\d+$/, "");
    const w = whole.get(key) ?? { rows: a.rows, squares: 0, cells: [], list: new Set() };
    w.squares += a.cells.length;
    w.cells.push(...a.cells.map((c): [number, number] => [c.x, c.y]));
    w.list.add(i);
    whole.set(key, w);
  });
  const floor = [...whole.values()].reduce((n, w) => n + w.squares, 0) || 1;
  const byHour = new Map<string, number>();
  for (const v of visits.values()) byHour.set(v.key, (byHour.get(v.key) ?? 0) + 1);
  const jams: (Jam & { cells: [number, number][]; stops: number })[] = [];
  for (const w of whole.values()) {
    if (w.rows.includes("~")) continue;
    const here = new Map<string, { hour: number; n: number }>();
    for (const v of visits.values()) {
      const at = booths.get(v.at)?.flatMap((l) => areas.at.get(l) ?? []) ?? [];
      if (!at.length) continue;
      const h = here.get(v.key) ?? { hour: v.hour, n: 0 };
      h.n += at.filter((a) => w.list.has(a)).length / at.length;
      here.set(v.key, h);
    }
    const full = [...here].filter(([key, h]) => byHour.get(key)! >= JAM_HOUR && h.n >= JAM_AISLE && h.n / byHour.get(key)! >= JAM * (w.squares / floor));
    const hours = [...new Set(full.map(([, h]) => h.hour))].sort((a, b) => a - b);
    // The longest stretch of hours in a row.
    let best: number[] = [], run: number[] = [];
    for (const h of hours) { run = run.length && h === run[run.length - 1] + 1 ? [...run, h] : [h]; if (run.length > best.length) best = run; }
    if (!best.length) continue;
    const then = full.filter(([, h]) => best.includes(h.hour));
    const stops = then.reduce((n, [, h]) => n + h.n, 0);
    jams.push({ rows: w.rows, from: best[0], to: best[best.length - 1], share: stops / then.reduce((n, [key]) => n + byHour.get(key)!, 0), floor: w.squares / floor, cells: w.cells, stops });
  }
  jams.sort((a, b) => b.stops - a.stops);
  const worst = jams.slice(0, 2);
  const days = Math.round((Date.parse(show.ends_on) - Date.parse(show.starts_on)) / 86_400_000) + 1;
  return {
    ...out, ...layoutLines({ quiet, jams: worst, thin, over, days }),
    quietBooths: quiet.flatMap((r) => rowBooths.get(r.row)!), thinBooths: thin.flatMap((r) => rowBooths.get(r)!), jamCells: worst.flatMap((j) => j.cells),
  };
}

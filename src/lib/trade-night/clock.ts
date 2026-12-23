// The evening's clock: which round it is, worked out from the time and never kept going by anybody. Pure.
import type { Show } from "@/lib/types";

const MIN = 60_000;
/** One round. The last one takes what is left, so that nobody sits down for five minutes. */
export const ROUND_MINUTES = 25;
/** Less than this until the end is no round of its own. */
export const SHORTEST_ROUND = 10;
/** "I'm here" can be said from this long before the first round. */
export const EARLY_MINUTES = 60;
export const MAX_NIGHT_MINUTES = 8 * 60;
/** Paused and forgotten: this long after the end the evening is over anyway. */
const FORGOTTEN_MINUTES = 120;

export interface NightClock {
  /** ms. `ends_at` has the extra rounds in it. */
  starts_at: number; ends_at: number;
  /** 0: not begun. */
  round: number;
  round_ends: number;
  /** 0: running. */
  paused_at: number;
  /** 0: not over. */
  ended_at: number;
}

const roundMs = (left: number) => (left < (ROUND_MINUTES + SHORTEST_ROUND) * MIN ? left : ROUND_MINUTES * MIN);

/** The clock as it stands at `now`. A server that slept through a round does not go back for it. */
export function tick(c: NightClock, now: number): NightClock {
  if (c.ended_at) return c;
  if (c.paused_at) return now - Math.max(c.ends_at, c.paused_at) >= FORGOTTEN_MINUTES * MIN ? { ...c, ended_at: now } : c;
  let { round, round_ends } = c;
  if (!round) {
    if (now < c.starts_at) return c;
    round = 1;
    round_ends = c.starts_at + roundMs(c.ends_at - c.starts_at);
  }
  while (now >= round_ends) {
    const left = c.ends_at - round_ends;
    if (left < SHORTEST_ROUND * MIN) return { ...c, round, round_ends, ended_at: round_ends };
    round++;
    round_ends += roundMs(left);
  }
  return round === c.round ? c : { ...c, round, round_ends };
}

/** Rounds of the whole evening, as it looks now. */
export function roundsInAll(c: NightClock): number {
  let n = c.round, at = c.round_ends;
  if (!n) { n = 1; at = c.starts_at + roundMs(c.ends_at - c.starts_at); }
  for (; c.ends_at - at >= SHORTEST_ROUND * MIN; n++) at += roundMs(c.ends_at - at);
  return n;
}

/** Start the first round now, before its time or after waiting for people. */
export function startNow(c: NightClock, now: number): NightClock {
  return c.round || c.ended_at ? c : { ...c, paused_at: 0, round: 1, round_ends: now + Math.max(roundMs(c.ends_at - now), SHORTEST_ROUND * MIN) };
}
export function pause(c: NightClock, now: number): NightClock {
  return c.paused_at || c.ended_at ? c : { ...c, paused_at: now };
}
/** The round goes on for as long as it still had. */
export function carryOn(c: NightClock, now: number): NightClock {
  if (!c.paused_at || c.ended_at) return c;
  if (!c.round) return now < c.starts_at ? { ...c, paused_at: 0 } : startNow(c, now);
  return { ...c, paused_at: 0, round_ends: c.round_ends + (now - c.paused_at) };
}

const zones = new Map<string, Intl.DateTimeFormat>();
/** The instant of a wall-clock time where the show is, in ms. `minute` may run past midnight. */
export function instantOf(show: Pick<Show, "timezone">, day: string, minute: number): number {
  const wall = Date.parse(`${day}T00:00:00Z`) + minute * MIN;
  let read = zones.get(show.timezone);
  if (!read) {
    read = new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    zones.set(show.timezone, read);
  }
  const f = read;
  const shown = (at: number) => {
    const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  let at = wall;
  // Twice, for the nights when the clocks change.
  for (let i = 0; i < 2; i++) at += wall - shown(at);
  return at;
}

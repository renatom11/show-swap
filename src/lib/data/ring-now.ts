// "Ring my phone": how it is now. Read right before a phone is rung, so it never says what was true a moment ago, and says nothing about
// what somebody has seen, answered or given up since.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { showToday } from "@/lib/format";
import { shortTime } from "@/lib/hours";
import { isNotToday } from "@/lib/away";
import { clockText } from "@/lib/clock";
import { CLOSING_LAST, CLOSING_MIN, SAID, WORTH_MIN, untilMorning, type RingKind, type Words } from "@/lib/ring/words";
import { instantOf } from "@/lib/trade-night/clock";
import type { Show } from "@/lib/types";
import { breakAt } from "./away";
import { doorsNow, rowOn } from "./hours";
import { huntMeeting } from "./hunt";
import { offersOpen } from "./offered";
import { countRequests } from "./reservations";
import { getShow } from "./shows";
import { closedTo } from "./standing";
import { minuteAt } from "./walk";
import { wordToRing } from "./word-ring";

export interface RingRow { user_id: number; key: string; kind: RingKind; about: number; hint: string; ref: string; due_at: string; rang_at: string }
/** `ref`: what it is about; the same one does not ring again. `until`: not true any more after this. `quiet`: they know, but it counts as said. */
export interface Rings { ref: string; words: Words; until: number; high?: boolean; quiet?: boolean; day: string }
export type Now = Rings | { later: number } | null;

const MIN = 60_000;
/** They stood there and saw it on the screen when they took the number. */
const SEEN_MS = 60_000;
/** A table may end its numbers and give them back this often before a phone stops saying so. */
const MOST_TURNS = 3;
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];

export function howIsIt(r: RingRow, now: number): Now {
  const at = new Date(now), until = now + WORTH_MIN[r.kind as "line"] * MIN;
  if (r.kind === "try") return { ref: r.hint, words: { ...SAID.trying(), u: "/alerts" }, until, high: true, day: "" };
  if (r.kind === "said") {
    const said = JSON.parse(r.hint) as Words & { show: number; line?: boolean }, show = getShow(said.show);
    // The show itself is gone, and they stand in a line at it: what is known about it is under the bell.
    if (!show && said.line) return { ref: "said", words: { t: said.t, b: said.b, u: "/alerts", l: said.l }, until, day: "" };
    return show && offersOpen(show, at) ? { ref: "said", words: { t: said.t, b: said.b, u: said.u, l: said.l }, until, day: showToday(show.timezone, at) } : null;
  }
  const had = r.kind === "line" ? line(r, now) : r.kind === "table" ? table(r, now) : r.kind === "ask" ? asked(r) : r.kind === "hold" ? hold(r) : r.kind === "msg" ? message(r) : r.kind === "close" ? closing(r, now) : r.kind === "meet" ? meets(r, now) : r.kind === "word" ? word(r, now) : null;
  if (!had || "later" in had) return had;
  const { show, ...rest } = had;
  // At the show and on the day before, when tables are set up. At any other time it waits under the bell and at the top of the page.
  if (!offersOpen(show, at)) return null;
  if (r.kind !== "line" && r.kind !== "close") {
    const morning = untilMorning(minuteAt(show, at)), doors = morning ? doorsNow(show, at) : null;
    if (morning && !(doors && doors.state === "open" && (doors.opens !== null || doors.closes !== null))) return { later: now + morning * MIN };
  }
  return { until, day: showToday(show.timezone, at), ...rest };
}
type Had = (Omit<Rings, "until" | "day"> & { until?: number; show: Show }) | { later: number } | null;

function line(r: RingRow, now: number): Had {
  const p = one<{ number: number; state: string; pos: number; taken_at: string; called_at: string; keep_until: string; coming: number; again: number; unheard: number; ended_at: string; table: number; booth: string; show: number }>(
    "SELECT p.*, sv.id AS \"table\", sv.booth, sv.show_id AS show FROM line_places p JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.id = ? AND p.user_id = ?", r.about, r.user_id);
  const show = p && getShow(p.show);
  if (!p || !show) return null;
  const u = `/shows/${show.slug}/vendors/${p.table}#number`, keep = Date.parse(p.keep_until);
  // How often this number was ended and given back. A table that goes on switching does not go on ringing: after that only a real call does.
  const times = Number(/#(\d)$/.exec(r.ref)?.[1] ?? 0), wasOver = r.ref.startsWith("over"), enough = times >= MOST_TURNS;
  if (p.state === "called") {
    // On their way: they have seen it.
    return p.coming || keep <= now ? null : { ref: `called${p.again}#${times}`, quiet: wasOver && enough, show, until: keep, high: true, words: { ...SAID.turn(p.number, p.booth, clockText(minuteAt(show, p.keep_until))), u } };
  }
  if (p.state === "off" || p.state === "quiet") {
    if (now - Date.parse(p.ended_at) > 30 * MIN || r.ref.startsWith(`over${p.ended_at}#`)) return null;
    return { ref: `over${p.ended_at}#${Math.min(MOST_TURNS, times + 1)}`, quiet: enough, show, high: true, words: { ...SAID.lineOver(p.number, p.booth), u } };
  }
  if (p.state !== "waiting") return null;
  if (wasOver) return { ref: `back#${times}`, quiet: enough, show, high: true, words: { ...SAID.lineBack(p.number, p.booth), u } };
  const first = !one("SELECT 1 FROM line_places WHERE show_vendor_id = ? AND state = 'waiting' AND pos < ? LIMIT 1", p.table, p.pos);
  if (!first || one("SELECT 1 FROM table_lines l, json_each(NULLIF(l.feet, '')) f WHERE l.show_vendor_id = ? AND json_extract(f.value, '$.at') IS NULL AND json_extract(f.value, '$.n') < ? LIMIT 1", p.table, p.pos)) return null;
  // Nobody is at the table: there is nothing to walk to yet. Asked again when they said they are back, or as soon as they are (./away-end).
  const gone = breakAt(show, p.table, new Date(now));
  if (gone) return isNotToday(gone) ? null : { later: Math.max(gone.until, now + MIN) };
  return { ref: `next${p.again}#${times}`, show, high: true, quiet: enough || now - Date.parse(p.taken_at) < SEEN_MS, words: { ...(one("SELECT 1 FROM table_lines WHERE show_vendor_id = ? AND calls = 0", p.table) ? SAID.nextFirst : p.unheard === 1 ? SAID.nextUnheard : SAID.next)(p.number, p.booth), u } };
}

function table(r: RingRow, now: number): Had {
  const t = one<{ show: number; day: string }>("SELECT sv.show_id AS show, l.day FROM table_lines l JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE l.show_vendor_id = ? AND sv.user_id = ? AND l.waiting > 0", r.about, r.user_id);
  const show = t && getShow(t.show);
  return t && show && t.day === showToday(show.timezone, new Date(now)) ? { ref: t.day, show, words: { ...SAID.table(), u: `/my-shows/${show.slug}#line` } } : null;
}

function asked(r: RingRow): Had {
  const rows = all<{ id: number; asked_with: number }>("SELECT id, asked_with FROM reservations WHERE id IN (SELECT value FROM json_each(?)) AND status = 'pending' ORDER BY id", r.hint), ids = rows.map((x) => x.id), show = getShow(r.about);
  if (!show || !ids.length || ids[ids.length - 1] <= Number(r.ref)) return null;
  return { ref: String(ids[ids.length - 1]), show, words: { ...(countRequests(rows) === 1 && rows.length > 1 ? SAID.asksMany(rows.length) : SAID.asks(countRequests(rows))), u: "/reservations?tab=requests" } };
}

function hold(r: RingRow): Had {
  const h = one<{ status: string; card: string; booth: string; show: number }>(
    `SELECT r.status, sc.status AS card, ${CARD_BOOTH} AS booth, sv.show_id AS show FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.id = ? AND r.requester_id = ?`, r.about, r.user_id);
  const show = h && getShow(h.show);
  if (!h || !show || (h.status !== "confirmed" && h.status !== "declined")) return null;
  const say = h.status === "confirmed" ? SAID.yes : h.card === "sold" || h.card === "traded" ? SAID.gone : r.hint ? SAID.ended : SAID.no;
  return { ref: h.status, show, high: h.status === "declined", words: { ...say(h.booth), u: "/reservations" } };
}

/** Once for each word, whatever is corrected in it later. */
function word(r: RingRow, now: number): Had {
  const w = r.ref ? null : wordToRing(r.user_id, r.about, now), show = w && getShow(w.showId);
  return show ? { ref: "word", show, until: Math.min(w!.until, now + WORTH_MIN.word * MIN), words: { ...SAID.word(show.name), u: "/alerts" } } : null;
}

function meets(r: RingRow, now: number): Had {
  const show = getShow(r.about), m = show && huntMeeting(r.user_id, show, new Date(now));
  if (!show || !m?.with) return null;
  const u = `/shows/${show.slug}/together`;
  // Nothing rang before: then there is nothing to take back.
  if (!m.text) return r.ref ? { ref: "off", show, words: { ...SAID.meetOff(), u } } : null;
  return { ref: m.text, show, words: { ...(m.time ? SAID.meet(m.time) : SAID.meetLater()), u } };
}

function message(r: RingRow): Had {
  const m = one<{ id: number; sender_id: number; read_at: string | null; show: number | null; card: number | null }>(
    "SELECT m.id, m.sender_id, m.read_at, t.show_id AS show, t.show_card_id AS card FROM messages m JOIN threads t ON t.id = m.thread_id WHERE m.thread_id = ? ORDER BY m.id DESC LIMIT 1", r.about);
  const show = m?.show ? getShow(m.show) : null;
  // They have answered, or read it on another screen.
  if (!m || !show || m.read_at || m.sender_id === r.user_id || m.id <= Number(r.ref)) return null;
  // Blocked, paused or gone since they wrote it.
  if (closedTo(r.user_id).has(m.sender_id)) return null;
  return { ref: String(m.id), show, words: { ...SAID.message(m.card !== null), u: `/inbox/${r.about}` } };
}

/** The doors close for good and a card is still kept for them, or a card of theirs is still in somebody else's case. Only the last day: a hold lasts as long as the show. */
function closing(r: RingRow, now: number): Had {
  const show = getShow(r.about);
  if (!show || r.ref) return null;
  const last = rowOn(show, show.ends_on);
  // The demo's doors never close.
  if (!last || last.closes === null || last.demo === 1) return null;
  const until = instantOf(show, show.ends_on, last.closes);
  if (now > until - CLOSING_LAST * MIN) return null;
  if (now < until - CLOSING_MIN * MIN) return { later: until - CLOSING_MIN * MIN };
  if (r.hint === "lent") {
    const out = all<{ booth: string }>(`SELECT COALESCE(${CARD_BOOTH}, l.booth) AS booth FROM lent_cards l LEFT JOIN show_cards sc ON sc.id = l.show_card_id LEFT JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE l.owner_id = ? AND l.show_id = ? AND l.state = 'in' AND l.owner_at = ''`, r.user_id, show.id);
    return out.length ? { ref: show.ends_on, show, until, words: { ...SAID.collect(shortTime(last.closes), out[0].booth, out.length), u: `/shows/${show.slug}/lent` } } : null;
  }
  const held = all<{ booth: string }>(
    `SELECT ${CARD_BOOTH} AS booth FROM reservations r CROSS JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = ? AND r.status = 'confirmed' AND sv.show_id = ?`, r.user_id, show.id);
  return held.length ? { ref: show.ends_on, show, until, words: { ...SAID.closing(shortTime(last.closes), held[0].booth, held.length), u: "/reservations" } } : null;
}

// The facts of "Your day at the show" (src/lib/day), gathered from what one person did. Two rules. It has to be true: a booth counts
// only when something happened there that needs a person standing in front of it, and a card only when a deal says that it changed
// hands. And it may only be about them: whoever else was in it (who sold it without a table, who the third person in a trade was, who
// asked for a second look) is left out here already, not later.
import { isSoldCopy } from "./handed";
import { getDb, keptHere } from "@/lib/db";
import { formatDateRange } from "@/components/format";
import { boothIndex, matchBooths, type FloorMap } from "@/lib/floormap";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { planRoute } from "@/lib/route";
import type { Show } from "@/lib/types";
import { isEmpty, plain, type DayCard, type DayFacts, type DayLook, type DaySet, type DayStamp, type DayWalk, type TableFacts, type Via, type WalkFacts } from "@/lib/day/facts";
import { getCase } from "./case";
import { NotFoundError } from "./errors";
import { doorsNow, opensOn, showLength } from "./hours";
import { getShowMap } from "./maps";
import { goneHere, showRecap } from "./recap";
import { builtSetsWith, type SetChase, type SlotCard } from "./sets";
import { getShow } from "./shows";
import { getRegistration } from "./vendors";
import { minuteAt } from "./walk";

export type DaySide = "walk" | "table";
/** Any number of people below this could point at one of them. */
const MIN_PEOPLE = 3;
/** Vendors mark cards, and people take them into their collection, in the days after the doors close. */
const GRACE_DAYS = 3;
const ENTRANCE = "@";
const MAX_STOPS = 40;
/** When nobody said when the doors close. */
const EVENING = 17 * 60;

const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Which day of the show this belongs to. "after": in the days after it. Null: it has nothing to do with the show. */
function dayOf(show: Show, at: string): string | null {
  const day = showToday(show.timezone, at);
  if (day < show.starts_on || day > plusDays(show.ends_on, GRACE_DAYS)) return null;
  // A show of one day has nowhere else to put it.
  return day <= show.ends_on ? day : show.starts_on === show.ends_on ? show.ends_on : "after";
}

interface Subject { name: string; set_name: string; card_number: string; year: number | null; variant: string; grader: string; grade: string }
const FIELDS = ["name", "set_name", "card_number", "year", "variant", "grader", "grade"] as const;
const fields = (alias: string) => FIELDS.map((f) => `${alias}.${f} AS ${f}`).join(", ");
const subject = (r: Subject): Subject => ({
  name: plain(r.name) || "Card", set_name: plain(r.set_name), card_number: plain(r.card_number), year: r.year, variant: plain(r.variant), grader: plain(r.grader), grade: plain(r.grade),
});

/** Vendors whose table at this show is public, by user. Everybody else has no name here. */
type Tables = Map<number, { name: string; booth: string }>;
function publicTables(showId: number): Tables {
  const rows = getDb()
    .prepare(
      `SELECT sv.user_id AS id, u.name AS name, sv.booth AS booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = u.id)`,
    )
    .all(showId) as { id: number; name: string; booth: string }[];
  return new Map(rows.map((r) => [r.id, { name: plain(r.name), booth: plain(r.booth) }]));
}

interface Taken extends Subject {
  id: string; at: string; via: Via; from_id: number | null; booth: string; people: number; gave: string; gave_id: number | null;
  /** When they first said they wanted it, if that is known. */
  since: string | null; show_card_id: number | null;
  /** Theirs now, in their own collection. */
  new_card_id: number | null;
}
/** Somebody stood at a table. sure: they said so, or did something there. Otherwise the vendor closed a deal, which happens at the table nearly always. */
interface Visit { at: string; host: number; sure: boolean }

/** Cards that came home from this show, each one once. */
function taken(userId: number, show: Show): Taken[] {
  const db = getDb();
  const rows: Taken[] = [
    ...(db.prepare(
      `SELECT 't' || tc.id AS id, t.updated_at AS at, 'trade' AS via, t.vendor_id AS from_id, '' AS booth, 1 AS people, NULL AS since, tc.show_card_id AS show_card_id, NULL AS new_card_id,
              (SELECT CASE COUNT(*) WHEN 1 THEN MAX(o.name) ELSE '' END FROM trade_cards o WHERE o.trade_id = t.id AND o.side = 'attendee') AS gave,
              (SELECT MAX(o.card_id) FROM trade_cards o WHERE o.trade_id = t.id AND o.side = 'attendee') AS gave_id,
              (SELECT COUNT(*) FROM trade_cards o WHERE o.trade_id = t.id AND o.side = 'vendor') AS got, ${fields("tc")}
       FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id
       WHERE t.attendee_id = ? AND t.show_id = ? AND t.status = 'completed' AND tc.side = 'vendor'
         AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = tc.reservation_id AND r.outcome = 'available')`,
    ).all(userId, show.id) as (Taken & { got: number })[]).map(({ got, ...r }) => ({ ...r, gave: got === 1 ? r.gave : "" })),
    ...(db.prepare(
      `SELECT 'l' || l.id AS id, l.updated_at AS at, 'loop' AS via, CASE g.from_case WHEN 1 THEN g.giver_id END AS from_id, '' AS booth, l.size AS people, NULL AS since,
              g.show_card_id AS show_card_id, NULL AS new_card_id, '' AS gave, NULL AS gave_id, ${fields("c")}
       FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN cards c ON c.id = g.card_id
       WHERE g.receiver_id = ? AND l.show_id = ? AND l.status = 'done'
         AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = g.reservation_id AND r.outcome = 'available')`,
    ).all(userId, show.id) as Taken[]),
    ...(db.prepare(
      `SELECT 'r' || r.id AS id, r.updated_at AS at, CASE WHEN sp.size IS NOT NULL THEN 'lot' WHEN r.outcome = 'traded' THEN 'trade' ELSE 'hold' END AS via, sv.user_id AS from_id, '' AS booth,
              COALESCE(sp.size, 1) AS people, r.created_at AS since, sc.id AS show_card_id, NULL AS new_card_id, '' AS gave, NULL AS gave_id, ${fields("c")}
       FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
       LEFT JOIN lot_holds lh ON lh.reservation_id = r.id LEFT JOIN lot_splits sp ON sp.id = lh.split_id
       WHERE r.requester_id = ? AND sv.show_id = ? AND r.status = 'completed' AND r.outcome IN ('sold','traded')
         AND NOT EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.reservation_id = r.id AND t.status = 'completed')
         AND NOT EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.reservation_id = r.id AND l.status = 'done')`,
    ).all(userId, show.id) as Taken[]),
  ];
  // What a vendor who has a table at this show took over it is their business, not their day out.
  const handed = db.prepare(
    `SELECT h.id AS hid, h.deal AS deal, h.status AS status, h.sold_at AS sold_at, COALESCE(h.desk_id, h.from_id) AS from_id, h.booth AS booth, h.show_card_id AS show_card_id, h.new_card_id AS new_card_id, c.id AS card_id, ${FIELDS.map((f) => `COALESCE(n.${f}, c.${f}) AS ${f}`).join(", ")}
     FROM handovers h LEFT JOIN cards c ON c.id = h.card_id LEFT JOIN cards n ON n.id = h.new_card_id
     WHERE h.to_id = ? AND h.show_id = ? AND h.status IN ('done','back') AND h.to_name = '' AND h.deal NOT LIKE 'c:%' ORDER BY h.id`,
  ).all(userId, show.id) as (Subject & { hid: number; deal: string; status: string; sold_at: string; from_id: number; booth: string; show_card_id: number | null; new_card_id: number | null })[];
  const keyed = (deal: string) => deal.replace(/^([rtl]):(\d+).*$/, "$1$2");
  for (const h of handed) {
    const same = rows.find((r) => (h.deal ? r.id === keyed(h.deal) : r.show_card_id !== null && r.show_card_id === h.show_card_id));
    if (h.status === "back") { if (same && h.deal) rows.splice(rows.indexOf(same), 1); continue; }
    if (same) { same.new_card_id = h.new_card_id; same.booth ||= h.booth; continue; }
    if (!h.name) continue;
    rows.push({
      ...subject(h), id: `h${h.hid}`, at: h.sold_at, via: ({ r: "hold", t: "trade", l: "trade" } as Record<string, Via>)[h.deal[0]] ?? "table", from_id: h.from_id, booth: h.booth,
      people: 1, gave: "", gave_id: null, since: null, show_card_id: h.show_card_id, new_card_id: h.new_card_id,
    });
  }
  return rows.filter((r) => r.from_id !== userId);
}

function visits(userId: number, show: Show, cards: readonly Taken[]): Visit[] {
  const db = getDb();
  const all = <T>(sql: string) => db.prepare(sql).all(userId, show.id) as T[];
  return [
    ...all<Visit>("SELECT seen_at AS at, vendor_id AS host, 1 AS sure FROM stamps WHERE user_id = ? AND show_id = ? AND vendor_id IS NOT NULL"),
    ...keptHere<Visit>(`SELECT w.done_at AS at, sv.user_id AS host, 1 AS sure FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
                   WHERE w.user_id = ? AND sv.show_id = ? AND w.done_at IS NOT NULL GROUP BY sv.user_id, w.done_at`, userId, show.id),
    ...all<Visit>("SELECT a.created_at AS at, q.vendor_id AS host, 1 AS sure FROM eyes_answers a JOIN eyes_requests q ON q.id = a.request_id WHERE a.by_id = ? AND a.role = 'looker' AND q.show_id = ?"),
    ...all<Visit>(`SELECT p.came_at AS at, sv.user_id AS host, 1 AS sure FROM booth_break_people p JOIN booth_breaks b ON b.id = p.break_id JOIN show_vendors sv ON sv.id = b.show_vendor_id
                   WHERE p.user_id = ? AND sv.show_id = ? AND p.came_at IS NOT NULL`),
    // They came and it was not for them. ('' is a hold the vendor closed without saying what happened.)
    ...all<Visit>(`SELECT r.updated_at AS at, sv.user_id AS host, 0 AS sure FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
                   WHERE r.requester_id = ? AND sv.show_id = ? AND r.status = 'completed' AND r.outcome = 'available'`),
    ...all<Visit>(`SELECT l.updated_at AS at, sv.user_id AS host, 0 AS sure FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN show_vendors sv ON sv.id = l.host_vendor_id
                   WHERE g.receiver_id = ? AND l.show_id = ? AND l.status = 'done'`),
    ...cards.flatMap((c): Visit[] => (c.from_id !== null && c.via !== "loop" ? [{ at: c.at, host: c.from_id, sure: c.via === "table" }] : [])),
  ].filter((v) => v.host !== userId).sort((a, b) => a.at.localeCompare(b.at));
}

/** When they were last at each table, by its vendor, in ms: for ./fresh, and for nobody but themselves. */
export function lastVisits(userId: number, show: Show): Map<number, number> {
  const all = visits(userId, show, taken(userId, show)), sure = new Set(all.filter((v) => v.sure).map((v) => v.host));
  // In order, so the last one stays. A deal is often closed later than it was made: that is no second visit.
  return new Map(all.filter((v) => v.sure || !sure.has(v.host)).map((v) => [v.host, Date.parse(v.at)]));
}

/** Everything one person did at one show, gathered once and then cut into days. */
interface Evidence {
  show: Show; tables: Tables; map: FloorMap | null; cards: (Taken & { day: string })[]; visits: (Visit & { day: string })[];
  stamps: (Subject & { id: number; day: string; seen_at: string; vendor_id: number | null; booth: string; saved_at: string | null })[];
  looks: { id: number; day: string; at: string; name: string; vendor_id: number }[];
  here: { label: string; day: string } | null;
}
const onDay = <T>(show: Show, rows: readonly T[], at: (r: T) => string): (T & { day: string })[] =>
  rows.flatMap((r) => { const day = dayOf(show, at(r)); return day ? [{ ...r, day }] : []; }).sort((a, b) => at(a).localeCompare(at(b)));

function gather(userId: number, show: Show): Evidence {
  const db = getDb();
  const cards = taken(userId, show);
  const here = db.prepare("SELECT here, day FROM walks WHERE user_id = ? AND show_id = ? AND here <> ''").get(userId, show.id) as { here: string; day: string } | undefined;
  return {
    show, tables: publicTables(show.id), map: getShowMap(show.id),
    cards: onDay(show, cards, (c) => c.at), visits: onDay(show, visits(userId, show, cards), (v) => v.at).filter((v) => v.day !== "after"),
    stamps: onDay(show, db.prepare(
      `SELECT t.id AS id, t.seen_at AS seen_at, t.vendor_id AS vendor_id, t.booth AS booth, ${fields("t")},
              (SELECT MIN(w.saved_at) FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
               WHERE w.user_id = t.user_id AND sc.card_id = t.card_id AND sv.show_id = t.show_id) AS saved_at
       FROM stamps t WHERE t.user_id = ? AND t.show_id = ?`,
    ).all(userId, show.id) as (Subject & { id: number; seen_at: string; vendor_id: number | null; booth: string; saved_at: string | null })[], (t) => t.seen_at).filter((t) => t.day !== "after"),
    looks: onDay(show, db.prepare(
      "SELECT a.id AS id, a.created_at AS at, q.name AS name, q.vendor_id AS vendor_id FROM eyes_answers a JOIN eyes_requests q ON q.id = a.request_id WHERE a.by_id = ? AND a.role = 'looker' AND a.hidden_by IS NULL AND q.show_id = ?",
    ).all(userId, show.id) as { id: number; at: string; name: string; vendor_id: number }[], (l) => l.at).filter((l) => l.day !== "after"),
    here: here && here.day >= show.starts_on && here.day <= show.ends_on ? { label: here.here, day: here.day } : null,
  };
}

/** The booths of one day in the order they were at them, and the line that joins them the shortest way through the hall. */
function walkOf(e: Evidence, day: string): DayWalk {
  const mine = e.visits.filter((v) => v.day === day);
  const sure = new Set(mine.filter((v) => v.sure).map((v) => v.host));
  const hosts: number[] = [];
  for (const v of mine) {
    // A deal is often closed later, when the vendor gets to it: that is no second visit.
    if (!v.sure && (sure.has(v.host) || hosts.includes(v.host))) continue;
    if (e.tables.has(v.host) && hosts[hosts.length - 1] !== v.host) hosts.push(v.host);
  }
  const index = e.map && boothIndex(e.map.booths.map((b) => b.label));
  const spots = hosts.slice(0, MAX_STOPS).map((id) => ({ ...e.tables.get(id)!, labels: index ? matchBooths(e.tables.get(id)!.booth, index) : [] }));
  const here = e.here?.day === day ? e.here.label : "";
  if (!spots.length && here && here !== ENTRANCE && e.map?.booths.some((b) => b.label === here)) spots.push({ name: "", booth: here, labels: [here] });
  if (!e.map) return { stops: spots.map(({ name, booth }) => ({ name, booth, at: null })), cells: [] };
  const plan = planRoute({ map: e.map, stops: spots.map((s, id) => ({ id, booths: s.labels })), last: spots.map((_, i) => i) });
  const at = new Map(plan.legs.map((l) => [l.id, e.map!.booths.find((b) => b.label === l.booth)!]));
  return {
    stops: spots.map((s, i) => { const b = at.get(i); return { name: s.name, booth: b?.label ?? s.booth, at: b ? { x: b.x, y: b.y } : null }; }),
    // Through the doors and no further that we know of: the entrance is where the line begins and ends.
    cells: plan.legs.length ? plan.legs.flatMap((l) => l.path) : here === ENTRANCE && plan.start ? [plan.start.at] : [],
  };
}

/** Sets they are building that have more pockets filled by the end of `last` than before `first`, and which cards did it. `all`: everything from this show. */
function setsOf(userId: number, show: Show, first: string, last: string, all: readonly (Taken & { day: string })[]): DaySet[] {
  const db = getDb();
  const filed = new Map(all.flatMap((c) => (c.new_card_id === null ? [] : [[c.new_card_id, c] as const])));
  const during = (c: { day: string }) => (c.day === "after" ? last > show.ends_on : c.day >= first && c.day <= last);
  const got = new Map([...filed].filter(([, c]) => during(c)).map(([id, c]) => [id, c.id]));
  if (!got.size) return [];
  const chases = db.prepare(
    `SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' AND set_key IN (SELECT k.set_key FROM card_slots k WHERE k.set_key <> '' AND k.card_id IN (SELECT value FROM json_each(?))) ORDER BY id`,
  ).all(userId, JSON.stringify([...got.keys()])) as SetChase[];
  if (!chases.length) return [];
  const day = (at: string) => showToday(show.timezone, at);
  // Every card of these sets they have or had, with when it went if it did.
  const cards = db.prepare(
    `SELECT c.*, k.set_key AS set_key, k.slot AS slot, k.total AS total,
            COALESCE((SELECT MIN(h.sold_at) FROM handovers h WHERE h.card_id = c.id AND h.status = 'done' AND h.whole = 1),
                     (SELECT MIN(t.updated_at) FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.card_id = c.id AND t.status = 'completed' AND (tc.side = 'vendor' OR t.says = 'yes') AND c.quantity <= 1),
                     (SELECT MIN(g.updated_at) FROM show_cards g WHERE g.card_id = c.id AND g.status IN ('sold','traded') AND c.quantity <= 1),
                     (SELECT k.at FROM sales_kept k WHERE k.card_id = c.id AND c.quantity <= 1),
                     CASE WHEN c.quantity <= 0 THEN c.updated_at END) AS went_at
     FROM card_slots k JOIN cards c ON c.id = k.card_id WHERE c.owner_id = ? AND k.set_key IN (SELECT value FROM json_each(?)) ORDER BY c.id`,
  ).all(userId, JSON.stringify(chases.map((c) => c.set_key))) as (SlotCard & { went_at: string | null })[];
  /** new: came that day. had: before it. later: after it, or no telling. */
  const when = (c: (typeof cards)[number]): "new" | "had" | "later" => {
    const deal = filed.get(c.id);
    // A copy of one they had already is counted onto it: no pocket was filled by that.
    if (deal && c.created_at >= deal.at) return got.has(c.id) ? "new" : deal.day !== "after" && deal.day < first ? "had" : "later";
    return day(c.created_at) <= last ? "had" : "later";
  };
  const early = cards.filter((c) => when(c) === "had" && !(c.went_at && day(c.went_at) < first));
  // Somebody who entered their collection after the show: how many they had before it, nobody here knows.
  const known = (key: string) => {
    const of = cards.filter((c) => c.set_key === key && !filed.has(c.id));
    return of.filter((c) => when(c) === "had").length * 2 >= of.length;
  };
  const before = builtSetsWith(chases, early);
  const after = builtSetsWith(chases, [...early, ...cards.filter((c) => when(c) === "new")].filter((c) => !(c.went_at && day(c.went_at) <= last)));
  const late = new Set((db.prepare("SELECT chase_id, slot, at FROM set_ticks WHERE chase_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(chases.map((c) => c.id))) as { chase_id: number; slot: string; at: string }[])
    .filter((t) => day(t.at) > last).map((t) => `${t.chase_id}|${t.slot}`));
  return chases.flatMap((chase, i): DaySet[] => {
    const filled = (b: (typeof before)[number]) => [...b.have].filter(([slot, card]) => card || !late.has(`${chase.id}|${slot}`));
    const [was, is] = [filled(before[i]), filled(after[i])];
    const had = new Set(was.map(([slot]) => slot));
    const by = is.flatMap(([slot, card]) => (card && !had.has(slot) && got.has(card.id) ? [got.get(card.id)!] : []));
    // The same count both ways: pockets that a card given away left empty are taken off.
    return is.length > was.length && by.length && known(chase.set_key) ? [{ id: `set${chase.id}`, name: plain(chase.name) || "The set", from: was.length, to: is.length, total: after[i].slots?.length ?? null, cards: by }] : [];
  });
}

/** Shows this person did something at, up to and including this one, as far as is written down here. */
function countShows(userId: number, show: Show, side: DaySide): number {
  const ids = (kinds: string) => (getDb().prepare(`SELECT id FROM shows WHERE starts_on <= ? AND id IN (${kinds})`).all(show.starts_on, userId, userId, userId, userId) as { id: number }[]).map((r) => r.id);
  const been = [
    ...ids(`SELECT show_id FROM stamps WHERE user_id = ?
      UNION SELECT sv.show_id FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE w.user_id = ? AND w.done_at IS NOT NULL
      UNION SELECT show_id FROM walks WHERE user_id = ? AND here <> ''
      UNION SELECT show_id FROM handovers WHERE to_id = ? AND status = 'done'`),
    ...ids(`SELECT sv.show_id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = ? AND r.status = 'completed' AND r.outcome <> ''
      UNION SELECT show_id FROM trades WHERE attendee_id = ? AND status = 'completed'
      UNION SELECT l.show_id FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.receiver_id = ? AND l.status = 'done'
      UNION SELECT q.show_id FROM eyes_answers a JOIN eyes_requests q ON q.id = a.request_id WHERE a.by_id = ? AND a.role = 'looker'`),
  ];
  const tables = side === "table" ? (getDb().prepare("SELECT s.id AS id FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.starts_on <= ?").all(userId, show.starts_on) as { id: number }[]) : [];
  // A stamp of a show that has been taken off the site still says which one it was.
  const lost = getDb().prepare("SELECT COUNT(DISTINCT show_name || substr(seen_at, 1, 7)) AS n FROM stamps WHERE user_id = ? AND show_id IS NULL AND seen_at < ?").get(userId, show.starts_on) as { n: number };
  return new Set([show.id, ...been, ...tables.map((r) => r.id)]).size + lost.n;
}

const long = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** `day` "" is the whole show. */
const headed = (show: Show, day: string) => ({ name: plain(show.name) || "The show", when: day || show.starts_on === show.ends_on ? long(day || show.starts_on) : formatDateRange(show.starts_on, show.ends_on) });
const hallOf = (map: FloorMap | null) => map && { cols: map.cols, rows: map.rows, booths: map.booths.map(({ label, x, y }) => ({ label, x, y })), landmarks: [] };

function walkFacts(userId: number, e: Evidence, day: string): WalkFacts {
  const { show } = e;
  const on = (r: { day: string }) => !day || r.day === day;
  const seller = (id: number | null, booth: string) => { const t = id === null ? undefined : e.tables.get(id); return t ? { from: t.name, booth: plain(booth) || t.booth } : { from: "", booth: "" }; };
  /** Before the doors opened on the day it is about. */
  const before = (at: string | null, d: string): boolean => {
    if (!at || d === "after") return false;
    const said = showToday(show.timezone, at), opens = opensOn(show, d);
    return said < d || (said === d && opens !== null && minuteAt(show, at) < opens);
  };
  const mine = e.cards.filter(on);
  const db = getDb();
  const saved = new Map((db.prepare("SELECT show_card_id AS id, saved_at FROM walk_cards WHERE user_id = ? AND saved_at IS NOT NULL AND show_card_id IN (SELECT value FROM json_each(?))")
    .all(userId, JSON.stringify(mine.flatMap((c) => c.show_card_id ?? []))) as { id: number; saved_at: string }[]).map((r) => [r.id, r.saved_at]));
  /** Theirs before that day: not something they had only just got there. */
  const brought = (id: number | null, d: string) => {
    const c = id === null ? undefined : (db.prepare("SELECT created_at FROM cards WHERE id = ? AND owner_id = ?").get(id, userId) as { created_at: string } | undefined);
    return !!c && showToday(show.timezone, c.created_at) < (d === "after" ? show.starts_on : d);
  };
  const cards = mine.map((c): DayCard => ({
    ...subject(c), id: c.id, via: c.via, ...seller(c.from_id, c.booth), people: c.people, gave: brought(c.gave_id, c.day) ? plain(c.gave) : "",
    came_for: before(c.since, c.day) || before(saved.get(c.show_card_id ?? 0) ?? null, c.day),
  }));
  const story = (c: DayCard) => (c.via === "loop" ? 0 : c.via === "lot" ? 1 : c.gave ? 2 : c.came_for ? 3 : 4);
  const stamps = e.stamps.filter(on).map((t): DayStamp => ({
    ...subject(t), id: `s${t.id}`, ...seller(t.vendor_id, t.booth), came_for: before(t.saved_at, t.day),
    day: new Date(`${t.day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }), seen_year: t.day.slice(0, 4),
  }));
  const days = day ? [day] : Array.from({ length: showLength(show) }, (_, i) => plusDays(show.starts_on, i));
  return {
    side: "walk", show: headed(show, day), hall: hallOf(e.map), nth: countShows(userId, show, "walk"), person: "",
    cards: cards.sort((a, b) => story(a) - story(b)), stamps: stamps.sort((a, b) => Number(b.came_for) - Number(a.came_for)),
    walks: days.map((d) => walkOf(e, d)).filter((w) => w.stops.length || w.cells.length),
    sets: setsOf(userId, show, day || show.starts_on, day || plusDays(show.ends_on, GRACE_DAYS), e.cards),
    looks: e.looks.filter(on).map((l): DayLook => ({ id: `e${l.id}`, name: plain(l.name) || "card", booth: seller(l.vendor_id, "").booth })),
  };
}

function tableFacts(userId: number, show: Show, day: string): TableFacts | null {
  const reg = getRegistration(userId, show.id);
  if (!reg || reg.removed_at) return null;
  const db = getDb();
  const last = day || show.ends_on;
  const rows = new Map((db.prepare(
    `SELECT sc.id AS id, sc.location AS location, sc.updated_at AS updated_at, sc.added_at AS added_at, COALESCE(m.back_day, '') AS back_day, COALESCE(m.prev_location, '') AS prev_location
     FROM show_cards sc LEFT JOIN pack_marks m ON m.show_card_id = sc.id WHERE sc.show_vendor_id = ?`,
  ).all(reg.id) as { id: number; location: string; updated_at: string; added_at: string; back_day: string; prev_location: string }[]).map((r) => [r.id, r]));
  const entries = getCase(reg.id).filter((c) => rows.has(c.show_card_id));
  const gone = goneHere(show, entries, new Map([...rows].map(([id, r]) => [id, r.updated_at])), userId);
  const wentOn = new Map(gone.map((c) => [c.show_card_id, dayOf(show, rows.get(c.show_card_id)!.updated_at)]));
  const went = gone.filter((c) => !day || wentOn.get(c.show_card_id) === day);
  const there = entries.filter((c) => {
    if (isSoldCopy(c)) return false;
    const r = rows.get(c.show_card_id)!;
    // Back in its box since, or in the box all along?
    const out = r.location !== "off_site" || (r.back_day >= (day || show.starts_on) && !["", "off_site"].includes(r.prev_location));
    if (!out || (r.added_at && showToday(show.timezone, r.added_at) > last)) return false;
    if (c.status !== "sold" && c.status !== "traded") return true;
    const on = wentOn.get(c.show_card_id);
    return !!on && (on === "after" || on >= (day || show.starts_on));
  });
  // Who is known to have been at the table, and for which card: a stamp, a stop on their walk, a hold they came for.
  const seen = (db.prepare(
    `SELECT card_id, user_id, seen_at AS at FROM stamps WHERE vendor_id = ? AND show_id = ? AND user_id <> ? AND card_id IS NOT NULL
     UNION ALL SELECT sc.card_id, w.user_id, w.done_at FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id WHERE sc.show_vendor_id = ? AND w.done_at IS NOT NULL AND w.user_id <> ?
     UNION ALL SELECT sc.card_id, r.requester_id, r.updated_at FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE sc.show_vendor_id = ? AND r.status = 'completed' AND r.outcome <> ''`,
  ).all(userId, show.id, userId, reg.id, userId, reg.id) as { card_id: number; user_id: number; at: string }[]).filter((s) => { const d = dayOf(show, s.at); return d && (!day || d === day); });
  const by = new Map<number, Set<number>>();
  for (const s of seen) by.set(s.card_id, (by.get(s.card_id) ?? new Set()).add(s.user_id));
  const people = new Set(seen.map((s) => s.user_id)).size;
  const [top] = entries.map((c) => ({ c, n: by.get(c.id)?.size ?? 0 })).filter((x) => x.n >= MIN_PEOPLE).sort((a, b) => b.n - a.n || a.c.show_card_id - b.c.show_card_id);
  // Searches are kept for the show, not by the day.
  const asked = !day || show.starts_on === show.ends_on ? (() => {
    const recap = showRecap(userId, show.id, show.ends_on);
    return [...recap.drew, ...recap.gone].filter((l) => l.searches >= MIN_PEOPLE && l.card.id !== top?.c.id).sort((a, b) => b.searches - a.searches)[0];
  })() : undefined;
  const map = getShowMap(show.id);
  const booth = plain(reg.booth);
  const [label] = map ? matchBooths(booth, boothIndex(map.booths.map((b) => b.label))) : [];
  const spot = map?.booths.find((b) => b.label === label);
  return {
    side: "table", show: headed(show, day), hall: hallOf(map), nth: countShows(userId, show, "table"), person: "",
    booth, at: spot ? { x: spot.x, y: spot.y } : null, cards: there.length, people: people >= MIN_PEOPLE ? people : 0,
    top: top ? { ...subject(top.c), people: top.n } : null, searched: asked ? { ...subject(asked.card), people: asked.searches } : null,
    went: went.slice(0, 4).map(subject), went_count: went.length,
  };
}

export interface DayChoice { /** "" is the whole show. */ day: string; label: string }
export interface DayPage {
  show: Show; side: DaySide; day: string; facts: DayFacts;
  /** One per day with something in it, and the whole show when that is more than one day. */
  days: DayChoice[];
  /** The doors of that day are still open, so there may be more to come. */
  open: boolean;
  /** They had a table here, so there are two sides to it. */
  sides: DaySide[];
}
/** Is this day of the show over? Null: it has not begun. */
function overBy(show: Show, day: string, at: Clock): boolean | null {
  const today = showToday(show.timezone, at);
  if (today !== day) return today > day ? true : null;
  const doors = doorsNow(show, at);
  if (!doors || doors.closes === null) return minuteAt(show, at) >= EVENING;
  return doors.state === "before" ? null : doors.state === "closed";
}

/** One person's own day. Null: nothing is known that a picture could be made of. Throws when there is no such show. */
export function getDay(userId: number, showId: number, want: { side?: DaySide; day?: string } = {}, at: Clock = new Date()): DayPage | null {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "upcoming") return null;
  const sides: DaySide[] = [];
  const e = gather(userId, show);
  const begun = Array.from({ length: Math.min(showLength(show), 31) }, (_, i) => plusDays(show.starts_on, i)).filter((d) => overBy(show, d, at) !== null);
  const did = begun.filter((d) => [...e.cards, ...e.visits, ...e.stamps, ...e.looks].some((x) => x.day === d) || e.here?.day === d);
  const later = e.cards.some((c) => c.day === "after");
  if (did.length || later) sides.push("walk");
  const reg = getRegistration(userId, showId);
  if (reg && !reg.removed_at && begun.length) sides.push("table");
  const side = want.side && sides.includes(want.side) ? want.side : sides[0];
  if (!side) return null;

  const withFacts = side === "walk" ? did : begun.filter((d) => { const f = tableFacts(userId, show, d); return f && !isEmpty(f); });
  const whole = show.starts_on !== show.ends_on && (withFacts.length > 1 || (side === "walk" && later));
  const days: DayChoice[] = [
    ...withFacts.map((day) => ({ day, label: new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) })),
    ...(whole ? [{ day: "", label: "The whole show" }] : []),
  ];
  // While it is on, the last day that has something. Afterwards all of it.
  const latest = showPhase(show, at) === "past" && whole ? "" : withFacts[withFacts.length - 1] ?? "";
  const day = days.some((d) => d.day === want.day) ? want.day! : latest;
  const facts = side === "walk" ? walkFacts(userId, e, day) : tableFacts(userId, show, day);
  if (!facts || isEmpty(facts)) return null;
  return { show, side, day, facts, days, sides, open: overBy(show, day || show.ends_on, at) !== true };
}

/** For a line somewhere that leads to it: is there a day to look back on whose doors have closed? The latest such day, or null. */
export function dayToShow(userId: number, showId: number, at: Clock = new Date()): { side: DaySide; day: string } | null {
  const show = getShow(showId);
  // Most of the time there is nothing to look up: the doors of the first day have not closed yet.
  if (!show || overBy(show, show.starts_on, at) !== true) return null;
  const reg = getRegistration(userId, showId);
  const page = getDay(userId, showId, { side: reg && !reg.removed_at ? "table" : "walk" }, at);
  if (!page) return null;
  if (!page.open) return { side: page.side, day: page.day };
  const before = page.days.filter((d) => d.day && overBy(show, d.day, at) === true).pop();
  return before ? { side: page.side, day: before.day } : null;
}

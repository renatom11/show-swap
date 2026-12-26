// The server side of the copy of a show that a phone keeps (format and reasons in src/lib/pocket/format.ts).
//
// Every phone in the hall asks for this every few minutes and one thread answers them all, so the finished parts stay in memory:
// for FRESH_MS nothing is read at all, after that only the cases that changed are (src/lib/db/kept.ts), and only what is made from
// those is built again.
import { createHash } from "node:crypto";
import { tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { CARD_PARTS, MINE_VERSION, VALUE_PARTS, bucketOf, joinUpdate, makeToken, packCards, packHall, packLive, packValues, partsToSend, type PocketMine, type PocketRow, type PocketValue, type WalkCopy } from "@/lib/pocket/format";
import { kidsLine } from "@/lib/kids/types";
import type { Show, Want } from "@/lib/types";
import { breaksAt } from "./away";
import { digBoxesAt, digTables } from "./dig";
import { showLots } from "./lots";
import { getShowMap } from "./maps";
import { caseValuesAndDays } from "./market";
import { openCases, rowsOfCase, type OpenCase } from "./sheets";
import { VIEW_ORDER } from "./reservations";
import { getShowBySlug, listShows } from "./shows";
import { behindTables } from "./helping";
import { huntOnWalk } from "./hunt";
import { whyBack } from "@/lib/fresh/words";
import { forThem, getWalk, type Walk } from "./walk";
import { wordAt } from "./word";

/** A show is worth keeping from this many days before it opens: people look at home, on Wi-Fi. */
export const POCKET_DAYS_AHEAD = 7;
/** How long an answer is given again without looking at the database. */
export const POCKET_FRESH_MS = 60_000;
const HOUR_MS = 3600_000;
/** Shows kept in memory at once. */
const MAX_BUILT = 6;

/** Live, or starting within a week. */
export function isPocketable(show: Pick<Show, "starts_on" | "ends_on" | "timezone">, at: Clock = new Date()): boolean {
  const phase = showPhase(show, at);
  if (phase !== "upcoming") return phase === "live";
  return (Date.parse(show.starts_on) - Date.parse(showToday(show.timezone, at))) / (24 * HOUR_MS) <= POCKET_DAYS_AHEAD;
}

interface Built {
  show: Show;
  checkedAt: number;
  /** What each of the parts was built from: the answers that were in force. */
  from: Map<string, readonly unknown[]>;
  json: Record<string, string>;
  hashes: Record<string, string>;
  token: string;
}
const built = new Map<string, Built>();
/** For tests, which change the database under it. */
export function forgetPocket(): void {
  built.clear();
}

function put(b: Pick<Built, "json" | "hashes">, name: string, value: unknown): void {
  const json = JSON.stringify(value);
  if (b.json[name] === json) return;
  b.json[name] = json;
  b.hashes[name] = createHash("sha1").update(json).digest("base64url");
}

export type Printed = Omit<PocketRow, "show_vendor_id" | "location" | "status" | "intent"> & { card_id: number };
/** What is printed on the cards of one case, in the order they were put in. */
export const printedIn = (showVendorId: number) => rowsOfCase<Printed>("pocket", showVendorId,
  `SELECT sc.id AS show_card_id, c.id AS card_id, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, CASE WHEN sc.lent > 0 THEN '' ELSE c.cert_number END AS cert_number
   FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND c.gone_qty = 0 AND (c.copy_of IS NULL OR c.quantity > 0)`, (c) => c.card_id, (a, b) => a.show_card_id - b.show_card_id);

/** For vendors with several tables: the cards on each. */
function onTables(cases: readonly OpenCase[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const c of cases) if (tablesOf(c.booth).length) for (const l of c.cards) if (l.table) (out[l.table] ??= []).push(l.id);
  return out;
}
function build(show: Show, old: Built | undefined, now: number): Built {
  const b: Built = { show, checkedAt: now, from: new Map(), json: { ...old?.json }, hashes: { ...old?.hashes }, token: "" };
  const cases = openCases(show.id);
  const away = breaksAt(show, new Date(now)), boxes = new Map(digBoxesAt(show.id).map((t) => [t.show_vendor_id, t.boxes.map(({ kind, says }) => ({ kind, says }))]));
  put(b, "hall", packHall(show, cases.filter((c) => !c.unlisted).map((c) => ({ id: c.id, name: c.name, booth: c.booth, partial: c.partial, blurb: c.blurb, away: away.get(c.id), kids: kidsLine(c.kids), boxes: boxes.get(c.id) })), getShowMap(show.id), showLots(show.id).map((l) => l.cards.flatMap((c) => c.show_card_id ?? [])), show.table_count, onTables(cases), wordAt(show.slug, new Date(now))));

  /** Makes a part when something it is made from is not what it was. */
  const part = (name: string, from: readonly unknown[], make: () => unknown) => {
    const had = old?.from.get(name);
    b.from.set(name, from);
    if (!had || had.length !== from.length || from.some((x, i) => x !== had[i])) put(b, name, make());
  };
  const buckets = CARD_PARTS.map((): typeof cases => []);
  for (const c of cases) buckets[bucketOf(c.id)].push(c);
  part("live", cases.flatMap((c) => [c.id, c.cards]), () => buckets.map((cs) => packLive(cs.flatMap((c) => c.cards))));
  buckets.forEach((cs, i) => {
    const printed = cs.map((c) => printedIn(c.id)), values = cs.map((c) => caseValuesAndDays(c.id, c.cards));
    part(CARD_PARTS[i], cs.flatMap((c, k) => [c.id, printed[k]]), () => packCards(printed.flatMap((rows, k) => rows.map((r) => ({ ...r, show_vendor_id: cs[k].id })))));
    // In the order of the cards, so these have to be made again with them.
    part(VALUE_PARTS[i], cs.flatMap((c, k) => [printed[k], c.cards, values[k]]), () => packValues(cs.flatMap((c, k) => c.cards.map((l): PocketValue | null => {
      const v = values[k].values[l.card_id];
      return v && { cents: v.cents, source: v.source, day: values[k].days[l.card_id], ...(v.from && { from: v.from }), ...(v.apart && { apart: v.apart }) };
    }))));
  });
  b.token = makeToken(b.hashes);
  return b;
}

export interface PocketAnswer {
  /** JSON text of a PocketUpdate, or null when the phone already has everything. */
  body: string | null;
  token: string;
  /** Seconds since the database was last looked at. */
  age: number;
}
/**
 * What a phone that has `have` (a token, or nothing) needs to have this show. Public: it holds only what the show's own pages show
 * to anybody. Null when there is no such show, or it is over or too far off to be kept.
 */
export function pocketUpdate(slug: string, have?: string | null, at: number = Date.now()): PocketAnswer | null {
  let b = built.get(slug);
  if (!b || at - b.checkedAt >= POCKET_FRESH_MS || at < b.checkedAt) {
    const show = getShowBySlug(slug);
    if (!show || !isPocketable(show, new Date(at))) {
      built.delete(slug);
      return null;
    }
    b = build(show, b?.show.id === show.id ? b : undefined, at);
    built.delete(slug);
    built.set(slug, b);
    if (built.size > MAX_BUILT) built.delete(built.keys().next().value!);
  }
  const send = partsToSend(b.token, have);
  return { body: send.length ? joinUpdate(b.token, send, b.json) : null, token: b.token, age: Math.round((at - b.checkedAt) / 1000) };
}

const wantDetail = (w: Pick<Want, "form" | "min_grade" | "paused" | "note">) => [
  w.min_grade ? `Graded ${w.min_grade}${w.min_grade < 10 ? " or better" : ""}` : { any: "", graded: "Graded only", raw: "Raw only" }[w.form], w.paused ? "Paused" : "", w.note,
].filter(Boolean).join(" · ");
/** Tables with a box for this person, on their phone. */
const MAX_DIG_TABLES = 8;
/** The walk as a phone keeps it: in its whole copy, and on the live page, so that what was last seen there is what the copy says. */
export function walkCopy(walk: Walk): WalkCopy {
  return {
    start: walk.start, more: walk.more,
    stops: walk.stops.map((s) => ({
      number: s.number, show_vendor_id: s.show_vendor_id, ...(s.id !== s.show_vendor_id && { stop: s.id }), vendor_name: s.vendor_name, booth: s.booth, ...(s.was && { was: s.was }), directions: s.directions,
      path: s.path.map((c): [number, number] => [c.x, c.y]),
      items: s.items.map((i) => ({ show_card_id: i.cards[0]?.show_card_id ?? null, title: i.title, ask: i.ask, eta: i.eta, ...(i.carried && { for: i.carried }), ...(i.wants && { wants: i.wants.map((w) => w.id), ...(i.reason === "want" && { just: true as const }) }) })),
      ...(s.digs.length && { digs: s.digs }),
      ...(s.since && { back: whyBack(s.since, forThem(s, s.since).map((c) => c.name)) }),
    })),
    done: walk.done.map(({ id, show_vendor_id, vendor_name, booth, number }) => ({ show_vendor_id, ...(id !== show_vendor_id && { id }), vendor_name, booth, number })),
    bring: walk.bring.map(({ name, vendor_name, booth }) => ({ name, vendor_name, booth })),
  };
}
/** One person's own walk and holds, to be kept on their phone. Only ever for the acting user. */
export function pocketMine(userId: number, slug: string, at: Clock = new Date()): PocketMine | null {
  const show = getShowBySlug(slug);
  if (!show || !isPocketable(show, at)) return null;
  const walk = getWalk(userId, show.id, at);
  const holds = getDb()
    .prepare(
      `SELECT r.show_card_id, r.status = 'confirmed' AS confirmed, r.eta, r.asked_with, r.asks, r.copies FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       WHERE r.requester_id = ? AND sv.show_id = ? AND sv.removed_at = '' AND r.status IN ('pending','confirmed') ${VIEW_ORDER}`,
    )
    .all(userId, show.id) as { show_card_id: number; confirmed: number; eta: string; asked_with: number; asks: number; copies: number }[];
  const wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND paused < 2 ORDER BY id DESC LIMIT 150").all(userId) as Want[];
  const hunt = huntOnWalk(userId, show.id, at), said = hunt?.answers.filter((x) => !x.endsWith("no answer yet")) ?? [], digs = digTables(userId, show, at).slice(0, MAX_DIG_TABLES), behind = behindTables(userId, show, at);
  return {
    ...(digs.length && { digs }),
    ...(behind.length && { behind }),
    ...(hunt?.others.length && { hunt: { others: hunt.others, meeting: hunt.meeting, ...(said.length && { answers: said }) } }),
    v: MINE_VERSION, owner: userId, ...walkCopy(walk),
    wants: wants.map((w) => ({ query: w.query, detail: wantDetail(w), id: w.id, copies: w.copies, note: w.note, ...(!w.paused && (w.show_id === null || w.show_id === show.id) && { on: true as const }) })),
    holds: holds.map(({ asked_with, asks, copies, ...h }) => ({ ...h, ...(asks > 1 && { asks, copies }), confirmed: Boolean(h.confirmed), ...(asked_with && { with: asked_with }) })),
  };
}

/** Where the installed app opens: the show that is on, when it is clear which one, otherwise the list of shows. */
export function todayPath(userId: number | null, at: Clock = new Date()): string {
  const live = listShows({ upcoming: true, today: at }).filter((s) => showPhase(s, at) === "live");
  if (live.length > 1 && userId !== null) {
    const mine = getDb().prepare(
      `SELECT 1 FROM show_vendors sv WHERE sv.show_id = ? AND (sv.user_id = ?
         OR EXISTS (SELECT 1 FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.show_vendor_id = sv.id AND r.requester_id = ? AND r.status IN ('pending','confirmed'))
         OR EXISTS (SELECT 1 FROM show_cards sc JOIN walk_cards w ON w.show_card_id = sc.id WHERE sc.show_vendor_id = sv.id AND w.user_id = ?)) LIMIT 1`,
    );
    const theirs = live.filter((s) => mine.get(s.id, userId, userId, userId));
    if (theirs.length === 1) return `/shows/${theirs[0].slug}`;
  }
  return live.length === 1 ? `/shows/${live[0].slug}` : "/shows";
}

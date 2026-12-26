// "Not me, but B07 does." A vendor who has not got what somebody asks for says who has, and shows them the way.
//
// - The person in front of the table is never asked for anything and nothing about them is kept: not who, not what they looked like, not
//   even that a phone read the code on the screen. What is kept is that one vendor sent somebody to another one's table for a card.
// - "Sent" is a tap of the vendor after the phone was turned round. "Came" is only ever said by the vendor they were sent to.
// - The question itself goes into the ask log (recordTableAsk).
// - No totals are shown to anybody else: each vendor sees who sent people to them and what became of the ones they sent.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { boothsWith, inTurn, lineOf, type HomeCard, type RoomAnswer, type RoomCard, type RoomFacts } from "@/lib/not-me";
import { EITHER } from "@/lib/search/match";
import { askedOf, bothOf, isTwo } from "@/lib/search/either";
import { askedFor, kindAsked } from "@/lib/search/spoken";
import { isOnly, surnameIn } from "@/lib/search/surname";
import type { Card, Show, ShowVendor } from "@/lib/types";
import { sightingText } from "@/lib/worth/words";
import { recordTableAsk } from "./asks";
import { breaksAt } from "./away";
import { cardsBySurname, onlyCalled } from "./cards";
import { getCaseEntries, getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { HANDED, MARKED_GONE } from "./handed";
import { tableVersion, type TableView } from "./handshake";
import { lotTags } from "./lot-guard";
import { getShowMap } from "./maps";
import { meantAmongMine, meantAtShow, nearAmongMine, nearAtShow } from "./meant";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { cardsByNote } from "./file-notes";
import { asksPlace, cardsByPlace, shopMarksOf } from "./shop-marks";
import { sightingsOf } from "./sightings";
import { assertActive, assertReach, closedTo } from "./standing";
import { tokenClauses, tx } from "./util";
import { getRegistration } from "./vendors";
import { compareNocase, isThere, listedAt, listedIn, type Listed } from "./sheets";
import { shownWith } from "./shown";

/** People one vendor can send to one other in a day. After that the screen still works, and nobody hears of it. */
export const MAX_SENT_TO = 12;
export const MAX_SENT = 150;
/** The same card for the same table again so soon is the same tap. */
const SAME_MS = 60_000;
/** A tap that took longer than this to arrive says nothing about today any more. */
const MAX_LATE_MS = 12 * 3600_000;
/** How long somebody who was sent stands among what needs a vendor now. */
const EXPECTED_MS = 30 * 60_000;
const MOST_CARDS = 300;
const MOST_HOME = 5, MOST_THERE = 300;

/** Rows of the demo are always from today: `sent_at` is how many minutes ago, and a thank-you a visitor tries out lasts an hour. */
const DEMO = "demo";
const today = (r: { day: string; at: string; came_at: string }, now: Clock) =>
  r.day === DEMO
    ? { at: new Date(ms(now) - Number(r.at) * 60_000).toISOString(), came: r.came_at === DEMO || ms(now) - Date.parse(r.came_at || "0") < 3600_000 }
    : { at: r.at, came: r.came_at !== "" };

const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));

function here(userId: number, showId: number): { show: Show; reg: ShowVendor } {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  return { show, reg };
}
/** The same for what others hear of. */
function open(userId: number, showId: number): ReturnType<typeof here> {
  const at = here(userId, showId);
  if (at.reg.removed_at) throw new NotAllowedError("Your case at this show was taken down");
  return at;
}

// ---------------------------------------------------------------- who has it

/** The vendor's own cards for this question that are not in the case at this show, those that only a note of theirs names at the end. */
function atHome(userId: number, showVendorId: number, q: string, there: number[]): Pick<RoomAnswer, "homeAll"> & { home: HomeCard[] } {
  const from = (sql: string) => `FROM cards c WHERE c.owner_id = ? AND ${sql} AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.card_id = c.id AND sc.show_vendor_id = ?)
         AND NOT (c.quantity <= 1 AND ${MARKED_GONE("c")}) AND NOT ${HANDED("c")}`;
  const read = (sql: string, params: string[], most: number) => getDb()
    .prepare(
      `SELECT c.*, COALESCE((SELECT l.name FROM list_cards lc JOIN lists l ON l.id = lc.list_id WHERE lc.card_id = c.id ORDER BY l.id DESC LIMIT 1), '') AS list ${from(sql)}
       ORDER BY c.name COLLATE NOCASE, c.id LIMIT ?`,
    )
    .all(userId, ...params, showVendorId, most) as (Card & { list: string })[];
  const these = (ids: number[], most: number) => (ids.length ? read("c.id IN (SELECT value FROM json_each(?))", [JSON.stringify(ids)], most) : []), t = tokenClauses(q, "c");
  const whole = there.length ? [] : read(t.sql.join(" AND "), t.params, MOST_HOME), name = there.length || whole.length >= MOST_HOME ? null : surnameIn(q, whole, true);
  const called = name ? onlyCalled(name, (sql, params) => read(sql, params, MOST_THERE)) : [], alone = called.slice(0, MOST_HOME - whole.length);
  const byNote = there.length ? [] : cardsByNote(userId, q), noted = these(byNote, MOST_HOME), rows = there.length ? these(there, MOST_THERE) : [...whole, ...alone, ...noted.filter((c) => !alone.some((a) => a.id === c.id))];
  const marks = shopMarksOf(userId, rows.map((c) => c.id));
  // Only the first few are named, and it is the whole number that a customer is told.
  const count = (sql: string, params: string[]) => (getDb().prepare(`SELECT COUNT(*) AS n ${from(sql)}`).get(userId, ...params, showVendorId) as { n: number }).n;
  const listed = JSON.stringify([...there, ...byNote, ...called.map((c) => c.id)]), all = rows.length < MOST_HOME ? rows.length
    : there.length ? count("c.id IN (SELECT value FROM json_each(?))", [listed]) : count(`((${t.sql.join(" AND ")}) OR c.id IN (SELECT value FROM json_each(?)))`, [...t.params, listed]);
  const home = rows.map((c) => ({ card_id: c.id, keep: c.intent === "pc", name: c.name, line: lineOf(c), list: c.list, ...(marks.get(c.id)?.place && { place: marks.get(c.id)!.place }), ...(noted.includes(c) && { noted: true as const }) }));
  return { home, ...(all > home.length && { homeAll: all }) };
}

/** Whose turn it is, for ./not-me: today's sends by this vendor, and by how many others; and who sent this vendor somebody who came. */
function turns(reg: ShowVendor, show: Show, day: string): Pick<RoomFacts, "mine" | "others" | "thanked"> {
  const db = getDb();
  const rows = db.prepare("SELECT to_vendor AS booth, from_vendor AS who, COUNT(*) AS n FROM sent_over WHERE show_id = ? AND day IN (?, ?) GROUP BY to_vendor, from_vendor").all(show.id, day, DEMO) as { booth: number; who: number; n: number }[];
  const mine = new Map<number, number>(), others = new Map<number, number>();
  for (const r of rows) if (r.who === reg.id) mine.set(r.booth, r.n); else others.set(r.booth, (others.get(r.booth) ?? 0) + 1);
  const came = db.prepare("SELECT DISTINCT from_vendor AS id FROM sent_over WHERE to_vendor = ? AND came_at <> ''").all(reg.id) as { id: number }[];
  return { mine, others, thanked: new Set(came.map((r) => r.id)) };
}

/**
 * What a vendor can say to somebody who asks for `text`: whether they own one that is not in this case, who in the room has one and how
 * to walk there, and when nobody has, where one was seen. Vendors at the show only. People who do not deal with each other are left out
 * without a word. What is in the vendor's own case is on their screen already.
 */
export function whoHasIt(userId: number, showId: number, text: string, at: Clock = new Date()): RoomAnswer {
  const said = askedOf(text), typed = askedFor(said);
  const answer = answerFor(userId, showId, typed, at), inCase = Boolean(typed) && ownInCase(userId, showId, typed);
  if (!typed) return answer;
  if (answer.own || answer.home?.length || answer.booths.length || answer.apart.length || answer.gone || inCase) {
    // It is here as it was said. Beside it a name that is spelled a little differently: "Isiah Thomas".
    const yours = answer.own ? "" : nearAmongMine(userId, typed), near = answer.own ? "" : yours || nearAtShow(showId, typed);
    // What lies at home under that name is theirs to sell all the same.
    const home = yours && !answer.home?.length ? { ...atHome(userId, here(userId, showId).reg.id, yours, []), homeOf: yours } : {};
    return { ...answer, ...home, q: said, ...(near && { near }) };
  }
  // Nothing at all: two things in one, or a slip of the thumb, perhaps. Whoever is asked is told what was looked up instead.
  const scopes = [(q: string) => meantAtShow(showId, q), (q: string) => meantAmongMine(userId, q)], meantHere = (q: string) => scopes[0](q) ?? scopes[1](q);
  const any = bothOf(said, { finds: (q) => shownHere(showId, q) || countOwn(userId, q) > 0, meant: meantHere });
  const meant = any ? { q: any, found: true } : meantHere(typed);
  if (!meant?.found) return { ...answer, q: said };
  const other = answerFor(userId, showId, meant.q, at);
  return other.home?.length || other.booths.length || other.apart.length || other.gone ? { ...other, q: said, meant: meant.q } : { ...answer, q: said };
}
const countOwn = (userId: number, q: string): number => {
  const t = tokenClauses(q, "c");
  return t.params.length ? (getDb().prepare(`SELECT COUNT(*) AS n FROM cards c WHERE c.owner_id = ? AND ${t.sql.join(" AND ")} AND NOT ${HANDED("c")}`).get(userId, ...t.params) as { n: number }).n : 0;
};
const shownHere = (showId: number, q: string): boolean => { const ids = new Set(shownWith([q])); return ids.size > 0 && listedAt(showId).some((l) => ids.has(l.card_id)); };
function ownInCase(userId: number, showId: number, q: string): boolean {
  const reg = getRegistration(userId, showId), ids = new Set([...shownWith([q]), ...cardsByNote(userId, q)]);
  if (!reg) return false;
  const mine = listedIn(reg.id, userId), name = surnameIn(q, [], true), named = new Set(name ? shownWith([name.rest]) : []);
  return mine.some((l) => ids.has(l.card_id) || (named.has(l.card_id) && isOnly(l, name!.surname)));
}
function answerFor(userId: number, showId: number, q: string, at: Clock): RoomAnswer {
  const { show, reg } = here(userId, showId);
  const none: RoomAnswer = { q, home: [], booths: [], apart: [], gone: false, sighting: "" };
  const t = tokenClauses(q, "c");
  if (!t.params.length) return none;
  // "bin 12" asks about their own bins, and nobody else in the hall.
  const there = cardsByPlace(userId, q), home = atHome(userId, reg.id, q, there);
  if (there.length) return { ...none, ...home, own: true };
  if (showPhase(show, at) !== "live") return { ...none, ...home, ...(asksPlace(userId, q) && { own: true }) };

  const closed = closedTo(userId);
  const ids = new Set(shownWith([q])), last = (l: Listed) => 2 * Number(!isThere(l)) + Number(l.location === "off_site");
  const all = listedAt(showId).filter((l) => ids.has(l.card_id)), whole = all.filter((l) => l.owner_id !== userId);
  // Nobody else has one with the whole name: those that say only the surname, as on the visitors' page.
  const name = whole.some((l) => isThere(l) && !closed.has(l.owner_id)) ? null : surnameIn(q, all, true), named = new Set(name ? shownWith([name.rest]) : []);
  const only = name ? listedAt(showId).filter((l) => l.owner_id !== userId && !closed.has(l.owner_id) && named.has(l.card_id) && isThere(l) && isOnly(l, name.surname)) : [];
  const hits = (only.length ? only : whole).sort((a, b) => last(a) - last(b) || compareNocase(a.name, b.name) || a.id - b.id);
  const found = getCaseEntries(hits.slice(0, MOST_CARDS).map((l) => l.id)).filter((e) => !closed.has(e.vendor_id));
  const lots = lotTags(found.map((e) => e.show_card_id));
  const cards = found.map((e): RoomCard => ({ ...e, lot: lots.get(e.show_card_id)?.size ?? 0 }));
  const open = cards.filter((c) => c.status === "available" || c.status === "reserved");
  const facts: RoomFacts = { away: breaksAt(show, at), ...turns(reg, show, showToday(show.timezone, at)) };
  const booths = boothsWith(open.filter((c) => c.location !== "off_site"), getShowMap(showId), reg.booth, facts);
  const apart = inTurn(boothsWith(open.filter((c) => c.location === "off_site" && c.intent !== "pc"), null, reg.booth));
  // "pikachu bin 12" with no Pikachu in that bin: nobody else is asked for one.
  if (!cards.length && asksPlace(userId, q)) return { ...none, ...home, own: true };
  const want = { user_id: userId, query: q, form: "any" as const, min_grade: null };
  const seen = booths.length || q.includes(EITHER) ? undefined : sightingsOf(userId, [want], at).get(want);
  return { q, ...home, booths, apart, gone: cards.length > open.length, sighting: seen ? sightingText(seen, at) : "" };
}

/** Counts it as asked, unless the vendor may have been looking for a card of their own: then only what they say themselves counts. */
export function askedAtTable(userId: number, showId: number, text: string, at: Clock = new Date()): boolean {
  assertActive(userId);
  open(userId, showId);
  // Two names at once are no one thing that is missing.
  if (isTwo(askedOf(text))) return false;
  const q = askedFor(text);
  const own = (words: string) => {
    const t = tokenClauses(words, "c");
    if (!t.params.length || getDb().prepare(`SELECT 1 FROM cards c WHERE c.owner_id = ? AND ${t.sql.join(" AND ")} LIMIT 1`).get(userId, ...t.params)) return true;
    return cardsBySurname(userId, words).length > 0;
  };
  if (own(q) || asksPlace(userId, q) || cardsByNote(userId, q).length || meantAmongMine(userId, q)?.found) return false;
  // Not understood, or a whole sport that few of the lists here name: nobody can say that it is missing.
  if (kindAsked(q) || meantAtShow(showId, q)?.odd) return false;
  return recordTableAsk(userId, showId, q, new Date(ms(at)));
}

// ---------------------------------------------------------------- sending

export interface SendInput { /** Made by the phone, one per tap. */ key: string; showCardId: number; /** What was asked, for the ask log. */ q: string; /** How long ago the tap was. */ ageMs?: number }

interface SentRow { id: number; from_vendor: number; to_vendor: number; card_name: string; day: string; sent_at: string; came_at: string }

/** Say in `to`'s alerts who sent somebody today. One alert per vendor and day, whatever they send. */
function tell(from: { id: number; name: string; booth: string }, to: { id: number; user_id: number }, show: Show, day: string): void {
  const db = getDb();
  const rows = db.prepare("SELECT card_name FROM sent_over WHERE from_vendor = ? AND to_vendor = ? AND day = ? ORDER BY id DESC").all(from.id, to.id, day) as { card_name: string }[];
  const dedupeKey = `sent:show:${show.id}:${from.id}:${day}`;
  if (!rows.length) return void db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(to.user_id, dedupeKey);
  const who = `${from.name}${from.booth ? ` (booth ${from.booth})` : ""}`;
  notify(to.user_id, {
    kind: "sent", href: `/my-shows/${show.slug}/table#sent`, dedupeKey,
    text: rows.length === 1 ? `${who} sent someone to you for the ${rows[0].card_name}.` : `${who} sent ${rows.length} people to you today, the last one for the ${rows[0].card_name}.`,
  });
}

/** The vendor showed somebody the way and they left. Returns false when it changes nothing (a tap that came twice, or too many). */
export function sendOver(userId: number, showId: number, input: SendInput, now: Clock = new Date()): boolean {
  assertActive(userId);
  const { show, reg } = open(userId, showId);
  const key = String(input.key ?? "").slice(0, 60);
  if (!key) throw new ValidationError("That could not be read");
  const late = Math.max(0, Number(input.ageMs) || 0);
  if (late > MAX_LATE_MS) throw new ValidationError("That was too long ago to pass on");
  const at = new Date(ms(now) - late);
  if (showPhase(show, at) !== "live") throw new ValidationError("People can be sent to a booth while the show is on");
  const e = getCaseEntry(input.showCardId);
  if (!e || e.show_id !== showId) throw new NotFoundError("That card is not in a case at this show any more");
  if (e.vendor_id === userId) throw new NotAllowedError("That is your own card");
  if (e.location === "off_site") throw new ValidationError(`${e.vendor_name} does not have it at the show`);
  assertReach(userId, e.vendor_id);
  const day = showToday(show.timezone, at);
  const made = tx(() => {
    const db = getDb();
    const before = db.prepare("SELECT * FROM sent_over WHERE from_vendor = ? AND day = ?").all(reg.id, day) as (SentRow & { key: string; show_card_id: number | null })[];
    const there = before.filter((r) => r.to_vendor === e.show_vendor_id);
    if (before.length >= MAX_SENT || there.length >= MAX_SENT_TO) return false;
    if (there.some((r) => r.key === key || (r.show_card_id === e.show_card_id && Math.abs(Date.parse(r.sent_at) - at.getTime()) < SAME_MS))) return false;
    return db.prepare("INSERT OR IGNORE INTO sent_over (key, show_id, from_vendor, to_vendor, show_card_id, card_name, day, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(key, showId, reg.id, e.show_vendor_id, e.show_card_id, e.name, day, at.toISOString()).changes > 0;
  });
  if (input.q) recordTableAsk(userId, showId, askedFor(input.q), at);
  if (made) tell({ id: reg.id, name: nameOf(userId), booth: reg.booth }, { id: e.show_vendor_id, user_id: e.vendor_id }, show, day);
  return made;
}
const nameOf = (userId: number) => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string }).name;

/** "They did not go after all." Not once the other vendor has said that they came. */
export function takeBackSent(userId: number, showId: number, key: string): void {
  const { show, reg } = here(userId, showId);
  const row = getDb().prepare("DELETE FROM sent_over WHERE from_vendor = ? AND key = ? AND came_at = '' RETURNING to_vendor, day").get(reg.id, key) as { to_vendor: number; day: string } | undefined;
  const to = row && (getDb().prepare("SELECT id, user_id FROM show_vendors WHERE id = ?").get(row.to_vendor) as { id: number; user_id: number });
  if (row && to) tell({ id: reg.id, name: nameOf(userId), booth: reg.booth }, to, show, row.day);
}

// ---------------------------------------------------------------- on the other side

export interface SentToMe { id: number; vendor: string; booth: string; card: string; at: string; came: boolean }
/** Who sent somebody to this vendor today, latest first. */
export function sentToMe(userId: number, show: Show, now: Clock = new Date()): SentToMe[] {
  const closed = closedTo(userId);
  const rows = getDb()
    .prepare(
      `SELECT o.id AS id, u.id AS who, u.name AS vendor, f.booth AS booth, o.card_name AS card, o.sent_at AS at, o.day AS day, o.came_at AS came_at FROM show_vendors sv JOIN sent_over o ON o.to_vendor = sv.id
       JOIN show_vendors f ON f.id = o.from_vendor JOIN users u ON u.id = f.user_id WHERE sv.user_id = ? AND sv.show_id = ? AND o.day IN (?, ?)`,
    )
    .all(userId, show.id, showToday(show.timezone, now), DEMO) as { id: number; who: number; vendor: string; booth: string; card: string; at: string; day: string; came_at: string }[];
  return rows.filter((r) => !closed.has(r.who)).map((r) => ({ id: r.id, vendor: r.vendor, booth: r.booth, card: r.card, ...today(r, now) }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id));
}
/** Those who may still be on their way. */
export const stillExpected = (rows: readonly SentToMe[], now: Clock = new Date()) => rows.filter((r) => !r.came && ms(now) - Date.parse(r.at) < EXPECTED_MS);

/** What became of the people this vendor sent today. `came`: as the vendors say they were sent to. Nobody else sees it. */
export function mySent(userId: number, show: Show, now: Clock = new Date()): { sent: number; came: string[] } {
  const rows = getDb()
    .prepare(
      `SELECT u.name AS vendor, o.sent_at AS at, o.day AS day, o.came_at AS came_at FROM show_vendors sv JOIN sent_over o ON o.from_vendor = sv.id JOIN show_vendors t ON t.id = o.to_vendor JOIN users u ON u.id = t.user_id
       WHERE sv.user_id = ? AND sv.show_id = ? AND o.day IN (?, ?) ORDER BY o.id`,
    )
    .all(userId, show.id, showToday(show.timezone, now), DEMO) as { vendor: string; at: string; day: string; came_at: string }[];
  return { sent: rows.length, came: [...new Set(rows.filter((r) => today(r, now).came).map((r) => r.vendor))] };
}

/** "They came, thank you": the only way ShowSwap learns that somebody arrived. `came` false takes it back. The sender hears it. */
export function sayTheyCame(userId: number, id: number, came = true, now: Clock = new Date()): void {
  assertActive(userId);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT o.*, f.user_id AS sender FROM sent_over o JOIN show_vendors t ON t.id = o.to_vendor JOIN show_vendors f ON f.id = o.from_vendor WHERE o.id = ? AND t.user_id = ?`,
    )
    .get(id, userId) as (SentRow & { sender: number; show_id: number }) | undefined;
  if (!row) throw new NotFoundError("They took that back: nobody was sent after all");
  if (today({ ...row, at: row.sent_at }, now).came === came) return;
  assertReach(userId, row.sender);
  db.prepare("UPDATE sent_over SET came_at = ? WHERE id = ?").run(came ? new Date(ms(now)).toISOString() : "", id);
  const dedupeKey = `sent:show:${row.show_id}:came:${id}`;
  if (!came) return void db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ? AND read_at IS NULL").run(row.sender, dedupeKey);
  notify(row.sender, { kind: "sent", dedupeKey, href: `/my-shows/${getShow(row.show_id)!.slug}/table#sent`, text: `${nameOf(userId)} says thank you: the person you sent for the ${row.card_name} came by.` });
}

/** For the watcher on the vendor's pages: changes when somebody comes to the table, and when somebody is sent. */
export const tableNews = (tables: readonly TableView[], sent: readonly SentToMe[]) => `${tableVersion(tables)}.${sent.length}.${sent[0]?.id ?? 0}.${sent.filter((s) => s.came).length}`;

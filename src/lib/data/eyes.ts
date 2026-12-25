// "Be my eyes": somebody, at the show or not, asks for a second pair of eyes on one card in a case there, today.
//
// Who is asked is the point. Nobody gets a message. People at the show who offered ("I'll look at a card for someone if I'm passing")
// see one request at a time, as a small extra on the walk stop they are about to make, and only if the card is at that very booth, on
// the way to it or right next to it (offerAt). The vendor is told once per card and day, may answer too, and may say no.
//
// Names: until somebody has answered nobody is named, and then only the two who took part to each other. Pictures are for the person
// who asked, whoever took them and the vendor, and are deleted after PHOTO_DAYS. Nothing runs on a timer: a request that is over is
// treated as over whenever it is read, and tidyEyes() does the writing and deleting when somebody opens a page.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import {
  ITEMS, MAX_ITEMS, MAX_NOTE, MAX_PHOTOS, MAX_QUESTION, PHOTO_DAYS, itemsFor, itemsText, readItems, readVerdicts, writeVerdicts, type EyesItem, type Verdict, type Verdicts,
} from "@/lib/eyes/items";
import { cleanPhoto } from "@/lib/eyes/photo";
import { boothIndex, isNoBooth, matchBooths, type BoothIndex, type FloorMap } from "@/lib/floormap";
import { cardTitle, showPhase, type Clock } from "@/lib/format";
import { Nearby } from "@/lib/route/near";
import type { CaseEntry, Show } from "@/lib/types";
import { getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { READABLE, VENDOR_REPORTED, endEyes, eyesHref, isTaken, type EyesRow } from "./eyes-settle";
import { doorsNow, type Doors } from "./hours";
import { getShowMap } from "./maps";
import { notify, rowKey } from "./notifications";
import { getShow } from "./shows";
import { tx } from "./util";
import { getRegistration } from "./vendors";
import { boothsAhead, getWalk, reasonsAt, type Walk } from "./walk";
import { assertActive, assertReach, closedTo, whyApart } from "./standing";
import { isNewTo } from "./strangers";

/** What one person can have open at a show, and ask there in a day. Taking one back does not give it back for that day. */
export const MAX_EYES_OPEN = 3;
export const MAX_EYES_DAY = 6;
/**
 * Pictures kept at once: per person who took them, per person whose account is newer than NEW_DAYS, per show, and altogether. A show
 * may use a tenth of what the others leave free, and new accounts half of that, so a pile of made-up accounts and shows never takes
 * the room of the rest. Over a limit an answer still goes through without pictures.
 */
export const PHOTO_CAPS = { person: 30, fresh: 9, show: 300, all: 3000 };
const NEW_DAYS = 7;
const SHOW_SHARE = 0.1;
/** Reported by so many different people in REPORT_DAYS, and somebody is no longer asked, or can no longer ask. */
const MAX_REPORTED = 2;
const REPORT_DAYS = 30;
/** People looked at when working out whether somebody is passing, and how long the outcome stands. */
const MAX_LOOKERS = 60;
const PASSING_MS = 60_000;
const DAY_MS = 86_400_000;

const iso = (at: Clock) => new Date(at).toISOString();
const ago = (at: Clock, days: number) => new Date(new Date(at).getTime() - days * DAY_MS).toISOString();
const one = <T>(sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const count = (sql: string, ...params: (string | number)[]) => one<{ n: number }>(sql, ...params)!.n;
const oneLine = (text: unknown, max: number) => String(text ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, max);
const nameOf = (userId: number) => one<{ name: string }>("SELECT name FROM users WHERE id = ?", userId)?.name ?? "";

const load = (id: number) => one<EyesRow>("SELECT * FROM eyes_requests WHERE id = ?", id);

/** The doors have closed on it. The demo's doors never do, and its requests stay from one day to the next. */
const isOver = (r: Pick<EyesRow, "day">, doors: Doors | null) => !doors || doors.state === "closed" || (!doors.demo && r.day !== doors.day);

/** The request as it stands at this moment. Somebody who is standing at the case when the doors close can still finish. */
function fresh(id: number, at: Clock): { r: EyesRow; show: Show; doors: Doors | null } | null {
  const r = load(id);
  const show = r && getShow(r.show_id);
  if (!r || !show) return null;
  const doors = doorsNow(show, at);
  if (r.status !== "open" || !isOver(r, doors) || isTaken(r, iso(at))) return { r, show, doors };
  endEyes(r, "closed", "", iso(at));
  return { r: load(id)!, show, doors };
}

/** Close what the doors have closed on, and delete pictures that are past their time. Cheap when there is nothing to do. */
export function tidyEyes(at: Clock = new Date()): void {
  const db = getDb();
  db.prepare("DELETE FROM eyes_photos WHERE created_at <= ?").run(ago(at, PHOTO_DAYS));
  const shows = db.prepare("SELECT DISTINCT show_id AS id FROM eyes_requests WHERE status = 'open'").all() as { id: number }[];
  for (const s of shows) {
    const show = getShow(s.id);
    if (!show) continue; // taken down
    const doors = doorsNow(show, at);
    const rows = db.prepare("SELECT * FROM eyes_requests WHERE show_id = ? AND status = 'open'").all(s.id) as EyesRow[];
    for (const r of rows) if (isOver(r, doors) && !isTaken(r, iso(at))) endEyes(r, "closed", "", iso(at));
  }
}

// ---------------------------------------------------------------- asking

const vendorSaidNo = (showCardId: number) =>
  one("SELECT 1 FROM eyes_off_cards WHERE show_card_id = ? UNION ALL SELECT 1 FROM eyes_off_cases f JOIN show_cards sc ON sc.show_vendor_id = f.show_vendor_id WHERE sc.id = ?", showCardId, showCardId) !== undefined;

/** Why nobody can be asked to look at this card, or null when they can. Safe to show. */
function whyNot(e: CaseEntry, doors: Doors | null): string | null {
  if (!doors) return "This works while the show is on";
  if (doors.state === "closed") return "The doors have closed for today";
  if (e.status === "sold" || e.status === "traded") return `That card has been ${e.status}`;
  if (e.location === "off_site") return "That card is not at the show, so nobody there can look at it";
  if (vendorSaidNo(e.show_card_id)) return `${e.vendor_name} would rather not have this card looked at for somebody else. Message them instead`;
  return null;
}

export interface CardEyes {
  /** Null: go ahead. */
  why_not: string | null;
  /** What can be asked about this card. */
  items: EyesItem[];
  /** Their latest request about it. */
  mine: { id: number; status: EyesRow["status"]; taken: boolean; answers: number } | null;
}
/** For the card page. Null on a card of your own, or when the show is not on and you never asked. */
export function eyesOnCard(userId: number | null, showCardId: number, at: Clock = new Date()): CardEyes | null {
  const e = getCaseEntry(showCardId);
  const show = e && getShow(e.show_id);
  if (!e || !show || e.vendor_id === userId) return null;
  const last = userId === null ? undefined : one<{ id: number }>("SELECT id FROM eyes_requests WHERE asker_id = ? AND show_card_id = ? ORDER BY id DESC LIMIT 1", userId, showCardId);
  const r = last && fresh(last.id, at)?.r;
  if (!r && showPhase(show, at) !== "live") return null;
  return {
    why_not: whyNot(e, doorsNow(show, at)), items: itemsFor(e),
    mine: r ? { id: r.id, status: r.status, taken: isTaken(r, iso(at)), answers: count(`SELECT COUNT(*) AS n FROM eyes_answers a WHERE a.request_id = ? AND ${READABLE}`, r.id) } : null,
  };
}

/** Ask for a second pair of eyes. Asking again about the same card while it is open gives the open request. Returns its id. */
export function askEyes(userId: number, showCardId: number, input: { items: readonly string[]; question?: string }, at: Clock = new Date()): number {
  assertActive(userId);
  const e = getCaseEntry(showCardId);
  const show = e && getShow(e.show_id);
  if (!e || !show) throw new NotFoundError("That card is not in a case");
  if (e.vendor_id === userId) throw new NotAllowedError("That is your own card");
  assertReach(userId, e.vendor_id);
  const doors = doorsNow(show, at);
  const no = whyNot(e, doors);
  if (no) throw new ValidationError(no);
  const can = itemsFor(e);
  const items = [...new Set(input.items)].filter((i): i is EyesItem => (can as string[]).includes(i));
  const question = oneLine(input.question, MAX_QUESTION + 1);
  if (items.length > MAX_ITEMS) throw new ValidationError(`Pick up to ${MAX_ITEMS} things: whoever looks is on their way somewhere`);
  if (question.length > MAX_QUESTION) throw new ValidationError(`Keep the question under ${MAX_QUESTION} characters`);
  if (!items.length && !question) throw new ValidationError("Pick something to check, or write a question");
  // The vendor reads it too.
  if (question && isNewTo(userId, e.vendor_id)) throw new ValidationError("Leave the question empty and pick what to check. This table takes no words from new people");
  tidyEyes(at);
  const now = iso(at);
  const id = tx(() => {
    const open = one<{ id: number }>("SELECT id FROM eyes_requests WHERE asker_id = ? AND show_card_id = ? AND status = 'open'", userId, showCardId);
    if (open) return open.id;
    if (isReportedAsker(userId, at)) {
      throw new NotAllowedError("Questions of yours were reported, so you can’t ask for a look at the moment. You can still message vendors");
    }
    if (count("SELECT COUNT(*) AS n FROM eyes_requests WHERE asker_id = ? AND show_id = ? AND status = 'open'", userId, show.id) >= MAX_EYES_OPEN) {
      throw new ValidationError(`You have ${MAX_EYES_OPEN} cards waiting for a look at this show. Take one back, or wait for an answer`);
    }
    if (count("SELECT COUNT(*) AS n FROM eyes_requests WHERE asker_id = ? AND show_id = ? AND day = ?", userId, show.id, doors!.day) >= MAX_EYES_DAY) {
      throw new ValidationError(`That was ${MAX_EYES_DAY} cards today. People do this as a favor, so that is the most for one day`);
    }
    return Number(
      getDb()
        .prepare("INSERT INTO eyes_requests (show_id, show_card_id, vendor_id, asker_id, name, title, items, question, day, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(show.id, showCardId, e.vendor_id, userId, e.name, cardTitle(e), items.join(","), question, doors!.day, now, now).lastInsertRowid,
    );
  });
  // Once per card and day, however many people ask.
  notify(e.vendor_id, {
    kind: "eyes", href: `/my-shows/${show.slug}/eyes`, dedupeKey: `eyes:card:${rowKey({ id: showCardId, created_at: e.created_at })}:${doors!.day}`,
    text: `Somebody asks for a second pair of eyes on your ${cardTitle(e)} at ${show.name}. You can answer it yourself; otherwise somebody passing your booth may stop and look.`,
  });
  return id;
}

/** The asker no longer needs it. */
export function cancelEyes(userId: number, requestId: number): void {
  const r = load(requestId);
  if (!r || r.asker_id !== userId) throw new NotFoundError("That request is not yours");
  endEyes(r, "cancelled");
}

// ---------------------------------------------------------------- the people passing by

export function isLooker(userId: number, showId: number): boolean {
  return one("SELECT 1 FROM eyes_lookers WHERE user_id = ? AND show_id = ?", userId, showId) !== undefined;
}
/** "I'll look at a card for someone if I'm passing", or not any more. Per show, and only while it is on: it is about today's walk. */
export function setLooker(userId: number, showId: number, on: boolean, at: Clock = new Date()): void {
  if (on) assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (!on) return void getDb().prepare("DELETE FROM eyes_lookers WHERE user_id = ? AND show_id = ?").run(userId, showId);
  const doors = doorsNow(show, at);
  if (!doors) throw new ValidationError("You can offer this while the show is on");
  getDb().prepare("INSERT INTO eyes_lookers (user_id, show_id, day) VALUES (?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET day = excluded.day").run(userId, showId, doors.day);
}
// Both count different people: one who bears a grudge is not enough. One the site's owner looked at and left counts for nothing (it is not hidden any more).
const isReportedAsker = (userId: number, at: Clock) =>
  count("SELECT COUNT(DISTINCT reported_by) AS n FROM eyes_requests WHERE asker_id = ? AND (status = 'hidden' OR ended = 'reported') AND created_at > ?", userId, ago(at, REPORT_DAYS)) >= MAX_REPORTED;
/** What vendors say about looks at their own cards does not count until an owner agreed: an honest look at a poor card is no offense. */
const isReportedLooker = (userId: number, at: Clock) =>
  count(`SELECT COUNT(DISTINCT a.hidden_by) AS n FROM eyes_answers a WHERE a.by_id = ? AND a.hidden_by IS NOT NULL AND NOT ${VENDOR_REPORTED} AND a.created_at > ?`, userId, ago(at, REPORT_DAYS)) >= MAX_REPORTED;

interface Hall { map: FloorMap | null; index: BoothIndex; near: Nearby | null }
function hall(map: FloorMap | null): Hall {
  return { map, index: boothIndex(map?.booths.map((b) => b.label) ?? []), near: map && new Nearby(map) };
}
interface Place { show_vendor_id: number; booth: string }

/** Is this booth on somebody's list for today, or right next to one that is, or to where they stand? */
function onTheWay(userId: number, show: Show, to: Place, h: Hall, at: Clock): { yes: boolean; day: string } {
  const { stops, here, day } = boothsAhead(userId, show, at);
  if (stops.some((s) => s.show_vendor_id === to.show_vendor_id)) return { yes: true, day };
  const labels = matchBooths(to.booth, h.index);
  if (!h.near || !labels.length) return { yes: false, day };
  return { yes: [here, ...stops.map((s) => s.booth)].some((b) => b && h.near!.close(matchBooths(b, h.index), labels)), day };
}
const placeOf = (r: Pick<EyesRow, "show_card_id">) =>
  one<Place>(`SELECT sv.id AS show_vendor_id, ${CARD_BOOTH} AS booth FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?`, r.show_card_id);

/** Does anybody who offered have this booth on their way? What the asker is told, so it is only ever yes or no. Kept for a minute. */
function somebodyPassing(r: EyesRow, show: Show, doors: Doors, at: Clock): boolean {
  const now = iso(at);
  if (r.passing_at && Math.abs(Date.parse(now) - Date.parse(r.passing_at)) < PASSING_MS) return r.passing === 1;
  const place = placeOf(r);
  const people = getDb()
    .prepare(
      `SELECT l.user_id AS id, l.day AS day FROM eyes_lookers l WHERE l.show_id = ? AND l.user_id NOT IN (?, ?)
         AND NOT EXISTS (SELECT 1 FROM eyes_passes p WHERE p.request_id = ? AND p.user_id = l.user_id) ORDER BY l.day DESC, l.user_id DESC LIMIT ?`,
    )
    .all(show.id, r.asker_id, r.vendor_id, r.id, MAX_LOOKERS) as { id: number; day: string }[];
  const closed = people.length ? closedTo(r.asker_id) : null;
  const h = people.length ? hall(getShowMap(show.id)) : null;
  const yes = Boolean(place && h) && people.some((p) => {
    if (closed!.has(p.id)) return false;
    const way = onTheWay(p.id, show, place!, h!, at);
    // Somebody who offered yesterday and has not been seen today may well be at home.
    return way.yes && (doors.demo || p.day === doors.day || way.day === doors.day) && !isReportedLooker(p.id, at);
  });
  getDb().prepare("UPDATE eyes_requests SET passing = ?, passing_at = ? WHERE id = ?").run(Number(yes), now, r.id);
  return yes;
}

export interface EyesOffer {
  id: number;
  card: CaseEntry;
  /** Where the card is. */
  booth: string;
  /** at: the stop they are making. past: they walk by it on the way there. next: a few steps from there, or from where they stand. */
  how: "at" | "past" | "next";
  /** The booth the "next" is about. */
  from: string;
  items: EyesItem[];
  has_question: boolean;
  /** The card is on their own list too. They are told before they say yes that the asker will read it. */
  after_it: boolean;
}
export interface WalkEyes {
  on: boolean;
  offer: EyesOffer | null;
  /** The one they said yes to and have not answered. */
  taken: { id: number; name: string; booth: string; vendor_name: string } | null;
}

const isAfterIt = (userId: number, e: CaseEntry, show: Show, at: Clock) =>
  reasonsAt(userId, e.show_vendor_id, show, at).some((r) => r.entry.show_card_id === e.show_card_id && r.reason !== "call");

/** For the walk page: at most one request, for the stop they are about to make. */
export function eyesForWalk(userId: number, show: Show, walk: Walk, at: Clock = new Date()): WalkEyes {
  const out: WalkEyes = { on: isLooker(userId, show.id), offer: null, taken: null };
  const doors = doorsNow(show, at);
  const now = iso(at);
  const mine = one<EyesRow>("SELECT * FROM eyes_requests WHERE looker_id = ? AND show_id = ? AND status = 'open' ORDER BY taken_at DESC LIMIT 1", userId, show.id);
  if (mine && isTaken(mine, now)) {
    const e = mine.show_card_id === null ? null : getCaseEntry(mine.show_card_id);
    if (e) out.taken = { id: mine.id, name: mine.name, booth: e.booth, vendor_name: e.vendor_name };
    return out;
  }
  if (!out.on || doors?.state !== "open" || isReportedLooker(userId, at)) return out;

  // "Not this time" is about that booth, for the day.
  const rows = getDb()
    .prepare(
      `SELECT r.*, sv.id AS show_vendor_id, ${CARD_BOOTH} AS booth FROM eyes_requests r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       WHERE r.show_id = ? AND r.status = 'open' AND r.asker_id <> ? AND r.vendor_id <> ?
         AND NOT EXISTS (SELECT 1 FROM eyes_passes p JOIN eyes_requests o ON o.id = p.request_id WHERE p.user_id = ? AND o.show_id = r.show_id AND o.vendor_id = r.vendor_id AND (o.day = r.day OR o.id = r.id))
       ORDER BY r.id LIMIT 200`,
    )
    .all(show.id, userId, userId, userId) as (EyesRow & Place)[];
  const closed = rows.length ? closedTo(userId) : null;
  const open = rows.filter((r) => !isOver(r, doors) && !isTaken(r, now) && !closed!.has(r.asker_id));
  if (!open.length) return out;
  const h = hall(walk.map);
  const stop = walk.stops[0];
  const from = stop ? stop.booth : walk.here;
  const start = matchBooths(from, h.index);
  const found: { r: EyesRow & Place; how: EyesOffer["how"] }[] = [];
  for (const r of open) {
    const booth = matchBooths(r.booth, h.index);
    if (r.show_vendor_id === stop?.show_vendor_id || (!stop && booth.includes(walk.here))) found.push({ r, how: "at" });
    else if (h.near && booth.length && stop && h.near.passes(stop.path, booth)) found.push({ r, how: "past" });
    else if (h.near && booth.length && h.near.close(start, booth)) found.push({ r, how: "next" });
  }
  const order = { at: 0, past: 1, next: 2 };
  const best = found.sort((a, b) => order[a.how] - order[b.how] || a.r.id - b.r.id)[0];
  const card = best && getCaseEntry(best.r.show_card_id!);
  if (card) {
    out.offer = {
      id: best.r.id, card, booth: isNoBooth(best.r.booth) ? "" : best.r.booth, how: best.how, from, items: readItems(best.r.items), has_question: Boolean(best.r.question),
      after_it: isAfterIt(userId, card, show, at),
    };
  }
  return out;
}

/** "Take a look for them". Only for somebody who offered and has the booth on the way, and one at a time per request. */
export function takeEyes(userId: number, requestId: number, at: Clock = new Date()): void {
  assertActive(userId);
  const now = iso(at);
  const f = fresh(requestId, at);
  const place = f && placeOf(f.r);
  if (!f || !place || f.r.asker_id === userId || f.r.vendor_id === userId || !isLooker(userId, f.show.id) || whyApart(userId, f.r.asker_id)) throw new NotFoundError("That request is not open any more");
  const { r, show, doors } = f;
  if (r.status !== "open") throw new ValidationError("They no longer need it. Thank you for offering");
  if (r.looker_id === userId && isTaken(r, now)) return;
  if (isTaken(r, now)) throw new ValidationError("Somebody else is looking at it right now. Thank you for offering");
  // They may have walked on between seeing it and tapping, so anywhere on their way will do.
  if (doors?.state !== "open" || isReportedLooker(userId, at) || !(onTheWay(userId, show, place, hall(getShowMap(show.id)), at).yes || offered(userId, r, show, at))) {
    throw new NotFoundError("That request is not open any more");
  }
  const after = isAfterIt(userId, getCaseEntry(r.show_card_id!)!, show, at);
  tx(() => {
    const db = getDb();
    db.prepare("UPDATE eyes_requests SET looker_id = NULL, taken_at = NULL WHERE looker_id = ? AND status = 'open'").run(userId);
    db.prepare("DELETE FROM eyes_passes WHERE request_id = ? AND user_id = ?").run(r.id, userId);
    db.prepare("UPDATE eyes_requests SET looker_id = ?, taken_at = ?, after_it = ?, updated_at = ? WHERE id = ?").run(userId, now, Number(after), now, r.id);
  });
}
/** On the path to the next stop, which only the whole route can tell. */
const offered = (userId: number, r: EyesRow, show: Show, at: Clock) => eyesForWalk(userId, show, getWalk(userId, show.id, at), at).offer?.id === r.id;

/** "Not this time", and "I can't after all": it goes back to the others, and this booth is not brought up again today. */
export function passEyes(userId: number, requestId: number): void {
  const r = load(requestId);
  if (!r || (r.looker_id !== userId && !isLooker(userId, r.show_id))) return;
  tx(() => {
    const db = getDb();
    if (r.status === "open") db.prepare("UPDATE eyes_requests SET looker_id = NULL, taken_at = NULL, after_it = 0 WHERE id = ? AND looker_id = ?").run(r.id, userId);
    db.prepare("INSERT OR IGNORE INTO eyes_passes (request_id, user_id) VALUES (?, ?)").run(r.id, userId);
  });
}

// ---------------------------------------------------------------- answering

export interface EyesAnswerInput { verdicts: Partial<Record<string, string>>; note?: string; photos?: readonly Uint8Array[] }

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
}

/** Why these pictures cannot be kept, or null. */
function noRoomFor(userId: number, showId: number, n: number, at: Clock): string | null {
  const since = ago(at, NEW_DAYS);
  const fresh = one("SELECT 1 FROM users WHERE id = ? AND created_at > ?", userId, since) !== undefined;
  const mine = count("SELECT COUNT(*) AS n FROM eyes_photos WHERE by_id = ?", userId) + n;
  if (mine > PHOTO_CAPS.person) return `You have sent as many pictures as we keep for one person (they go after ${PHOTO_DAYS} days). Send it without`;
  if (fresh && mine > PHOTO_CAPS.fresh) return `In your first ${NEW_DAYS} days here we keep ${PHOTO_CAPS.fresh} pictures of yours. Send it without`;
  const here = count("SELECT COUNT(*) AS n FROM eyes_photos WHERE show_id = ?", showId);
  const all = count("SELECT COUNT(*) AS n FROM eyes_photos");
  const share = Math.min(PHOTO_CAPS.show, Math.floor((PHOTO_CAPS.all - (all - here)) * SHOW_SHARE));
  const full = here + n > share || (fresh && count("SELECT COUNT(*) AS n FROM eyes_photos p JOIN users u ON u.id = p.by_id WHERE p.show_id = ? AND u.created_at > ?", showId, since) + n > share / 2);
  return full ? "There is no more room for pictures from this show. Send it without: your words are what counts" : null;
}

/** What the looker or the vendor saw. Every item needs an answer, "couldn't tell" included. */
export function answerEyes(userId: number, requestId: number, input: EyesAnswerInput, at: Clock = new Date()): void {
  assertActive(userId);
  const f = fresh(requestId, at);
  const role = !f ? null : f.r.vendor_id === userId ? "vendor" : f.r.looker_id === userId ? "looker" : null;
  if (!f || !role) throw new NotFoundError("Somebody else has taken this one over. Thank you for offering");
  const { r, show, doors } = f;
  if (whyApart(userId, r.asker_id)) throw new ValidationError("They no longer need it. Thank you for looking");
  if (one("SELECT 1 FROM eyes_answers WHERE request_id = ? AND role = ?", r.id, role)) throw new ValidationError("You have answered this one already");
  // The vendor may still add their word after a looker did, for as long as the doors are open.
  if (r.status !== "open" && !(role === "vendor" && r.status === "answered" && !isOver(r, doors))) throw new ValidationError(ENDED_FOR_LOOKER[r.status] ?? "They no longer need it. Thank you for looking");
  const items = readItems(r.items);
  const verdicts: Verdicts = {};
  for (const i of items) {
    const v = input.verdicts[i];
    if (!v || !Object.hasOwn(ITEMS[i].answers, v)) throw new ValidationError(`Say something about ${itemsText([i])}. “Couldn’t tell” is fine too`);
    verdicts[i] = v as Verdict;
  }
  const note = oneLine(input.note, MAX_NOTE + 1);
  if (note.length > MAX_NOTE) throw new ValidationError(`Keep it under ${MAX_NOTE} characters`);
  if (!note && !items.length) throw new ValidationError("Write a sentence: it is all they asked for");
  const photos = input.photos ?? [];
  if (photos.length > MAX_PHOTOS) throw new ValidationError(`Up to ${MAX_PHOTOS} pictures`);
  const clean = photos.map((p) => cleanPhoto(p));
  tidyEyes(at);
  const now = iso(at);
  tx(() => {
    const db = getDb();
    if (clean.length) {
      const full = noRoomFor(userId, show.id, clean.length, at);
      if (full) throw new ValidationError(full);
    }
    const answer = Number(
      db.prepare("INSERT INTO eyes_answers (request_id, by_id, role, verdicts, note, photos, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(r.id, userId, role, writeVerdicts(verdicts), note, clean.length, now).lastInsertRowid,
    );
    const put = db.prepare("INSERT INTO eyes_photos (answer_id, by_id, show_id, type, width, height, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const p of clean) put.run(answer, userId, show.id, p.type, p.width, p.height, base64(p.bytes), now);
    if (role === "looker") db.prepare("UPDATE eyes_requests SET status = 'answered', updated_at = ? WHERE id = ?").run(now, r.id);
  });
  const pictures = clean.length ? ` There ${clean.length === 1 ? "is a picture" : `are ${clean.length} pictures`} too.` : "";
  notify(r.asker_id, {
    kind: "eyes", href: eyesHref(r.id), dedupeKey: `eyes:${r.id}:${role}`,
    text: role === "looker" ? `${nameOf(userId)} went to look at ${r.title} for you. Read what they saw.${pictures}` : `${nameOf(userId)} answered what you asked about their ${r.title}.${pictures}`,
  });
}
const ENDED_FOR_LOOKER: Partial<Record<EyesRow["status"], string>> = {
  gone: "That card has gone in the meantime. Thank you for looking", closed: "The doors have closed on this one. Thank you for looking",
  declined: "The vendor would rather not. Thank you for offering", hidden: "This question was taken down",
};

// ---------------------------------------------------------------- reading it

export interface EyesAnswer {
  id: number;
  role: "looker" | "vendor";
  mine: boolean;
  /** Null: the reader has not taken part themselves. The vendor is always named. */
  name: string | null;
  verdicts: Verdicts;
  note: string;
  photos: { id: number; width: number; height: number }[];
  /** How many there were, for when they have been deleted. */
  photo_count: number;
  /** The looker has the card on their own list. For the asker only. */
  after_it: boolean;
  thanked: boolean;
  /** Reported: nothing of it is handed out. */
  hidden: boolean;
  /** The vendor reported it: its words and pictures are gone, what was ticked is not. */
  trimmed: boolean;
  created_at: string;
}
export interface EyesView {
  id: number;
  role: "asker" | "looker" | "vendor";
  show: Show;
  vendor_id: number;
  vendor_name: string;
  name: string;
  title: string;
  /** The card as it is now. Null: it has left the case. */
  card: CaseEntry | null;
  items: EyesItem[];
  /** "" also when it was reported. */
  question: string;
  status: EyesRow["status"];
  ended: string;
  /** Only once the reader and the asker have both taken part. */
  asker_name: string | null;
  /** Somebody is on the way to look. */
  taken: boolean;
  doors: Doors | null;
  /** For the asker while they wait: somebody who offered has the booth on their way. */
  passing: boolean;
  /** The reader can say what they saw. */
  can_answer: boolean;
  after_it: boolean;
  answers: EyesAnswer[];
  created_at: string;
}

/** The request as this person may see it, or null when it is none of theirs. A looker never sees the vendor's answer. */
export function getEyes(userId: number, requestId: number, at: Clock = new Date()): EyesView | null {
  const f = fresh(requestId, at);
  if (!f) return null;
  const { r, show, doors } = f;
  const role = r.asker_id === userId ? "asker" : r.vendor_id === userId ? "vendor" : r.looker_id === userId ? "looker" : null;
  if (!role) return null;
  const db = getDb();
  const rows = db.prepare(`SELECT a.*, ${VENDOR_REPORTED} AS trimmed FROM eyes_answers a WHERE a.request_id = ? ORDER BY a.role, a.id`).all(r.id) as {
    id: number; by_id: number; role: "looker" | "vendor"; verdicts: string; note: string; photos: number; thanked_at: string | null; hidden_by: number | null; trimmed: number | null; created_at: string;
  }[];
  const answered = rows.some((a) => a.by_id === userId);
  const pictures = db.prepare("SELECT id, width, height FROM eyes_photos WHERE answer_id = ? AND created_at > ? ORDER BY id");
  const vendorName = nameOf(r.vendor_id);
  const taken = r.status === "open" && isTaken(r, iso(at));
  return {
    id: r.id, role, show, vendor_id: r.vendor_id, vendor_name: vendorName, name: r.name, title: r.title, card: r.show_card_id === null ? null : getCaseEntry(r.show_card_id),
    items: readItems(r.items), question: r.status === "hidden" || r.ended === "reported" ? "" : r.question, status: r.status, ended: r.ended,
    asker_name: role === "asker" || answered ? nameOf(r.asker_id) : null, taken, doors,
    passing: role === "asker" && r.status === "open" && !taken && doors?.state === "open" && somebodyPassing(r, show, doors, at),
    can_answer: !answered && ((r.status === "open" && role !== "asker") || (role === "vendor" && r.status === "answered" && !isOver(r, doors))),
    after_it: role !== "vendor" && r.after_it === 1,
    answers: rows.filter((a) => role !== "looker" || a.by_id === userId).map((a): EyesAnswer => {
      const trimmed = a.trimmed === 1;
      const hidden = a.hidden_by !== null && !trimmed, wordless = a.hidden_by !== null;
      return {
        id: a.id, role: a.role, mine: a.by_id === userId, name: a.role === "vendor" ? vendorName : role === "asker" || answered ? nameOf(a.by_id) : null,
        verdicts: hidden ? {} : readVerdicts(a.verdicts), note: wordless ? "" : a.note, photos: wordless ? [] : (pictures.all(a.id, ago(at, PHOTO_DAYS)) as EyesAnswer["photos"]),
        photo_count: wordless ? 0 : a.photos, after_it: role === "asker" && a.role === "looker" && r.after_it === 1, thanked: a.thanked_at !== null, hidden, trimmed, created_at: a.created_at,
      };
    }),
    created_at: r.created_at,
  };
}

/** One picture, for the person who asked, the one who took it and the vendor. Null for everybody else, once reported, and once it is past its time. */
export function getEyesPhoto(userId: number, photoId: number, at: Clock = new Date()): { type: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const p = one<{ type: string; data: string }>(
    `SELECT p.type AS type, p.data AS data FROM eyes_photos p JOIN eyes_answers a ON a.id = p.answer_id JOIN eyes_requests r ON r.id = a.request_id
     WHERE p.id = ? AND a.hidden_by IS NULL AND p.created_at > ? AND ? IN (r.asker_id, r.vendor_id, a.by_id)`,
    photoId, ago(at, PHOTO_DAYS), userId,
  );
  return p ? { type: p.type, bytes: new Uint8Array(Buffer.from(p.data, "base64")) } : null;
}

// ---------------------------------------------------------------- afterwards

/** The asker's thank-you to whoever looked. Once. */
export function thankEyes(userId: number, answerId: number): void {
  assertActive(userId);
  const a = one<{ by_id: number; request_id: number; name: string }>(
    `SELECT a.by_id AS by_id, a.request_id AS request_id, r.name AS name FROM eyes_answers a JOIN eyes_requests r ON r.id = a.request_id WHERE a.id = ? AND a.role = 'looker' AND ${READABLE} AND r.asker_id = ?`,
    answerId, userId,
  );
  if (!a) throw new NotFoundError("There is nobody to thank for that");
  assertReach(userId, a.by_id);
  const done = getDb().prepare("UPDATE eyes_answers SET thanked_at = ? WHERE id = ? AND thanked_at IS NULL").run(iso(new Date()), answerId).changes;
  if (done) notify(a.by_id, { kind: "eyes", text: `${nameOf(userId)} says thank you for looking at the ${a.name}.`, href: eyesHref(a.request_id), dedupeKey: `eyes:${a.request_id}:thanks` });
}

/**
 * "Report this": hides an answer with its pictures, or the question (answerId null), from everybody at once. For those who can read it, not
 * its author. When the vendor reports a look at their own card, what was ticked stays (VENDOR_REPORTED). ./reports calls this for the desk.
 */
export function reportEyes(userId: number, requestId: number, answerId: number | null, at: Clock = new Date()): void {
  assertActive(userId);
  const view = getEyes(userId, requestId, at);
  if (!view) throw new NotFoundError("That is not here any more");
  const db = getDb();
  if (answerId === null) {
    if (view.role === "asker") throw new NotAllowedError("That is your own question");
    const r = load(requestId)!;
    if (r.status === "hidden" || r.ended === "reported") return;
    db.prepare("UPDATE eyes_requests SET reported_by = ? WHERE id = ?").run(userId, r.id);
    if (r.status === "open") endEyes(r, "hidden");
    else db.prepare("UPDATE eyes_requests SET ended = 'reported' WHERE id = ?").run(r.id);
    return;
  }
  const a = view.answers.find((x) => x.id === answerId);
  if (!a) throw new NotFoundError("That is not here any more");
  if (a.mine) throw new NotAllowedError("That is your own answer");
  // The asker can still report what a vendor's report left of it.
  if (!a.hidden) db.prepare("UPDATE eyes_answers SET hidden_by = ? WHERE id = ?").run(userId, answerId);
}

/** "You've been someone's eyes 4 times." For their own page only. */
export function eyesCount(userId: number): number {
  return count(`SELECT COUNT(*) AS n FROM eyes_answers a WHERE a.by_id = ? AND a.role = 'looker' AND ${READABLE}`, userId);
}

export interface MyEyes { id: number; title: string; show_name: string; status: EyesRow["status"]; taken: boolean; answers: number; thanked: boolean; at: string }
/** What somebody asked, and what they looked at for others. Newest first. */
export function myEyes(userId: number, at: Clock = new Date()): { asked: MyEyes[]; looked: MyEyes[] } {
  tidyEyes(at);
  const list = (where: string) =>
    (getDb()
      .prepare(
        `SELECT r.*, s.name AS show_name, (SELECT COUNT(*) FROM eyes_answers a WHERE a.request_id = r.id AND ${READABLE}) AS answers,
           EXISTS (SELECT 1 FROM eyes_answers a WHERE a.request_id = r.id AND a.role = 'looker' AND a.thanked_at IS NOT NULL) AS thanked
         FROM eyes_requests r JOIN shows s ON s.id = r.show_id WHERE ${where} ORDER BY r.id DESC LIMIT 30`,
      )
      .all(userId) as (EyesRow & { show_name: string; answers: number; thanked: number })[])
      .map((r): MyEyes => ({ id: r.id, title: r.title, show_name: r.show_name, status: r.status, taken: isTaken(r, iso(at)), answers: r.answers, thanked: r.thanked === 1, at: r.created_at }));
  return { asked: list("r.asker_id = ?"), looked: list("r.looker_id = ? AND r.status = 'answered'") };
}

// ---------------------------------------------------------------- the vendor

export interface VendorEyes {
  show_vendor_id: number;
  /** Nothing in this case is looked at for people who are not there. */
  all_off: boolean;
  /** Open or answered today, those that still wait for a first answer on top. */
  requests: { id: number; show_card_id: number | null; name: string; title: string; items: EyesItem[]; has_question: boolean; open: boolean; taken: boolean; answered: boolean; mine: boolean }[];
  cards_off: { show_card_id: number; title: string }[];
}
function regOf(userId: number, showId: number) {
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  return reg;
}
function vendorRequests(userId: number, showId: number, at: Clock): VendorEyes["requests"] {
  tidyEyes(at);
  const doors = doorsNow(getShow(showId)!, at);
  const rows = getDb()
    .prepare(
      `SELECT r.*, EXISTS (SELECT 1 FROM eyes_answers a WHERE a.request_id = r.id AND a.role = 'vendor') AS mine
       FROM eyes_requests r WHERE r.vendor_id = ? AND r.show_id = ? AND r.status IN ('open','answered') ORDER BY r.status = 'answered', mine, r.id DESC LIMIT 100`,
    )
    .all(userId, showId) as (EyesRow & { mine: number })[];
  return rows.filter((r) => !isOver(r, doors)).map((r) => ({
    id: r.id, show_card_id: r.show_card_id, name: r.name, title: r.title, items: readItems(r.items), has_question: Boolean(r.question) && r.ended !== "reported",
    open: r.status === "open", taken: r.status === "open" && isTaken(r, iso(at)), answered: r.status === "answered", mine: r.mine === 1,
  }));
}
export function vendorEyes(userId: number, showId: number, at: Clock = new Date()): VendorEyes {
  const reg = regOf(userId, showId);
  const requests = vendorRequests(userId, showId, at);
  const off = getDb()
    .prepare("SELECT c.*, sc.id AS show_card_id FROM eyes_off_cards o JOIN show_cards sc ON sc.id = o.show_card_id JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? ORDER BY c.name, sc.id")
    .all(reg.id) as CaseEntry[];
  return {
    show_vendor_id: reg.id, all_off: one("SELECT 1 FROM eyes_off_cases WHERE show_vendor_id = ?", reg.id) !== undefined,
    requests,
    cards_off: off.map((c) => ({ show_card_id: c.show_card_id, title: cardTitle(c) })),
  };
}
/** For the top of the case page: cards nobody has said anything about yet. */
export function eyesWaiting(userId: number, showId: number, at: Clock = new Date()): { id: number; name: string }[] {
  if (!one("SELECT 1 FROM eyes_requests WHERE vendor_id = ? AND show_id = ? AND status = 'open'", userId, showId)) return [];
  regOf(userId, showId);
  return vendorRequests(userId, showId, at).filter((r) => r.open && !r.mine).map((r) => ({ id: r.id, name: r.name }));
}

const declineOpen = (where: string, id: number) => {
  for (const r of getDb().prepare(`SELECT r.* FROM eyes_requests r JOIN show_cards sc ON sc.id = r.show_card_id WHERE r.status = 'open' AND ${where} = ? ORDER BY r.id`).all(id) as EyesRow[]) endEyes(r, "declined");
};
/** Vendor only: no looks at this card for people who are not there, or fine again. Whoever asked is told. */
export function setCardEyes(userId: number, showCardId: number, on: boolean): void {
  assertActive(userId);
  const e = getCaseEntry(showCardId);
  if (!e || e.vendor_id !== userId) throw new NotAllowedError("That card is not in your case");
  tx(() => {
    if (on) return void getDb().prepare("DELETE FROM eyes_off_cards WHERE show_card_id = ?").run(showCardId);
    getDb().prepare("INSERT OR IGNORE INTO eyes_off_cards (show_card_id) VALUES (?)").run(showCardId);
    declineOpen("sc.id", showCardId);
  });
}
/** The same for the whole case at a show. */
export function setCaseEyes(userId: number, showId: number, on: boolean): void {
  assertActive(userId);
  const reg = regOf(userId, showId);
  tx(() => {
    if (on) return void getDb().prepare("DELETE FROM eyes_off_cases WHERE show_vendor_id = ?").run(reg.id);
    getDb().prepare("INSERT OR IGNORE INTO eyes_off_cases (show_vendor_id) VALUES (?)").run(reg.id);
    declineOpen("sc.show_vendor_id", reg.id);
  });
}

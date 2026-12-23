// "Bring it, I'll come see it": attendees ask for a card that is not at the show, and hear what the vendor decided.
// It is a light promise, not a reservation: it never touches a card's status. The vendor sees who is coming and when
// (the card page says so before the tap); everyone else sees a count.
// case.ts and util.ts call into this file, so nothing here may import case.ts or run at import time.
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import type { Card, CardLocation, Show, ShowCardStatus } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { notify } from "./notifications";
import { chunks, cleanIds, nowIso, placeholders } from "./util";

/** waiting: not answered. coming / staying: the answer. gone: sold or traded. closed: the vendor packed up. */
export type BringStatus = "waiting" | "coming" | "staying" | "gone" | "closed";
export interface BringRequest {
  id: number; show_card_id: number; user_id: number; visit_day: string; visit_time: string;
  status: BringStatus; created_at: string; updated_at: string;
}
export interface BringVisit {
  /** YYYY-MM-DD, one of the show's days. "" = any day. */
  day?: string;
  /** HH:MM on the show's clock. "" = any time. */
  time?: string;
}

/** One person can have this many cards on the way to one show: a promise to come and look at 200 cards is not one. */
export const MAX_BRING_PER_SHOW = 25;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const asUtc = (day: string) => new Date(`${day}T00:00:00Z`);
export function weekday(day: string): string {
  return WEEKDAYS[asUtc(day).getUTCDay()] ?? "";
}
function clockText(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
/** "Saturday at 2 PM", "Saturday", "at 2 PM" or "". */
export function visitText(v: { visit_day: string; visit_time: string }): string {
  return [v.visit_day && weekday(v.visit_day), v.visit_time && `at ${clockText(v.visit_time)}`].filter(Boolean).join(" ");
}

/** The days of the show that are still ahead (today included), at most two weeks of them. */
export function visitDays(show: Pick<Show, "starts_on" | "ends_on" | "timezone">, at?: Clock): string[] {
  const today = showToday(show.timezone, at);
  const out: string[] = [];
  const d = asUtc(today > show.starts_on ? today : show.starts_on);
  for (; out.length < 14 && d.toISOString().slice(0, 10) <= show.ends_on; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

interface Target extends Card {
  show_card_id: number; location: CardLocation; status: ShowCardStatus; show_vendor_id: number;
  vendor_id: number; vendor_name: string; booth: string;
  show_slug: string; show_name: string; starts_on: string; ends_on: string; timezone: string; show_id: number;
}
function target(showCardId: number): Target | undefined {
  return getDb()
    .prepare(
      `SELECT c.*, sc.id AS show_card_id, sc.location AS location, sc.status AS status, sv.id AS show_vendor_id, sv.booth AS booth,
              u.id AS vendor_id, u.name AS vendor_name, s.id AS show_id, s.slug AS show_slug, s.name AS show_name,
              s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone
       FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
       JOIN cards c ON c.id = sc.card_id JOIN users u ON u.id = sv.user_id WHERE sc.id = ?`,
    )
    .get(showCardId) as Target | undefined;
}

// ---- Alerts that change their mind ----
// A vendor over a box taps, untaps and taps again. An alert nobody has read yet is rewritten in place; once it has been
// read, a different answer is a new alert. Saying the same thing twice sends nothing, so a repeated tap is harmless.

function lastTold(userId: number, topic: string): { id: number; dedupe_key: string; text: string; read_at: string | null } | undefined {
  return getDb()
    .prepare("SELECT id, dedupe_key, text, read_at FROM notifications WHERE user_id = ? AND instr(dedupe_key, ?) = 1 ORDER BY id DESC LIMIT 1")
    .get(userId, `${topic}#`) as { id: number; dedupe_key: string; text: string; read_at: string | null } | undefined;
}
/** Tell a person the latest on `topic`. Never throws. */
export function tellLatest(userId: number, topic: string, text: string, href: string, opts: { onlyIfTold?: boolean } = {}): void {
  try {
    const last = lastTold(userId, topic);
    if ((!last && opts.onlyIfTold) || last?.text === text) return;
    const n = last ? Number(last.dedupe_key.slice(topic.length + 1)) + (last.read_at ? 1 : 0) : 1;
    notify(userId, { kind: "bring", text, href, dedupeKey: `${topic}#${n}` });
  } catch (err) {
    console.error("bring alert failed", err);
  }
}
/** Take back an alert that was not read yet. If it was read, say `text` instead. */
function takeBack(userId: number, topic: string, text: string, href: string): void {
  try {
    const last = lastTold(userId, topic);
    if (!last) return;
    if (last.read_at) tellLatest(userId, topic, text, href);
    else getDb().prepare("DELETE FROM notifications WHERE id = ? AND user_id = ? AND read_at IS NULL").run(last.id, userId);
  } catch (err) {
    console.error("bring alert failed", err);
  }
}

// ---- Asking ----

/** People who are still expected: their day has not passed. */
const stillComing = (r: Pick<BringRequest, "visit_day">, today: string) => !r.visit_day || r.visit_day >= today;

/** Keep the vendor's one alert per card up to date: who is asking, and when they come. */
function tellVendor(t: Target): void {
  const rows = getDb()
    .prepare(
      `SELECT b.visit_day, b.visit_time, u.name AS name FROM bring_requests b JOIN users u ON u.id = b.user_id
       WHERE b.show_card_id = ? AND b.status IN ('waiting','coming') ORDER BY b.id DESC`,
    )
    .all(t.show_card_id) as { visit_day: string; visit_time: string; name: string }[];
  const topic = `bringask:${t.show_card_id}`;
  const href = `/my-shows/${t.show_slug}/pack`;
  if (!rows.length) return takeBack(t.vendor_id, topic, `Nobody is coming to see ${cardTitle(t)} at ${t.show_name} any more.`, href);
  const when = visitText(rows[0]);
  const who = rows.length === 1 ? rows[0].name : `${rows[0].name} and ${rows.length - 1} more`;
  tellLatest(t.vendor_id, topic, `${who} asked you to bring ${cardTitle(t)} to ${t.show_name}.${when ? ` ${rows[0].name} is coming ${when}.` : ""}`, href);
}

/**
 * Ask a vendor to bring a card that is listed as not at the show. Asking again changes your day and time and nothing else.
 * Refused for your own card, a card that is gone or already at the show, and a show that has ended.
 */
export function requestBring(userId: number, showCardId: number, visit: BringVisit = {}, at?: Clock): BringRequest {
  const db = getDb();
  const t = target(showCardId);
  if (!t) throw new NotFoundError("That card is not in a case");
  if (t.vendor_id === userId) throw new NotAllowedError("This is your own card");
  if (showPhase(t, at) === "past") throw new ValidationError("This show has ended");
  if (t.status === "sold" || t.status === "traded") throw new ValidationError("That card is no longer available");
  const day = visit.day ?? "";
  const time = visit.time ?? "";
  if (day && !visitDays(t, at).includes(day)) throw new ValidationError("Pick one of the show’s days");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new ValidationError("Pick a time from the list");
  const now = nowIso();
  const mine = getMyBring(userId, showCardId);
  if (mine) {
    db.prepare("UPDATE bring_requests SET visit_day = ?, visit_time = ?, updated_at = ? WHERE id = ?").run(day, time, now, mine.id);
  } else {
    if (t.location !== "off_site") throw new ValidationError("Good news: this card is already coming to the show");
    const open = db
      .prepare(
        `SELECT COUNT(*) AS n FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         WHERE b.user_id = ? AND sv.show_id = ? AND b.status IN ('waiting','coming')`,
      )
      .get(userId, t.show_id) as { n: number };
    if (open.n >= MAX_BRING_PER_SHOW) throw new ValidationError(`You already asked for ${MAX_BRING_PER_SHOW} cards at this show. Take one back first`);
    db.prepare(
      `INSERT INTO bring_requests (show_card_id, user_id, visit_day, visit_time, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (show_card_id, user_id) DO UPDATE SET visit_day = excluded.visit_day, visit_time = excluded.visit_time`,
    ).run(showCardId, userId, day, time, now, now);
  }
  tellVendor(t);
  return getMyBring(userId, showCardId)!;
}

/** "I can't make it after all." Yours only; nothing happens when you had not asked. */
export function withdrawBring(userId: number, showCardId: number): void {
  const gone = getDb().prepare("DELETE FROM bring_requests WHERE show_card_id = ? AND user_id = ?").run(showCardId, userId).changes;
  const t = gone ? target(showCardId) : undefined;
  if (t) tellVendor(t);
}

export function getMyBring(userId: number, showCardId: number): BringRequest | null {
  return (getDb().prepare("SELECT * FROM bring_requests WHERE show_card_id = ? AND user_id = ?").get(showCardId, userId) as BringRequest | undefined) ?? null;
}

/** Public: how many people want this card brought. Never who. People whose day has passed do not count. */
export function bringCount(showCardId: number, at?: Clock): number {
  const t = target(showCardId);
  if (!t) return 0;
  return (
    getDb()
      .prepare("SELECT COUNT(*) AS n FROM bring_requests WHERE show_card_id = ? AND status NOT IN ('gone','closed') AND (visit_day = '' OR visit_day >= ?)")
      .get(showCardId, showToday(t.timezone, at)) as { n: number }
  ).n;
}

/** What the card page needs: the public count, your own request, the days you can pick, and whether asking still makes sense. */
export function bringState(userId: number | null, showCardId: number, at?: Clock): { count: number; mine: BringRequest | null; days: string[]; open: boolean } | null {
  const t = target(showCardId);
  if (!t) return null;
  const today = showToday(t.timezone, at);
  const packedUp = getDb().prepare("SELECT 1 FROM pack_marks WHERE show_card_id = ? AND back_day = ?").get(showCardId, today) !== undefined;
  return {
    count: bringCount(showCardId, at),
    mine: userId === null ? null : getMyBring(userId, showCardId),
    days: visitDays(t, at),
    open: t.location === "off_site" && (t.status === "available" || t.status === "reserved") && showPhase(t, at) !== "past" && !packedUp && userId !== t.vendor_id,
  };
}

export type BringVisitor = BringRequest & { name: string };
/** Everyone still expected, per show card, soonest visit first. Data-layer use only: the caller must own the case. */
export function bringVisitors(showVendorId: number, today: string): Map<number, BringVisitor[]> {
  const rows = getDb()
    .prepare(
      `SELECT b.*, u.name AS name FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN users u ON u.id = b.user_id
       WHERE sc.show_vendor_id = ? AND b.status IN ('waiting','coming','staying')
       ORDER BY CASE b.visit_day WHEN '' THEN '9' ELSE b.visit_day END, CASE b.visit_time WHEN '' THEN '9' ELSE b.visit_time END, b.id`,
    )
    .all(showVendorId) as BringVisitor[];
  const out = new Map<number, BringVisitor[]>();
  for (const r of rows) if (stillComing(r, today)) out.set(r.show_card_id, [...(out.get(r.show_card_id) ?? []), r]);
  return out;
}

// ---- Answering ----

function answerText(t: Target, status: BringStatus, r: BringRequest): string {
  const card = cardTitle(t);
  const place = [t.vendor_name, t.booth && `booth ${t.booth}`].filter(Boolean).join(", ");
  const when = visitText(r);
  switch (status) {
    case "coming":
      return `It’s coming: ${card} will be at ${t.show_name} with ${place}. ${t.location === "behind_case" ? "Behind the case, ask to see it." : "On the floor."}${when ? ` You said ${when}.` : ""}`;
    case "staying":
      return `Staying home: ${t.vendor_name} is not bringing ${card} to ${t.show_name}. Message them if you still want to arrange a look.`;
    case "gone":
      return `${card} has been ${t.status === "traded" ? "traded" : "sold"}. You had asked ${t.vendor_name} to bring it to ${t.show_name}.`;
    default:
      return `${t.vendor_name} is deciding again whether to bring ${card} to ${t.show_name}. You will hear which it is.`;
  }
}

/**
 * Give everyone who asked for this card an answer, and an alert when it is a new one. Whoever got the card is left alone.
 * Nothing happens once the show is over. The caller has checked that the card is the vendor's.
 */
export function answerBring(showCardId: number, status: Exclude<BringStatus, "closed">, at?: Clock): void {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM bring_requests WHERE show_card_id = ? AND status <> 'closed'").all(showCardId) as BringRequest[];
  const t = rows.length ? target(showCardId) : undefined;
  if (!t || showPhase(t, at) === "past") return;
  const got = db.prepare("SELECT 1 FROM reservations WHERE show_card_id = ? AND requester_id = ? AND status = 'completed'");
  const href = `/shows/${t.show_slug}/cards/${showCardId}`;
  for (const r of rows) {
    // A changed place ("behind the case now") is worth correcting while the alert is unread, so `coming` is always told again.
    if (r.status === status && status !== "coming") continue;
    if (r.status !== status) db.prepare("UPDATE bring_requests SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), r.id);
    if (status === "gone" && got.get(showCardId, r.user_id)) continue;
    const topic = `bring:${r.id}`;
    const text = answerText(t, status, r);
    if (status === "waiting") takeBack(r.user_id, topic, text, href);
    else if (r.status !== status || lastTold(r.user_id, topic)?.read_at === null) tellLatest(r.user_id, topic, text, href);
  }
}

/**
 * Make the answers agree with where the cards are now. Called after any change of location or status, wherever it was made:
 * at the show = it's coming; sold or traded = gone; moved back off site after a yes = staying home.
 * A card that was off site all along stays unanswered: only the packing list says "leaving it home".
 */
export function settleBring(showCardIds: readonly number[]): void {
  const db = getDb();
  for (const part of chunks(cleanIds(showCardIds))) {
    const rows = db
      .prepare(
        `SELECT sc.id AS id, sc.location AS location, sc.status AS status, MAX(b.status = 'coming') AS promised, MAX(b.status = 'gone') AS was_gone FROM show_cards sc
         JOIN bring_requests b ON b.show_card_id = sc.id WHERE sc.id IN (${placeholders(part.length)}) GROUP BY sc.id`,
      )
      .all(...part) as { id: number; location: CardLocation; status: ShowCardStatus; promised: number; was_gone: number }[];
    for (const r of rows) {
      if (r.status === "sold" || r.status === "traded") answerBring(r.id, "gone");
      else if (r.location !== "off_site") answerBring(r.id, "coming");
      else if (r.promised) answerBring(r.id, "staying");
      else if (r.was_gone) answerBring(r.id, "waiting");
    }
  }
}

/** Show card ids in a vendor's case that anybody asked for. */
export function cardsAskedFor(vendorId: number, showId: number): number[] {
  return (
    getDb()
      .prepare(
        `SELECT DISTINCT sc.id AS id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id
         JOIN bring_requests b ON b.show_card_id = sc.id WHERE sv.user_id = ? AND sv.show_id = ?`,
      )
      .all(vendorId, showId) as { id: number }[]
  ).map((r) => r.id);
}

/** The entries are about to be deleted (taken out of the case, vendor left the show): whoever is waiting hears that first. */
export function endBring(showCardIds: readonly number[]): void {
  for (const id of cleanIds(showCardIds)) {
    const t = target(id);
    if (!t || showPhase(t) === "past") continue;
    const rows = getDb().prepare("SELECT * FROM bring_requests WHERE show_card_id = ? AND status IN ('waiting','coming')").all(id) as BringRequest[];
    for (const r of rows) tellLatest(r.user_id, `bring:${r.id}`, answerText(t, "staying", r), `/shows/${t.show_slug}/vendors/${t.show_vendor_id}`);
  }
}

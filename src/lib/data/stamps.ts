// Stamps: "I stood in front of that card". The proof is at the table. The vendor's phone shows a code for the card that
// changes every two minutes; it is worked out from a secret in the database, so nothing about it is stored or sent ahead.
//
// Somebody signed out who scans a good code gets a claim: a signed note, kept in their own browser, saying which card and
// when. It turns into a stamp once they have signed in. The code itself is never kept waiting.
import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { CaseEntry, Show } from "@/lib/types";
import { backAtTable } from "./away-end";
import { CASE_SELECT, getCaseEntry } from "./case";
import { asShown } from "./lent-settle";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { appSecret } from "./secrets";
import { getShow } from "./shows";
import { chunks, cleanIds, placeholders } from "./util";
import { seenOnWalk } from "./walk";

/** A code is shown for this long, and accepted for as long again, so one read off the screen just in time still works. */
export const STAMP_CODE_MS = 120_000;
export const STAMP_CODE_LENGTH = 6;
/** Nothing that reads like something else: no 0/O, 1/I/L, U/V. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
/** Codes older than this are only told apart from wrong ones, to be able to say so. */
const REMEMBERED_WINDOWS = 15;
/**
 * Wrong codes allowed before a wait. Somebody signed out shares the count with everyone else at that card (or show), so for
 * them it only changes the answer to a wrong code: a right one always works, or one script could close a table's stamps.
 * That leaves the odds. 29^6 is 595 million and two codes are good at a time, so 100 guesses a second at one card take about
 * 34 days to hit. Against all of a trail of 200 exhibits it is about four hours for one stamp of a card not of their choosing.
 */
const TRY_MS = 10 * 60_000;
export const MAX_WRONG_CODES = 8;
export const MAX_WRONG_CODES_SIGNED_OUT = 60;
/** How long a scan waits for its owner to sign in. */
export const CLAIM_MS = 24 * 3600_000;
export const MAX_CLAIMS = 20;
/** A card's visitors are counted in public from this many on. */
export const MIN_SEEN = 3;

const msOf = (at: Clock): number => {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isNaN(t) ? Date.now() : t;
};

const secret = () => appSecret("stamps");
const sign = (key: string, text: string): Buffer => createHmac("sha256", key).update(text).digest();

function codeAt(key: string, showCardId: number, window: number): string {
  // 48 bits is exact in a double, and far more than the code holds, so every character is as likely as the next.
  let n = sign(key, `code:${showCardId}:${window}`).readUIntBE(0, 6);
  let out = "";
  for (let i = 0; i < STAMP_CODE_LENGTH; i++) {
    out += ALPHABET[n % ALPHABET.length];
    n = Math.floor(n / ALPHABET.length);
  }
  return out;
}

// ---------------------------------------------------------------- at the table

/** Why no stamp can be had for this card right now, or null when one can. */
export function stampsClosed(e: Pick<CaseEntry, "intent" | "status" | "location">, show: Show, at: Clock = new Date()): string | null {
  if (e.intent !== "pc") return "Stamps are for personal collection cards";
  const phase = showPhase(show, at);
  if (phase === "upcoming") return "Stamps start when the show opens";
  if (phase === "past") return "This show is over, and so are its stamps";
  if (e.status === "sold" || e.status === "traded") return `This card has been ${e.status}`;
  if (e.location === "off_site") return "This card is listed as not at the show";
  return null;
}

export interface StampCode {
  code: string;
  /** Until the next one is shown. */
  left_ms: number;
  seen: SeenCount;
}
/** What the vendor holds up. Theirs only. Throws ValidationError when there are no stamps to give (see stampsClosed). */
export function stampCode(userId: number, showCardId: number, at: Clock = new Date()): StampCode {
  const e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not in a case");
  if (e.vendor_id !== userId) throw new NotAllowedError("That card belongs to someone else");
  const closed = stampsClosed(e, getShow(e.show_id)!, at);
  if (closed) throw new ValidationError(closed);
  const now = msOf(at);
  return {
    code: codeAt(secret(), showCardId, Math.floor(now / STAMP_CODE_MS)),
    left_ms: STAMP_CODE_MS - (now % STAMP_CODE_MS),
    seen: seenCounts([e.id], e.show_id).get(e.id) ?? { total: 0, here: 0 },
  };
}

// ---------------------------------------------------------------- reading a code

/** One card (a scan, or the box on its page), or any exhibit at a show (the box on the trail). */
export type StampTarget = { showCardId: number } | { showId: number };
export type StampRefusal = "old" | "wrong" | "wait" | "closed" | "own";
export type StampResult =
  | { ok: true; show_card_id: number; /** False: they had this one already. */ fresh: boolean }
  | { ok: false; why: StampRefusal; message: string };
export type ClaimResult = { ok: true; show_card_id: number; claim: string } | Extract<StampResult, { ok: false }>;

const no = (why: StampRefusal, message: string): Extract<StampResult, { ok: false }> => ({ ok: false, why, message });

function tooMany(bucket: string, limit: number, now: number): boolean {
  const row = getDb().prepare("SELECT since, wrong FROM stamp_tries WHERE bucket = ?").get(bucket) as { since: number; wrong: number } | undefined;
  return Boolean(row && now - row.since < TRY_MS && row.wrong >= limit);
}
function countWrong(bucket: string, now: number): void {
  const db = getDb();
  db.prepare("DELETE FROM stamp_tries WHERE since <= ?").run(now - TRY_MS);
  db.prepare("INSERT INTO stamp_tries (bucket, since, wrong) VALUES (?, ?, 1) ON CONFLICT (bucket) DO UPDATE SET wrong = wrong + 1").run(bucket, now);
}

/** The card a code is good for right now. `userId` null: signed out. */
function readCode(userId: number | null, target: StampTarget, raw: string, at: Clock): { ok: true; entry: CaseEntry } | Extract<StampResult, { ok: false }> {
  const one = "showCardId" in target ? getCaseEntry(target.showCardId) : null;
  const show = getShow("showId" in target ? target.showId : one?.show_id ?? 0);
  if (!show || ("showCardId" in target && !one)) return no("closed", "That card is no longer in a case");
  if (one) {
    const closed = stampsClosed(one, show, at);
    if (closed) return no("closed", closed);
  } else if (showPhase(show, at) !== "live") {
    return no("closed", showPhase(show, at) === "past" ? "This show is over, and so are its stamps" : "Stamps start when the show opens");
  }
  const now = msOf(at);
  const bucket = userId === null ? (one ? `card:${one.show_card_id}` : `show:${show.id}`) : `user:${userId}`;
  const spent = tooMany(bucket, userId === null ? MAX_WRONG_CODES_SIGNED_OUT : MAX_WRONG_CODES, now);
  if (spent && userId !== null) return no("wait", "That was a lot of wrong codes. Try again in ten minutes.");
  const code = String(raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const cards = one
    ? [one]
    : (getDb()
        .prepare(`${CASE_SELECT} WHERE sv.show_id = ? AND sv.removed_at = '' AND c.intent = 'pc' AND sc.status IN ('available','reserved') AND sc.location <> 'off_site' ORDER BY sc.id`)
        .all(show.id) as CaseEntry[]).map(asShown);
  if (code.length === STAMP_CODE_LENGTH) {
    const key = secret();
    const window = Math.floor(now / STAMP_CODE_MS);
    const good = (back: number) => cards.find((c) => codeAt(key, c.show_card_id, window - back) === code);
    const entry = good(0) ?? good(1);
    if (entry) {
      // The code was on the vendor's own screen, so they were at the table no earlier than when it came up.
      backAtTable(entry.show_card_id, new Date((window - (good(0) ? 0 : 1)) * STAMP_CODE_MS));
      return { ok: true, entry };
    }
    // An honest late reader is told what happened, and it does not count against them.
    for (let back = 2; back <= REMEMBERED_WINDOWS; back++) if (good(back)) return no("old", "That code has changed since. Ask to see the new one.");
  }
  if (spent) return no("wait", "That is not the code, and there have been a lot of wrong ones here just now. Sign in and type it again, or ask to see their screen.");
  countWrong(bucket, now);
  return no("wrong", one ? "That is not this card’s code. Check it against their screen." : "No card here has that code right now. Check it against their screen.");
}

/** Signed in, with a code: the stamp is theirs. */
export function stampWithCode(userId: number, target: StampTarget, raw: string, at: Clock = new Date()): StampResult {
  const read = readCode(userId, target, raw, at);
  if (!read.ok) return read;
  if (read.entry.vendor_id === userId) return no("own", "This one is yours. Stamps are for the people who come to see it.");
  return { ok: true, show_card_id: read.entry.show_card_id, fresh: keep(userId, read.entry, msOf(at), at) };
}

/** Signed out, with a code: a claim to keep in their browser until they have signed in. */
export function claimWithCode(target: StampTarget, raw: string, at: Clock = new Date()): ClaimResult {
  const read = readCode(null, target, raw, at);
  if (!read.ok) return read;
  const note = `${read.entry.show_card_id}-${Math.floor(msOf(at) / 1000).toString(36)}`;
  return { ok: true, show_card_id: read.entry.show_card_id, claim: `${note}-${claimMac(note)}` };
}
const claimMac = (note: string) => sign(secret(), `claim:${note}`).toString("hex").slice(0, 32);

export interface Claim { show_card_id: number; seen_ms: number }
/** Null when it was not signed here, or is too old. */
export function readClaim(claim: string, at: Clock = new Date()): Claim | null {
  const m = /^(\d{1,15})-([0-9a-z]{1,10})-([0-9a-f]{32})$/.exec(claim);
  if (!m) return null;
  if (!timingSafeEqual(Buffer.from(claimMac(`${m[1]}-${m[2]}`)), Buffer.from(m[3]))) return null;
  const seen_ms = parseInt(m[2], 36) * 1000;
  return msOf(at) - seen_ms <= CLAIM_MS ? { show_card_id: Number(m[1]), seen_ms } : null;
}

/** After signing in: every good claim becomes a stamp dated when it was scanned. Returns the show cards newly stamped. */
export function redeemClaims(userId: number, claims: readonly string[], at: Clock = new Date()): number[] {
  const out: number[] = [];
  for (const text of claims.slice(0, MAX_CLAIMS)) {
    const claim = readClaim(text, at);
    const entry = claim && getCaseEntry(claim.show_card_id);
    // The show may have closed since: what counts is that it was open when they stood there.
    if (entry && entry.vendor_id !== userId && keep(userId, entry, claim.seen_ms, at)) out.push(entry.show_card_id);
  }
  return out;
}

function keep(userId: number, e: CaseEntry, seenMs: number, at: Clock): boolean {
  const fresh =
    getDb()
      .prepare(
        `INSERT INTO stamps (user_id, show_id, card_id, vendor_id, seen_at, show_name, vendor_name, booth, name, category, set_name, card_number, year, variant, condition, grader, grade)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, show_id, card_id) DO NOTHING`,
      )
      .run(
        userId, e.show_id, e.id, e.vendor_id, new Date(seenMs).toISOString(), getShow(e.show_id)!.name, e.vendor_name, e.booth,
        e.name, e.category, e.set_name, e.card_number, e.year, e.variant, e.condition, e.grader, e.grade,
      ).changes > 0;
  // They are standing at that booth with the card in front of them, so their walk knows it too.
  if (fresh) seenOnWalk(userId, e.show_card_id, at);
  return fresh;
}

// ---------------------------------------------------------------- the person's own stamps

export interface Stamp {
  id: number; show_id: number | null; card_id: number | null; seen_at: string; show_name: string; vendor_name: string; booth: string;
  name: string; category: string; set_name: string; card_number: string; year: number | null; variant: string; condition: string;
  grader: string; grade: string;
  /** Where the card and the show are now. Null when they are gone. */
  show_slug: string | null; show_card_id: number | null; timezone: string | null; starts_on: string | null; ends_on: string | null;
}
const STAMP_SELECT = `
  SELECT st.id, st.show_id, st.card_id, st.seen_at, st.show_name, st.vendor_name, st.booth, st.name, st.category, st.set_name, st.card_number,
         st.year, st.variant, st.condition, st.grader, st.grade, s.slug AS show_slug, s.timezone AS timezone, s.starts_on AS starts_on, s.ends_on AS ends_on,
         (SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id
          WHERE sc.card_id = st.card_id AND sv.show_id = st.show_id LIMIT 1) AS show_card_id
  FROM stamps st LEFT JOIN shows s ON s.id = st.show_id`;

/** Yours only, in the order you collected them. */
export function myStampsAt(userId: number, showId: number): Stamp[] {
  return getDb().prepare(`${STAMP_SELECT} WHERE st.user_id = ? AND st.show_id = ? ORDER BY st.seen_at, st.id`).all(userId, showId) as Stamp[];
}

/** "Seen in person": every card you ever stood in front of, newest first. Yours only: nobody else can read this list. */
export function seenInPerson(userId: number): Stamp[] {
  return getDb().prepare(`${STAMP_SELECT} WHERE st.user_id = ? ORDER BY st.seen_at DESC, st.id DESC LIMIT 2000`).all(userId) as Stamp[];
}

/** Card ids. */
export function stampedCardIds(userId: number, showId: number): number[] {
  return (getDb().prepare("SELECT card_id FROM stamps WHERE user_id = ? AND show_id = ? AND card_id IS NOT NULL").all(userId, showId) as { card_id: number }[]).map((r) => r.card_id);
}

// ---------------------------------------------------------------- counts

/** People, not visits. `here`: at the show asked about. */
export interface SeenCount { total: number; here: number }

/** Exact figures, for the card's owner. In public use seenLine. */
export function seenCounts(cardIds: readonly number[], showId: number): Map<number, SeenCount> {
  const out = new Map<number, SeenCount>();
  for (const ids of chunks(cleanIds(cardIds))) {
    const rows = getDb()
      .prepare(
        `SELECT card_id, COUNT(DISTINCT user_id) AS total, COUNT(DISTINCT CASE WHEN show_id = ? THEN user_id END) AS here
         FROM stamps WHERE card_id IN (${placeholders(ids.length)}) GROUP BY card_id`,
      )
      .all(showId, ...ids) as (SeenCount & { card_id: number })[];
    for (const r of rows) out.set(r.card_id, { total: r.total, here: r.here });
  }
  return out;
}

/** "23 people have seen this in person, 6 at this show", or null while there are too few to say so in public. */
export function seenLine({ total, here }: SeenCount): string | null {
  if (total < MIN_SEEN) return null;
  const people = `${total.toLocaleString("en-US")} people have seen this in person`;
  if (here === total) return `${people}, all at this show`;
  return here >= MIN_SEEN ? `${people}, ${here.toLocaleString("en-US")} at this show` : people;
}

/** What a vendor's personal collection did for the room at one show. */
export interface TrailThanks { people: number; stamps: number; top: { name: string; people: number } | null }
export function trailThanks(userId: number, showId: number): TrailThanks {
  const db = getDb();
  const all = db.prepare("SELECT COUNT(DISTINCT user_id) AS people, COUNT(*) AS stamps FROM stamps WHERE vendor_id = ? AND show_id = ?").get(userId, showId) as {
    people: number; stamps: number;
  };
  const cards = db
    .prepare("SELECT name, COUNT(*) AS people FROM stamps WHERE vendor_id = ? AND show_id = ? GROUP BY card_id, name ORDER BY people DESC, name LIMIT 2")
    .all(userId, showId) as { name: string; people: number }[];
  // Only one that stands out: a tie says nothing.
  const top = cards.length > 1 && cards[0].people > cards[1].people ? cards[0] : null;
  return { ...all, top };
}
/** One line for the end of the show. Null when nobody came by. */
export function thanksLine({ people, stamps, top }: TrailThanks): string | null {
  if (!people) return null;
  const who = people === 1 ? "One person" : `${people.toLocaleString("en-US")} people`;
  const what = stamps === 1 ? "a card you were never going to sell" : "cards you were never going to sell";
  const most = top && people > 1 ? ` ${top.people === people ? "Every one of them" : top.people.toLocaleString("en-US")} stood in front of the ${top.name}.` : "";
  return `${who} came to your table to see ${what}.${most} Thank you for bringing ${stamps === 1 ? "it" : "them"}.`;
}

export interface StampTotals { stamps: number; people: number; cards: number }
/** Organizer only. */
export function stampTotals(userId: number, showId: number): StampTotals {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can see this");
  return getDb()
    .prepare("SELECT COUNT(*) AS stamps, COUNT(DISTINCT user_id) AS people, COUNT(DISTINCT card_id) AS cards FROM stamps WHERE show_id = ?")
    .get(showId) as StampTotals;
}

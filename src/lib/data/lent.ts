// "Give my cards to a vendor for the day": somebody without a table gives a vendor some of their cards for the day, and both have the same short record.
//
// WHOSE CARD IT IS never changes. There is one row in `cards`, the owner's, and the vendor's case has an entry (show_cards) that points at it.
// show_cards.lent names the record (lent_cards), for as long as the entry is there. So a sale, a passport and a hand-over are the owner's by
// themselves, two cards with one name are two entries, and an entry with `lent` never counts as the vendor's own.
//
// NOTHING COUNTS BEFORE BOTH HAVE SAID YES with the cards in hand. The owner picks cards and shows a code. It works once, for a few minutes, for a
// vendor with a table at this show. The vendor sees the cards, with the end of the cert number to compare, but not whose they are, ticks what they
// hold and says yes to that. The owner reads which table that is, and says the last yes to exactly those cards. Only then is there a record.
//
// WHILE IT IS THERE it is a card in that case like the others: search, holds, messages and "sold" are the vendor's, who is at the table.
// - The public reads "Shown for a collector". Not whose, not the cert number, not a note or a story (asShown in ./lent-settle).
// - The vendor cannot do with it what takes an owner: no lot, no trade offer, no three-way trade, no last call, no covered label, no box to pack.
//   Somebody else's card leaves their case by going back, and a table with one in it cannot be taken away.
// - The owner's row stays as it was when both said yes: not deleted, not renamed, not counted anew, not by an import either, and not promised to
//   anybody else. For sale or trade can change, and the vendor hears it; not under a hold somebody was promised.
// - However many there are of a card, one goes into a case, and into one case at a time. Not at a show where the owner's own case has it.
//
// GOING BACK. The owner can ask for it at any time. That only asks: the card is at the table, and the vendor is told so. Whose card it is, whose word
// counts: once the owner says that they have it in their hand, the entry goes, the card is theirs to trade, and the vendor hears it. Only somebody's
// hold keeps it there: then it goes when the vendor says so too, when the hold ends (closeSaid in ./lent-settle), or when the show is over, and the
// page says so. The vendor's word alone never closes it. When only one has said something the page says what, and when, and nothing else.
//
// SOLD. The vendor marks it, the owner hears it at once, and it is the owner's card that goes to the buyer (./handover: desk_id).
//
// NO MONEY. What the owner wants for it and what the vendor gets is agreed in person. There is no field for it, and this is no contract.
//
// HOW LONG. A closed record goes two months after the show. An open one stays: somebody still has to say something.
import { randomInt } from "node:crypto";
import { CARD_BOOTH } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { nowIso, cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import { isNoBooth } from "@/lib/floormap";
import { clockText } from "@/lib/clock";
import type { LentLine } from "@/lib/lent/words";
import { TICK_OFF } from "@/lib/tables/none";
import type { Card, Show } from "@/lib/types";
import { assertOwnsCards } from "./cards";
import { nextEntry } from "./case-out";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { HANDED } from "./handed";
import { endLent, lentHref, lentLocked, lentNow, lentWhere, sweepLent, tableWords, waitsForHold, type LentFull } from "./lent-settle";
import { marketValues, type MarketValue } from "./market";
import { settleLoops } from "./loop-settle";
import { getOrCreateThread } from "./messages";
import { cardsAfterAll } from "./no-cards";
import { stir } from "./news";
import { notify } from "./notifications";
import { offersOpen } from "./offered";
import { ringCollect } from "./ring";
import { touchShown } from "./shown";
import { getShow } from "./shows";
import { assertActive, closedTo, isGoneAccount, whyApart } from "./standing";
import { unavailableCollectionCards } from "./trades";
import { assertTries, countTry } from "./tries";
import { cleanIds, tx } from "./util";
import { getRegistration } from "./vendors";
import { minuteAt } from "./walk";
import { alertWants } from "./want-match";

const MINUTE = 60_000;
/** How long the code works. */
export const LENT_CODE_MIN = 10;
/** How long the two have once it was used: to look at every card and say yes. */
const LOOK_MIN = 30;
/** Cards at a time. */
export const MAX_LENT = 20;
/** Cards of others in one case. A table that is mostly somebody else's is a consignment shop, and needs more than this. */
const MAX_IN_CASE = 60;
const MAX_WRONG = 10;
/** Nothing that reads like something else, as on a handover. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
const CODE_LENGTH = 6;
/** The same words whether a code is wrong, used, old, for another show, or of somebody they are apart from. */
export const LENT_CODE_OFF = "That code does not work. Ask them to show you a new one";
const OVER = "This was closed or has run out. Start again with a new code";

interface OfferRow { id: number; owner_id: number; show_id: number; cards: string; code: string; until: number; show_vendor_id: number | null; got: string; v: number }
const ms = (at: Clock): number => (at instanceof Date ? at.getTime() : Date.parse(at));
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).run(...params);
const idsOf = (json: string) => JSON.parse(json) as number[];
const offerOf = (ownerId: number, showId: number, now: number) => one<OfferRow>("SELECT * FROM lent_offers WHERE owner_id = ? AND show_id = ? AND until > ? AND (code <> '' OR show_vendor_id IS NOT NULL)", ownerId, showId, now);

function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (!offersOpen(show, at)) throw new ValidationError(showPhase(show, at) === "past" ? "This show is over" : "You can do this on the days of the show, and on the day before");
  return show;
}
/** Why a card of theirs cannot go into somebody's case, by card. `at` this show. */
function busy(ownerId: number, showId: number, cardIds: readonly number[]): Map<number, string> {
  const ids = JSON.stringify(cardIds), out = new Map<number, string>(), add = (why: string, sql: string, ...params: (string | number)[]) => {
    for (const r of getDb().prepare(sql).all(...params) as { id: number }[]) if (!out.has(r.id)) out.set(r.id, why);
  };
  for (const [id, why] of unavailableCollectionCards(cardIds)) out.set(id, why);
  // Sold from somebody's case, and still waiting for its buyer.
  for (const [id, r] of lentLocked(ownerId, cardIds)) if (!out.has(id)) out.set(id, r.state === "in" ? "is in somebody else’s case right now" : `was ${r.state} from somebody else’s case`);
  add("is in your own case at this show", "SELECT sc.card_id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND sv.show_id = ? AND sc.card_id IN (SELECT value FROM json_each(?))", ownerId, showId, ids);
  // However many there are of it: the deal is about one of them, and nobody can say which.
  add("is promised in a trade", "SELECT DISTINCT tc.card_id AS id FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE t.status = 'accepted' AND tc.side = 'attendee' AND tc.card_id IN (SELECT value FROM json_each(?))", ids);
  add("is promised in a three-way trade", "SELECT DISTINCT g.card_id AS id FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE l.status = 'agreed' AND g.card_id IN (SELECT value FROM json_each(?))", ids);
  add("has a notice that says it is missing", "SELECT card_id AS id FROM missing_slabs WHERE owner_id = ? AND status IN ('open','paused') AND card_id IN (SELECT value FROM json_each(?))", ownerId, ids);
  add("is not in your cards any more", "SELECT id FROM cards WHERE quantity < 1 AND id IN (SELECT value FROM json_each(?))", ids);
  return out;
}
function assertFree(ownerId: number, showId: number, cardIds: readonly number[]): Card[] {
  const why = busy(ownerId, showId, cardIds), cards = getDb().prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name COLLATE NOCASE, id").all(JSON.stringify(cardIds)) as Card[];
  for (const c of cards) if (why.has(c.id)) throw new ValidationError(`${c.name} ${why.get(c.id)}`);
  return cards;
}

// ---------------------------------------------------------------- putting it in

/** Owner: these cards, and a code for the vendor who is going to take them. Starting again drops what was there before. */
export function offerLent(userId: number, showId: number, cardIds: readonly number[], at: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, at);
  const ids = assertOwnsCards(userId, cardIds), now = ms(at);
  if (!ids.length) throw new ValidationError("Tick the cards you want to put in their case");
  if (ids.length > MAX_LENT) throw new ValidationError(`${MAX_LENT} cards at a time is the most`);
  assertFree(userId, showId, ids);
  tx(() => {
    run("DELETE FROM lent_offers WHERE owner_id = ? OR until <= ?", userId, now);
    let code = "";
    do code = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""); while (one("SELECT 1 FROM lent_offers WHERE code = ?", code));
    run("INSERT INTO lent_offers (owner_id, show_id, cards, code, until) VALUES (?, ?, ?, ?, ?)", userId, showId, JSON.stringify(ids), code, now + LENT_CODE_MIN * MINUTE);
  });
}

/** "Waits for your yes", under the bell. */
const askKey = (offerId: number) => `lent:asks:${offerId}`;
const dropAsk = (ownerId: number, offerId: number) => { if (run("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?", ownerId, askKey(offerId)).changes) stir(ownerId); };

/** Either of the two: not after all. Nothing has happened, so nothing is said. */
export function dropLent(userId: number, offerId: number): void {
  const o = one<{ owner_id: number }>("SELECT owner_id FROM lent_offers WHERE id = ?", offerId);
  if (run("DELETE FROM lent_offers WHERE id = ? AND (owner_id = ? OR show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?))", offerId, userId, userId).changes && o) dropAsk(o.owner_id, offerId);
}

/** A table that is open, of this person. */
function tableOf(userId: number, showId: number) {
  const reg = getRegistration(userId, showId);
  if (!reg || reg.removed_at) throw new NotAllowedError("You need a table at this show to take cards into your case");
  return reg;
}

/** Vendor: the code. It works for the first who uses it, and only shows them the cards. */
export function openLent(userId: number, showId: number, raw: string, at: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, at);
  const now = ms(at), bucket = `lent:${userId}`, code = String(raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 20);
  assertTries(bucket, MAX_WRONG, "That was a lot of wrong codes", now);
  if (!code) throw new ValidationError("Type the code that is on their phone");
  const o = one<OfferRow>("SELECT * FROM lent_offers WHERE code = ? AND code <> ''", code);
  if (o?.owner_id === userId) throw new ValidationError("This is your own code. The vendor scans or types it on their phone");
  const reg = tableOf(userId, showId);
  if (!o || o.show_id !== showId || o.until <= now || closedTo(userId).has(o.owner_id) || closedTo(o.owner_id).has(userId)) {
    countTry(bucket, now);
    throw new ValidationError(LENT_CODE_OFF);
  }
  // The code goes with this: whoever comes second with it finds nothing.
  run("UPDATE lent_offers SET show_vendor_id = ?, code = '', until = ?, v = v + 1 WHERE id = ? AND code = ?", reg.id, now + LOOK_MIN * MINUTE, o.id, code);
}

/** Vendor: "I have these in my hand". What is not ticked stays with whoever brought it. Again, with other ticks, asks the owner again. */
export function gotLent(userId: number, offerId: number, cardIds: readonly number[], at: Clock = new Date()): void {
  assertActive(userId);
  const o = one<OfferRow & { vendor: number }>("SELECT o.*, sv.user_id AS vendor FROM lent_offers o JOIN show_vendors sv ON sv.id = o.show_vendor_id WHERE o.id = ?", offerId);
  if (!o || o.vendor !== userId || o.until <= ms(at)) throw new ValidationError(OVER);
  tableOf(userId, o.show_id);
  const offered = new Set(idsOf(o.cards)), ids = cleanIds(cardIds).filter((id) => offered.has(id)), got = JSON.stringify(ids);
  if (!ids.length) throw new ValidationError("Tick the cards you have in your hand");
  const inCase = one<{ n: number }>("SELECT COUNT(*) AS n FROM show_cards WHERE show_vendor_id = ? AND lent > 0 AND status IN ('available','reserved')", o.show_vendor_id!)!.n;
  if (inCase + ids.length > MAX_IN_CASE) throw new ValidationError(`${MAX_IN_CASE} cards of other people in one case is the most`);
  if (got === o.got) return;
  run("UPDATE lent_offers SET got = ?, v = v + 1 WHERE id = ?", got, o.id);
  // They may be looking at another page. Said anew when the ticks change, and gone with the answer.
  const what = ids.length === 1 ? one<{ name: string }>("SELECT name FROM cards WHERE id = ?", ids[0])!.name : `${ids.length} cards`, show = getShow(o.show_id)!;
  dropAsk(o.owner_id, o.id);
  notify(o.owner_id, { kind: "lent", dedupeKey: askKey(o.id), href: `/shows/${show.slug}/lent`, text: `${nameOf(userId)} waits for your yes: they have your ${what} in their hand, for their case at ${show.name}.` });
}

/**
 * Owner: the last yes, to the cards that were ticked and to this table. `v`: what was on the screen. If anything has moved since, nothing happens.
 * Now there is a record, and the cards are in the case.
 */
export function lendCards(userId: number, offerId: number, v: number, at: Clock = new Date()): void {
  assertActive(userId);
  const o = one<OfferRow>("SELECT * FROM lent_offers WHERE id = ? AND owner_id = ?", offerId, userId), now = ms(at);
  if (!o || o.show_vendor_id === null || o.until <= now) {
    // Tapped twice, or the answer to the first tap was lost on the way.
    if (!o && one("SELECT 1 FROM lent_cards WHERE owner_id = ? AND at > ?", userId, new Date(now - 2 * MINUTE).toISOString())) return;
    throw new ValidationError(OVER);
  }
  const ids = idsOf(o.got), show = openShow(o.show_id, at);
  if (o.v !== v || !ids.length) throw new ValidationError("The vendor has just changed which cards they have. Look at the list again");
  const reg = one<{ id: number; user_id: number; booth: string; vendor: string; removed_at: string }>("SELECT sv.id, sv.user_id, sv.booth, sv.removed_at, u.name AS vendor FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?", o.show_vendor_id);
  if (!reg || reg.removed_at || whyApart(userId, reg.user_id)) throw new ValidationError(OVER);
  assertOwnsCards(userId, ids);
  const when = new Date(now).toISOString();
  let tickOff = false;
  const cards = tx(() => {
    const cards = assertFree(userId, show.id, ids), db = getDb();
    const lend = db.prepare("INSERT INTO lent_cards (show_id, owner_id, vendor_id, card_id, title, booth, at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const put = db.prepare("INSERT INTO show_cards (id, show_vendor_id, card_id, location, added_at, updated_at, lent) VALUES (?, ?, ?, 'on_floor', ?, ?, ?)");
    const here = db.prepare("SELECT 1 FROM show_cards WHERE show_vendor_id = ? AND card_id = ?");
    for (const c of cards) {
      // One of several, and the one before it was sold here.
      if (here.get(reg.id, c.id)) throw new ValidationError(`${c.name} was in this case before and has been sold from it. Another one of it can go into another table’s case`);
      const lent = Number(lend.run(show.id, userId, reg.user_id, c.id, cardTitle(c).slice(0, 160), reg.booth, when).lastInsertRowid);
      const entry = Number(put.run(nextEntry(), reg.id, c.id, nowIso(), nowIso(), lent).lastInsertRowid);
      run("UPDATE lent_cards SET show_card_id = ? WHERE id = ?", entry, lent);
      // They had said they would trade it here themselves.
      run("DELETE FROM loop_offers WHERE card_id = ? AND user_id = ?", c.id, userId);
      touchShown(c.id);
    }
    run("DELETE FROM lent_offers WHERE id = ?", o.id);
    dropAsk(userId, o.id);
    tickOff = cardsAfterAll(reg.id);
    settleLoops(cards.map((c) => c.id));
    return cards;
  });
  notify(reg.user_id, {
    kind: "lent", dedupeKey: `lent:offer:${o.id}`, href: `/shows/${show.slug}/lent`,
    text: `${nameOf(userId)} said yes: ${cards.length === 1 ? cardTitle(cards[0]) : `${cards.length} cards`} ${cards.length === 1 ? "is" : "are"} in your case at ${show.name} now, and ${cards.length === 1 ? "is" : "are"} not yours.${tickOff ? ` ${TICK_OFF}` : ""}`,
  });
  alertWants(reg.id, cards.map((c) => c.id), at);
  ringCollect(userId, show.id);
}
const nameOf = (id: number) => one<{ name: string }>("SELECT name FROM users WHERE id = ?", id)!.name;

// ---------------------------------------------------------------- and back

const mine = (userId: number, id: number): LentFull => {
  const [r] = lentWhere("l.id = ?", id);
  if (!r || (r.owner_id !== userId && r.vendor_id !== userId)) throw new NotFoundError("That card is not on your list any more");
  return r;
};

/** Owner: "I would like it back". It stays where it is until they say that they have it. */
export function askLent(userId: number, id: number, at: Clock = new Date()): void {
  const r = mine(userId, id);
  if (r.owner_id !== userId) throw new NotAllowedError("Only its owner can ask for it");
  if (r.state !== "in" || r.asked_at || r.owner_at || r.vendor_at) return;
  run("UPDATE lent_cards SET asked_at = ? WHERE id = ?", new Date(ms(at)).toISOString(), r.id);
  notify(r.vendor_id, {
    kind: "lent", dedupeKey: `lent:${r.id}:asked`, href: lentHref(r),
    text: `${r.owner_name} would like ${r.title} back. It is in your case at ${r.show_name}.${r.status === "reserved" ? " Somebody has it on hold: they hear it when the card goes." : ""}`,
  });
}

/** Whether one of them can close it without the other. */
function alone(r: LentFull, userId: number, at: Clock): boolean {
  const other = userId === r.owner_id ? r.vendor_id : r.owner_id;
  return isGoneAccount(other) || (userId === r.owner_id && showToday(r.timezone, at) > r.ends_on);
}
/**
 * "It is back": the owner has it in their hand again, or the vendor has given it to them. `yes` false takes one's own word back while the other
 * has not said theirs. With both it is out of the case, and whoever had it on hold hears that.
 */
export function returnLent(userId: number, id: number, yes: boolean, at: Clock = new Date()): void {
  tx(() => {
    const r = mine(userId, id), owner = r.owner_id === userId, when = new Date(ms(at)).toISOString(), [my, their] = owner ? [r.owner_at, r.vendor_at] : [r.vendor_at, r.owner_at];
    if (r.state === "back") return;
    if (r.state !== "in") throw new ValidationError(`It was marked ${r.state}. ${owner ? "If that is a mistake, ask the vendor to put it right" : "Put that right in My case first"}`);
    if (Boolean(my) === yes) return;
    run(`UPDATE lent_cards SET ${owner ? "owner_at" : "vendor_at"} = ?, no_at = '' WHERE id = ?`, yes ? when : "", r.id);
    if (!yes) return;
    if (their || alone(r, userId, at) || (owner && !waitsForHold(r, at))) {
      const held = r.status === "reserved";
      endLent(r, when);
      if (r.card_id !== null) settleLoops([r.card_id]);
      // Whoever said it first is not looking at this page any more.
      const [to, text] = owner ? [r.vendor_id, `${r.owner_name} has ${r.title} back. It is out of your case at ${r.show_name}.`] : [r.owner_id, `${r.title} is out of ${r.vendor_name}’s case at ${r.show_name}, and back with you.`];
      notify(to, { kind: "lent", dedupeKey: `lent:${r.id}:back`, href: lentHref(r), text: `${text}${held ? " Somebody had it on hold, and has been told." : ""}` });
    } else notify(owner ? r.vendor_id : r.owner_id, {
      kind: "lent", dedupeKey: `lent:${r.id}:${owner ? "owner" : "vendor"}:${when}`, href: lentHref(r),
      text: owner ? `${r.owner_name} says that they have ${r.title} back. Somebody has it on hold in your case. Say so too, or end the hold, and it goes out of your case.` : `${r.vendor_name} says that they gave ${r.title} back to you. Do you have it? Say so, and it goes out of their case.`,
    });
  });
}

/** "No, I don't": the other one says that it has changed hands, and it has not. Nothing moves; both read what each of them said, and when. */
export function denyLent(userId: number, id: number, at: Clock = new Date()): void {
  const r = mine(userId, id), owner = r.owner_id === userId, when = new Date(ms(at)).toISOString();
  if (r.state !== "in" || r.no_at || (owner ? r.owner_at || !r.vendor_at : r.vendor_at || !r.owner_at)) return;
  run("UPDATE lent_cards SET no_at = ? WHERE id = ?", when, r.id);
  notify(owner ? r.vendor_id : r.owner_id, {
    kind: "lent", dedupeKey: `lent:${r.id}:no:${when}`, href: lentHref(r),
    text: owner ? `${r.owner_name} says that they do not have ${r.title} back. It stays in your case until they say that they do.` : `${r.vendor_name} says that ${r.title} is still in their case, on hold for somebody. It stays there until the hold ends or you both say so.`,
  });
}

/** The conversation between the two, about this card for as long as it is in the case. Either of them can open it: they have both said yes to the other. */
export function lentThread(userId: number, id: number): number {
  assertActive(userId);
  const r = mine(userId, id), at = r.show_card_id !== null && r.table_id !== null ? { showCardId: r.show_card_id } : { showId: r.show_id };
  if (isGoneAccount(userId === r.owner_id ? r.vendor_id : r.owner_id)) throw new ValidationError("That account is gone");
  return getOrCreateThread(r.owner_id, r.vendor_id, { ...at, wordless: true }).id;
}

// ---------------------------------------------------------------- the page

/** A card as both can compare it with the one in their hand. */
export interface LentCard extends Pick<Card, "id" | "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url" | "intent"> {
  /** "0417": the end of the cert number. The whole of it is for later. "" when there is none. */
  cert: string; value: MarketValue | null; got: boolean;
}
export interface LentOffer {
  id: number; v: number;
  /** "" once a vendor has used it. */
  code: string; minutes: number;
  /** Owner: whose table took it up, and where. Null while the code is showing. */
  table: { vendor: string; booth: string } | null;
  /** The vendor has said yes to the ones with `got`. */
  ticked: boolean;
  cards: LentCard[];
}
export interface LentPage {
  /** New ones can start: the day before the show, and while it is on. */
  open: boolean;
  offer: LentOffer | null;
  /** Mine, in somebody's case. */
  mine: LentLine[];
  /** Null without a table here. `offers`: whoever stands at it now. */
  desk: { booth: string; offers: LentOffer[]; lines: LentLine[] } | null;
}

function offerView(o: OfferRow, now: number, forVendor: boolean): LentOffer {
  const ids = idsOf(o.cards), got = new Set(idsOf(o.got)), rows = getDb().prepare(`SELECT * FROM cards c WHERE id IN (SELECT value FROM json_each(?)) AND owner_id = ? AND NOT ${HANDED("c")} ORDER BY name COLLATE NOCASE, id`).all(JSON.stringify(ids), o.owner_id) as Card[];
  const values = marketValues(rows.map((c) => c.id));
  const table = !forVendor && o.show_vendor_id !== null ? one<{ vendor: string; booth: string }>("SELECT u.name AS vendor, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?", o.show_vendor_id) ?? null : null;
  return {
    id: o.id, v: o.v, code: forVendor ? "" : o.code, minutes: Math.max(1, Math.ceil((o.until - now) / MINUTE)), table, ticked: got.size > 0,
    cards: rows.map((c) => ({
      id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url, intent: c.intent,
      cert: c.cert_number.trim().slice(-4), value: values[c.id] ?? null, got: got.has(c.id),
    })),
  };
}
function lineOf(r: LentFull, userId: number, at: Clock): LentLine {
  const mine = r.owner_id === userId, other = mine ? r.vendor_id : r.owner_id, today = showToday(r.timezone, at), days = r.starts_on !== r.ends_on;
  const time = (iso: string) => {
    if (!iso) return "";
    const day = showToday(r.timezone, iso), clock = clockText(minuteAt(r, iso));
    return day === today && !days ? clock : `${clock} on ${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}`;
  };
  const entry = r.show_card_id === null ? undefined : one<{ location: string; given: number }>("SELECT location, EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = sc.id AND h.status = 'done') AS given FROM show_cards sc WHERE id = ?", r.show_card_id);
  const gone = isGoneAccount(other), c = !mine && r.state === "in" && r.card_id !== null ? one<{ cert: string }>("SELECT cert_number AS cert FROM cards WHERE id = ?", r.card_id) : undefined;
  return {
    id: r.id, title: r.title, other: gone ? "" : mine ? r.vendor_name : r.owner_name, booth: isNoBooth(r.booth) ? "" : r.booth, state: r.state, status: r.status, away: entry?.location === "off_site", given: entry?.given === 1,
    put: time(r.at), asked: time(r.asked_at), owner: time(r.owner_at), vendor: time(r.vendor_at), moved: time(r.moved_at), no: time(r.no_at), cert: c?.cert ?? "",
    href: r.show_card_id !== null && r.table_id !== null ? `/shows/${r.slug}/cards/${r.show_card_id}` : "", alone: alone(r, userId, at), reach: !gone && whyApart(userId, other) === null,
  };
}
/** What is open first, then what was sold, then what is back. */
const ORDER = "ORDER BY l.state = 'back', l.state <> 'in', l.id DESC LIMIT 100";

/** Both sides of one person at one show. */
export function lentPage(userId: number, showId: number, at: Clock = new Date()): LentPage {
  sweepLent(at);
  const show = getShow(showId)!, now = ms(at), reg = getRegistration(userId, showId), offer = offerOf(userId, showId, now);
  const theirs = reg ? (getDb().prepare("SELECT * FROM lent_offers WHERE show_vendor_id = ? AND until > ? ORDER BY id").all(reg.id, now) as OfferRow[]) : [];
  const lines = lentWhere(`l.vendor_id = ? AND l.show_id = ? ${ORDER}`, userId, showId).map((r) => lineOf(r, userId, at));
  return {
    open: offersOpen(show, at), offer: offer ? offerView(offer, now, false) : null,
    mine: lentWhere(`l.owner_id = ? AND l.show_id = ? ${ORDER}`, userId, showId).map((r) => lineOf(r, userId, at)),
    desk: (reg && !reg.removed_at) || lines.length ? { booth: reg?.booth ?? "", offers: theirs.map((o) => offerView(o, now, true)), lines } : null,
  };
}
/** What the phones ask for every few seconds: it changes when the page would. */
export function lentNews(userId: number, showId: number, at: Clock = new Date()): string {
  const offers = getDb().prepare("SELECT o.id, o.v FROM lent_offers o LEFT JOIN show_vendors sv ON sv.id = o.show_vendor_id WHERE o.show_id = ? AND (o.owner_id = ? OR sv.user_id = ?) AND o.until > ? ORDER BY o.id").all(showId, userId, userId, ms(at)) as { id: number; v: number }[];
  const rows = ["owner_id", "vendor_id"].flatMap((who) => getDb().prepare(
    `SELECT l.id, l.state, l.asked_at || l.owner_at || l.vendor_at || l.moved_at || l.no_at AS said, COALESCE(sc.status, '') AS status FROM lent_cards l LEFT JOIN show_cards sc ON sc.id = l.show_card_id WHERE l.${who} = ? AND l.show_id = ? ORDER BY l.id`,
  ).all(userId, showId) as { id: number; state: string; said: string; status: string }[]);
  return [...offers.map((o) => `${o.id}.${o.v}`), ...rows.map((r) => `${r.id}${r.state}${r.said}${r.status}`)].join("|");
}

/** For the owner's picker: everything they have, what can go first. */
export interface LentOption extends LentCard { unavailable: string | null }
export function lentOptions(userId: number, showId: number): LentOption[] {
  const cards = getDb().prepare(`SELECT * FROM cards c WHERE owner_id = ? AND quantity > 0 AND NOT ${HANDED("c")} ORDER BY name COLLATE NOCASE, id LIMIT 2000`).all(userId) as Card[];
  const why = busy(userId, showId, cards.map((c) => c.id)), values = marketValues(cards.map((c) => c.id));
  return cards.map((c) => ({
    id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url, intent: c.intent,
    cert: c.cert_number.trim().slice(-4), value: values[c.id] ?? null, got: false, unavailable: why.get(c.id) ?? null,
    // What they would part with first. A card they keep can be shown too.
  })).sort((a, b) => Number(a.unavailable !== null) - Number(b.unavailable !== null) || Number(a.intent === "pc") - Number(b.intent === "pc"));
}

// ---------------------------------------------------------------- one line elsewhere

/** The owner, on the show's page: how many of theirs are in a case here, and where. Null when there never was one. */
export function lentHere(userId: number, showId: number): { n: number; booths: string[]; sold: number } | null {
  const rows = getDb().prepare(
    `SELECT l.state, l.owner_at, COALESCE(${CARD_BOOTH}, l.booth) AS booth FROM lent_cards l LEFT JOIN show_cards sc ON sc.id = l.show_card_id LEFT JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE l.owner_id = ? AND l.show_id = ?`,
  ).all(userId, showId) as { state: string; owner_at: string; booth: string }[];
  if (!rows.length) return null;
  const out = rows.filter((r) => r.state === "in" && !r.owner_at);
  return { n: out.length, booths: [...new Set(out.map((r) => (isNoBooth(r.booth) ? "" : r.booth)).filter(Boolean))], sold: rows.filter((r) => r.state === "sold" || r.state === "traded").length };
}
/** The vendor, on My case: whose each card is that is not theirs, by its entry, and who waits for an answer. */
export interface NotMine { id: number; show_card_id: number; title: string; owner: string; cert: string; /** They have asked for it, or say that they have it. */ says: "" | "asked" | "back"; gone: boolean }
export function notMine(userId: number, showId: number): NotMine[] {
  return (getDb().prepare(
    `SELECT l.id, l.show_card_id, l.title, o.name AS owner, c.cert_number AS cert, CASE WHEN l.owner_at <> '' THEN 'back' WHEN l.asked_at <> '' AND l.vendor_at = '' THEN 'asked' ELSE '' END AS says, l.state <> 'in' AS gone
     FROM lent_cards l JOIN users o ON o.id = l.owner_id JOIN cards c ON c.id = l.card_id WHERE l.vendor_id = ? AND l.show_id = ? AND l.state <> 'back' AND l.show_card_id IS NOT NULL ORDER BY l.id`,
  ).all(userId, showId) as (Omit<NotMine, "gone"> & { gone: number })[]).map((r) => ({ ...r, cert: r.cert.trim().slice(-4), gone: r.gone === 1 }));
}
/** Vendor: somebody stands at the table with cards. */
export const lentWaiting = (showVendorId: number, at: Clock = new Date()): number =>
  one<{ n: number }>("SELECT COUNT(*) AS n FROM lent_offers WHERE show_vendor_id = ? AND got = '[]' AND until > ?", showVendorId, ms(at))!.n;
/** The owner: a vendor has ticked cards of theirs at this show and waits for the yes. */
export function lentAsks(userId: number, showId: number, at: Clock = new Date()): { id: number; who: string; booth: string; cards: string[] } | null {
  const o = one<{ id: number; got: string; who: string; booth: string }>("SELECT o.id, o.got, u.name AS who, sv.booth FROM lent_offers o JOIN show_vendors sv ON sv.id = o.show_vendor_id JOIN users u ON u.id = sv.user_id WHERE o.owner_id = ? AND o.show_id = ? AND o.got <> '[]' AND o.until > ?", userId, showId, ms(at));
  if (!o) return null;
  const cards = (getDb().prepare("SELECT name FROM cards WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name").all(o.got) as { name: string }[]).map((c) => c.name);
  return cards.length ? { id: o.id, who: o.who, booth: isNoBooth(o.booth) ? "" : o.booth, cards } : null;
}
/** The owner, on the card's own page and in the public case: where it is. Null when it is with them. */
export function whereLent(ownerId: number, cardId: number): { href: string; words: string; held: boolean } | null {
  const r = lentNow([cardId]).get(cardId), [f] = r ? lentWhere("l.id = ?", r.id) : [...lentLocked(ownerId, [cardId]).values()];
  return f && f.owner_id === ownerId ? { href: lentHref(f), held: f.status === "reserved", words: f.owner_at ? `You say that you have it back, but somebody has it on hold in ${tableWords(f).replace("’s table", "’s case")}, at ${f.show_name}.` : f.state === "in" ? `It is in ${tableWords(f).replace("’s table", "’s case")}, at ${f.show_name}.` : `It was ${f.state} at ${tableWords(f)}, at ${f.show_name}.` } : null;
}

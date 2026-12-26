// Handing a card over: it leaves one collection and arrives in another, with its passport (./passport.ts).
//
// Two ways. By code: the vendor's phone shows a code for a card they marked sold or traded, and the first person to take it
// has the card. Or directly: when a reservation, trade or loop is done, both people are known, so the receiver is simply
// offered the card. Nobody has to use either. Selling a card never waits for it.
//
// What goes along: what is printed on the card or its slab (name, set, number, year, variant, condition, grade, cert), its
// photo, and its passport. What stays behind: notes, value, story, folders, sale settings, and where it was imported from.
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { randomBytes, randomInt } from "node:crypto";
import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import { offSellLists } from "./selling";
import { cardTitle, type Clock } from "@/lib/format";
import type { Card, CaseEntry, ShowCardStatus, Want } from "@/lib/types";
import { getCaseEntry } from "./case";
import { copyBack, lastCopy } from "./copies";
import { groupOf, undoSale } from "./playset";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { tookFromTrade } from "./gave-away";
import { assertHome, assertNotTheirs } from "./given-back";
import { HANDED, MARKED_GONE, isHandedOver } from "./handed";
import { notify, rowKey } from "./notifications";
import { PRIVATE_OWNER, disputeMove, namedInPassports, returnPassport, sendPassport, type Move } from "./passport";
import { lentAgain } from "./lent-settle";
import { putOutPlaces, type PutOutPlace } from "./put-out";
import { myBuiltSets } from "./sets";
import { applyShowCardStatus, goneFromOwnCases, indexCard, tx } from "./util";
import { deleteWant } from "./wants";
import { wantMatcher, type MatchableCard } from "./want-match";
import { assertActive } from "./standing";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How long one code is shown. A new one follows for as long as the screen is open. */
export const HANDOVER_CODE_MS = 10 * MINUTE;
/** How long a card is kept for somebody who scanned it and still has to sign in or make an account. */
export const HANDOVER_HOLD_MS = DAY;
/** How long the giver can take back a card nobody has touched since: the wrong person scanned it, or the sale fell through. */
export const TAKE_BACK_MS = 15 * MINUTE;
export const GIVE_BACK_MS = 30 * DAY;
/** How long a finished deal keeps offering its cards. */
export const OFFER_DAYS = 60;
export const MAX_HOLDS = 20;
/** Nothing that reads like something else, as on the stamps. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
/**
 * Two more than on a stamp, because this code hands over a card, and because the length is all that protects it from somebody
 * signed out: they cannot be told apart, so any limit on them would also stop honest buyers, and a right code always works.
 * 29 characters to the power of 8 is 5.0e11. With 100 codes showing at once, one guess in 5 billion finds one of them. A
 * script that keeps up 100 guesses a second through an eight-hour show (2.9 million) has a chance of about 1 in 1,700. With
 * six characters it would have been a coin toss. A code lives ten minutes, but guessing at all of them gains nothing from that.
 */
export const HANDOVER_CODE_LENGTH = 8;
const TRY_MS = 10 * MINUTE;
/** Wrong codes in ten minutes: for one account a wait; signed out, all together, only a different answer to a wrong code. */
const MAX_WRONG = 12;
const MAX_WRONG_SIGNED_OUT = 500;

interface HandoverRow {
  id: number; from_id: number; to_id: number | null; card_id: number | null; new_card_id: number | null; show_card_id: number | null; show_id: number | null;
  deal: string; status: "open" | "held" | "done" | "back" | "off"; code: string; old_code: string; code_until: string; hold_key: string; hold_until: string;
  whole: number; had: number; from_source: string; from_key: string; title: string; show_name: string; booth: string; from_name: string; to_name: string;
  sold_at: string; done_at: string; created_at: string;
  /** The vendor, when the card was somebody else's in their case (./lent.ts). They hand it over; from_id is whose it was. */
  desk_id: number | null;
}

const msOf = (at: Clock): number => {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isNaN(t) ? Date.now() : t;
};
const iso = (ms: number) => new Date(ms).toISOString();
const isGone = (s: ShowCardStatus | string) => s === "sold" || s === "traded";
const load = (id: number) => getDb().prepare("SELECT * FROM handovers WHERE id = ?").get(id) as HandoverRow | undefined;
const cardById = (id: number | null) => (id === null ? undefined : (getDb().prepare("SELECT * FROM cards WHERE id = ?").get(id) as Card | undefined));

// ---------------------------------------------------------------- the move itself

export type OnTheCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "cert_number" | "image_url">;
/** A card row for somebody new, with only what is on the card itself. `n`: how many of it came at once. */
export function copyFor(userId: number, c: OnTheCard, origin: { source: string; key: string } = { source: "manual", key: "" }, n = 1): number {
  const db = getDb();
  // A collector keeps what they buy until they say otherwise. Somebody with booths has bought stock.
  const vendor = db.prepare("SELECT 1 FROM show_vendors WHERE user_id = ? LIMIT 1").get(userId) !== undefined;
  const now = iso(Date.now());
  const id = Number(
    db
      .prepare(
        `INSERT INTO cards (id, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, cert_number, quantity, image_url, intent, source, dedupe_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        nextNumber("cards"), userId, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.cert_number, n, c.image_url,
        vendor ? "for_sale" : "pc", origin.source, origin.key, now, now,
      ).lastInsertRowid,
  );
  indexCard(id);
  return id;
}

/** A purchase `b` somebody wrote down is of the card in this entry, or of the line that this copy was one of. */
const OF_LINE = "b.show_card_id IN (SELECT o.id FROM show_cards e JOIN cards c ON c.id = e.card_id JOIN show_cards o ON o.show_vendor_id = e.show_vendor_id AND o.card_id IN (c.id, c.copy_of) WHERE e.id = ?)";
/** The card they put in My cards themselves after buying this one, as long as nobody has handed it to them. */
const addedOf = (userId: number, showCardId: number): number | undefined => (getDb().prepare(
  `SELECT b.card_id AS id FROM bought b JOIN cards x ON x.id = b.card_id AND x.owner_id = b.user_id AND x.quantity > 0 WHERE b.user_id = ? AND ${OF_LINE}
     AND NOT EXISTS (SELECT 1 FROM handovers h WHERE h.new_card_id = b.card_id OR (h.card_id = b.card_id AND h.status = 'done')) ORDER BY b.id DESC LIMIT 1`).get(userId, showCardId) as { id: number } | undefined)?.id;

/**
 * The one place a card changes owner. `h` is written already and still has to be finished. Run it inside a transaction.
 * The giver's row stays: it is the record of the sale, and reservations and trades point at it. It just stops being a card
 * of theirs. When they had several, they have one fewer, and the rest go back on show.
 */
function finish(h: HandoverRow, card: Card, toId: number, at: Clock): number {
  const db = getDb();
  const single = card.quantity <= 1;
  // Several in one sale go in one go (./playset.ts). Between two binders there is no sale.
  const others = h.show_card_id === null || h.deal.startsWith("b:") ? [] : groupOf(h.show_card_id)?.others ?? [];
  // They wrote it down themselves after "I bought it" (./bought.ts): it is that card, which now has its number and its passport.
  const own = h.show_card_id === null ? undefined : addedOf(toId, h.show_card_id);
  if (own) db.prepare("UPDATE cards SET cert_number = CASE WHEN cert_number = '' AND grader = ? THEN ? ELSE cert_number END, quantity = MAX(quantity, ?), updated_at = ? WHERE id = ?").run(card.grader, card.cert_number, 1 + others.length, iso(Date.now()), own);
  const to = own ?? copyFor(toId, card, undefined, 1 + others.length);
  if (own) indexCard(own);
  const move: Move = {
    at: h.sold_at, show_id: h.show_id, show_name: h.show_name, timezone: "", booth: h.booth, from_name: h.desk_id === null ? h.from_name : "", to_name: h.to_name, from_id: h.desk_id === null ? h.from_id : null, to_id: toId,
  };
  if (h.show_id !== null) move.timezone = (db.prepare("SELECT timezone FROM shows WHERE id = ?").get(h.show_id) as { timezone: string } | undefined)?.timezone ?? "";
  sendPassport(card.id, to, move, h.show_card_id, single && !card.copy_of);
  // Two binders is no sale from the case: when the entry says sold there, that is another copy, which may be waiting for its buyer.
  if (!single && !h.deal.startsWith("b:")) {
    const entry = h.show_card_id === null ? null : getCaseEntry(h.show_card_id);
    // One of several that was in somebody else's case: it was that copy, and there is no other in it.
    if (entry && !entry.lent && isGone(entry.status)) applyShowCardStatus(entry.show_card_id, "available");
  }
  db.prepare("UPDATE handovers SET status = 'done', to_id = ?, new_card_id = ?, whole = ?, had = ?, from_source = ?, from_key = ?, title = ?, hold_key = '', done_at = ? WHERE id = ?")
    .run(toId, to, single ? 1 : 0, Math.max(1, card.quantity), card.source, card.dedupe_key, cardTitle(card), iso(msOf(at)), h.id);
  // Not mine_at: that would say they have it again (unavailableCollectionCards).
  db.prepare("UPDATE cards SET quantity = ? WHERE id = ?").run(single ? 0 : card.quantity - 1, card.id);
  if (single) {
    // Marked gone already when it was sold from a case. Given in a trade, it may still be on show in the giver's own.
    goneFromOwnCases(card.id, h.deal.startsWith("r:") ? "sold" : "traded", toId);
    db.prepare("UPDATE handovers SET status = 'off', done_at = ? WHERE card_id = ? AND status IN ('open','held')").run(iso(msOf(at)), card.id);
    db.prepare("DELETE FROM loop_offers WHERE card_id = ?").run(card.id);
    settleMissing([card.id]);
    // A card in no case can be in a three-way trade too, and goneFromOwnCases does not see that one.
    settleLoops([card.id]);
  }
  const done = db.prepare(`INSERT INTO handovers (from_id, desk_id, card_id, new_card_id, show_card_id, show_id, deal, status, whole, had, from_source, from_key, title, show_name, booth, from_name, to_name, to_id, sold_at, done_at, created_at)
    SELECT h.from_id, h.desk_id, sc.card_id, h.new_card_id, sc.id, h.show_id, 'c:' || h.id || ':' || sc.id, 'done', 1, 1, '', '', h.title, h.show_name, h.booth, h.from_name, h.to_name, h.to_id, h.sold_at, h.done_at, h.created_at FROM handovers h JOIN show_cards sc ON sc.id = ? WHERE h.id = ?`);
  for (const id of others) {
    db.prepare("UPDATE handovers SET status = 'off', done_at = ? WHERE show_card_id = ? AND status IN ('open','held')").run(iso(msOf(at)), id);
    done.run(id, h.id);
  }
  if (h.show_card_id !== null) {
    // "I bought it" says where it is, if it was this one.
    if (!own) db.prepare(`UPDATE bought SET card_id = ? WHERE id = (SELECT b.id FROM bought b WHERE b.user_id = ? AND b.card_id IS NULL AND ${OF_LINE} ORDER BY b.id DESC LIMIT 1)`).run(to, toId, h.show_card_id);
    // What they still need of it, the vendor's "Sold" has counted. This card is no reason to stop looking for the rest (./have-now.ts).
    db.prepare("UPDATE wants SET updated_at = ? WHERE user_id = ? AND paused = 0 AND id IN (SELECT want_id FROM reservations WHERE show_card_id = ? AND requester_id = ? AND want_took > 0 UNION SELECT j.value ->> 0 FROM reservations r, json_each(r.want_also) j WHERE r.show_card_id = ? AND r.requester_id = ? AND r.want_also <> '')").run(iso(Date.now()), toId, h.show_card_id, toId, h.show_card_id, toId);
  }
  tookFromTrade(toId, card.id, h.deal);
  return to;
}

// ---------------------------------------------------------------- at the table

export type HandoverDesk =
  | { state: "code"; handover_id: number; code: string; left_ms: number; /** Who had it on hold: they can add it without the code. */ known: string | null }
  | { state: "held"; handover_id: number; until: string }
  | { state: "done"; handover_id: number; can_take_back: boolean; /** Copies still theirs. */ left: number };

function ownEntry(userId: number, showCardId: number): CaseEntry {
  const e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not in a case");
  if (e.vendor_id !== userId) throw new NotAllowedError("That card belongs to someone else");
  return e;
}

function freshCode(): string {
  const taken = getDb().prepare("SELECT 1 FROM handovers WHERE code = ? OR old_code = ?");
  for (;;) {
    const code = Array.from({ length: HANDOVER_CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    if (!taken.get(code, code)) return code;
  }
}

/**
 * What the vendor's screen shows for a card they marked sold or traded, starting the handover when there is none yet. Asked
 * for every few seconds, which is also how they see that the card has arrived. `again` drops whatever is waiting for a new code.
 */
export function handoverDesk(userId: number, showCardId: number, at: Clock = new Date(), again = false): HandoverDesk {
  assertActive(userId);
  return tx(() => {
    const db = getDb();
    let e = ownEntry(userId, showCardId);
    // Several copies, and the line is still on show: it is about the last one that went (./copies.ts).
    const went = isGone(e.status) || e.lent ? undefined : lastCopy(e.show_vendor_id, e.id);
    if (went) e = ownEntry(userId, (showCardId = went));
    // Of several in one sale, the one that stands for all: one code for the four of them.
    const head = groupOf(showCardId)?.head;
    if (head && head !== showCardId) e = ownEntry(userId, (showCardId = head));
    const now = msOf(at);
    const last = db.prepare("SELECT * FROM handovers WHERE show_card_id = ? AND status IN ('open','held','done') ORDER BY id DESC LIMIT 1").get(showCardId) as HandoverRow | undefined;
    const whole = db.prepare("SELECT * FROM handovers WHERE card_id = ? AND status = 'done' AND whole = 1").get(e.id) as HandoverRow | undefined;
    const done = whole ?? (last?.status === "done" && (e.lent || !isGone(e.status)) ? last : undefined);
    if (done && !(again && !whole)) return { state: "done", handover_id: done.id, can_take_back: canTakeBack(done, now), left: whole || e.lent ? (e.copy_of ? cardById(e.copy_of)!.quantity : 0) : e.quantity };
    if (!isGone(e.status)) throw new ValidationError("Mark the card sold or traded first, then hand it over");
    assertHome(e.id);
    const known =
      (db
        .prepare(
          `SELECT u.name AS name FROM reservations r JOIN users u ON u.id = r.requester_id WHERE r.show_card_id = ? AND r.status = 'completed' AND r.outcome IN ('sold','traded')
             AND NOT EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = r.show_card_id AND h.to_id = r.requester_id AND h.status = 'done' AND (h.deal = 'r:' || r.id OR (h.deal = '' AND h.done_at >= r.created_at)))
           ORDER BY r.updated_at DESC, r.id DESC LIMIT 1`,
        )
        .get(showCardId) as { name: string } | undefined)?.name ?? null;
    let open = last && last.status !== "done" ? last : undefined;
    if (open?.status === "held" && !again && Date.parse(open.hold_until) > now) return { state: "held", handover_id: open.id, until: open.hold_until };
    if (!open) {
      const sold = db.prepare("SELECT updated_at FROM show_cards WHERE id = ?").get(showCardId) as { updated_at: string };
      const id = Number(
        db
          .prepare(
            `INSERT INTO handovers (from_id, desk_id, card_id, show_card_id, show_id, status, title, show_name, booth, from_name, sold_at, created_at)
             SELECT ?, ?, ?, ?, s.id, 'open', ?, s.name, ?, ?, ?, ? FROM shows s WHERE s.id = ?`,
          )
          // Out of its owner's collection, not the vendor's.
          .run(e.lent ? cardById(e.id)!.owner_id : userId, e.lent ? userId : null, e.id, showCardId, cardTitle(e), e.booth, e.vendor_name, sold.updated_at, iso(now), e.show_id).lastInsertRowid,
      );
      open = load(id)!;
    }
    if (again || open.status === "held" || !open.code || Date.parse(open.code_until) <= now) {
      db.prepare("UPDATE handovers SET status = 'open', hold_key = '', hold_until = '', old_code = code, code = ?, code_until = ? WHERE id = ?").run(freshCode(), iso(now + HANDOVER_CODE_MS), open.id);
      open = load(open.id)!;
    }
    return { state: "code", handover_id: open.id, code: open.code, left_ms: Date.parse(open.code_until) - now, known };
  });
}

// ---------------------------------------------------------------- taking it, by code

export type HandoverRefusal = "wrong" | "old" | "taken" | "off" | "own" | "wait";
export interface HandoverOffer { handover_id: number; code: string; entry: CaseEntry; from: string }
type No = { ok: false; why: HandoverRefusal; message: string };
const no = (why: HandoverRefusal, message: string): No => ({ ok: false, why, message });
const TAKEN = no("taken", "Somebody has already picked this card up. If you are the buyer, ask the vendor to take it back and show you a new code.");
const OFF = no("off", "The vendor has put this card back on sale, so it cannot be handed over. Ask them if that is a mistake.");

/** `holds`: what this browser is keeping, so that a second look at the same code is not told somebody else has it. */
export type ReadHandover = ({ ok: true; offer: HandoverOffer } & ({ state: "ready" } | { state: "kept"; until: string } | { state: "yours"; card_id: number })) | No;

/** Look at a code without using it. */
export function readHandover(raw: string, who: { userId: number | null; holds?: readonly string[] }, at: Clock = new Date()): ReadHandover {
  const db = getDb();
  const now = msOf(at);
  const code = String(raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const bucket = who.userId === null ? "handover:signed-out" : `handover:${who.userId}`;
  const tries = db.prepare("SELECT since, wrong FROM stamp_tries WHERE bucket = ?").get(bucket) as { since: number; wrong: number } | undefined;
  const spent = Boolean(tries && now - tries.since < TRY_MS && tries.wrong >= (who.userId === null ? MAX_WRONG_SIGNED_OUT : MAX_WRONG));
  if (spent && who.userId !== null) return no("wait", "That was a lot of wrong codes. Try again in ten minutes.");
  const h = code ? (db.prepare("SELECT * FROM handovers WHERE code = ?").get(code) as HandoverRow | undefined) : undefined;
  if (!h) {
    // An honest late reader is told what happened, and it does not count against them.
    if (code && db.prepare("SELECT 1 FROM handovers WHERE old_code = ?").get(code)) return no("old", "That code has run out. Ask the vendor to show you the new one.");
    if (spent) return no("wait", "No card has that code, and there have been a lot of wrong codes just now. Sign in and type it again, or ask the vendor to show you the code.");
    db.prepare("DELETE FROM stamp_tries WHERE since <= ?").run(now - TRY_MS);
    db.prepare("INSERT INTO stamp_tries (bucket, since, wrong) VALUES (?, ?, 1) ON CONFLICT (bucket) DO UPDATE SET wrong = wrong + 1").run(bucket, now);
    return no("wrong", "No card has that code. Check it against the vendor’s screen.");
  }
  if (h.status === "back" || h.status === "off") return h.card_id !== null && isHandedOver(h.card_id) ? TAKEN : OFF;
  const entry = h.show_card_id === null ? null : getCaseEntry(h.show_card_id);
  if (h.status === "done" && h.to_id !== null && h.to_id === who.userId && h.new_card_id !== null && entry) {
    return { ok: true, state: "yours", card_id: h.new_card_id, offer: { handover_id: h.id, code, entry, from: h.from_name } };
  }
  if (h.status === "done") return TAKEN;
  if (!entry || h.card_id === null) return OFF;
  if (h.from_id === who.userId || (h.desk_id !== null && h.desk_id === who.userId)) return no("own", "This is your own code. The buyer scans it with their phone.");
  const offer: HandoverOffer = { handover_id: h.id, code, entry, from: h.from_name };
  if (h.status === "held") {
    if (Date.parse(h.hold_until) <= now) return no("old", "That code has run out. Ask the vendor to show you a new one.");
    if (who.holds?.includes(`${h.id}-${h.hold_key}`)) return { ok: true, state: "kept", until: h.hold_until, offer };
    return TAKEN;
  }
  if (Date.parse(h.code_until) <= now) return no("old", "That code has run out. Ask the vendor to show you a new one.");
  return { ok: true, state: "ready", offer };
}

export type TakeResult = { ok: true; card_id: number; /** False: they had taken it already. */ fresh: boolean } | No;

/** Signed in: the card is theirs. The first one wins; the same person again gets the same card. */
export function takeByCode(userId: number, raw: string, at: Clock = new Date(), holds: readonly string[] = []): TakeResult {
  return tx(() => {
    const r = readHandover(raw, { userId, holds }, at);
    if (!r.ok) return r;
    if (r.state === "yours") return { ok: true, card_id: r.card_id, fresh: false };
    const h = load(r.offer.handover_id)!;
    return { ok: true, card_id: finish(h, cardById(h.card_id)!, userId, at), fresh: true };
  });
}

/** Signed out: the card is kept for this browser until they have signed in. `hold` is only ever given to that browser. */
export function holdByCode(raw: string, holds: readonly string[] = [], at: Clock = new Date()): { ok: true; hold: string } | No {
  return tx(() => {
    const r = readHandover(raw, { userId: null, holds }, at);
    if (!r.ok) return r;
    const h = load(r.offer.handover_id)!;
    if (r.state === "kept") return { ok: true, hold: `${h.id}-${h.hold_key}` };
    const key = randomBytes(16).toString("hex");
    getDb().prepare("UPDATE handovers SET status = 'held', hold_key = ?, hold_until = ? WHERE id = ?").run(key, iso(msOf(at) + HANDOVER_HOLD_MS), h.id);
    return { ok: true, hold: `${h.id}-${key}` };
  });
}

function heldBy(hold: string, at: Clock): HandoverRow | null {
  const m = /^(\d{1,15})-([0-9a-f]{32})$/.exec(hold);
  const h = m && load(Number(m[1]));
  return h && h.status === "held" && h.hold_key === m[2] && Date.parse(h.hold_until) > msOf(at) ? h : null;
}
/** The holds that still stand, with what each is for. */
export function readHolds(holds: readonly string[], at: Clock = new Date()): { hold: string; title: string; until: string }[] {
  return holds.slice(0, MAX_HOLDS).flatMap((hold) => {
    const h = heldBy(hold, at);
    return h ? [{ hold, title: h.title, until: h.hold_until }] : [];
  });
}
/** After signing in: everything kept for this browser moves into their collection. Returns the new card ids. */
export function redeemHolds(userId: number, holds: readonly string[], at: Clock = new Date()): number[] {
  return tx(() =>
    [...new Set(holds)].slice(0, MAX_HOLDS).flatMap((hold) => {
      const h = heldBy(hold, at);
      const card = h && cardById(h.card_id);
      // A vendor trying it out on their own phone does not sell to themselves.
      return h && card && h.from_id !== userId && h.desk_id !== userId && !isHandedOver(card.id) ? [finish(h, card, userId, at)] : [];
    }),
  );
}

// ---------------------------------------------------------------- straight from a finished deal

export interface DealCard {
  /** What claimDeal takes. */
  deal: string;
  /** Reservation, trade or loop id. */
  ref: number;
  kind: "reservation" | "trade" | "loop";
  title: string;
  name: string;
  /** Where it is in their collection. Null: not added yet. */
  card_id: number | null;
  /** They added it themselves after "I bought it": then its number and passport can still come along. */
  added?: number;
  /** Their own table, when they have one at the show it happened at. */
  place: PutOutPlace | null;
}
interface DealRow {
  deal: string; ref: number; kind: DealCard["kind"]; from_id: number; to_id: number; card_id: number; show_card_id: number | null; show_id: number | null; at: string;
  /** Whose public booth it happened at. */
  host_id: number | null;
  /** When the deal started: a code this person took for the same card since then was for this very purchase. */
  since: string;
}

/** SQL: its owner said that it went, and has not said "I still have it" since. */
const WENT_BY = (id: string) => `EXISTS (SELECT 1 FROM cards c WHERE c.id = ${id} AND (c.quantity < 1 OR ${MARKED_GONE("c")}))`;
/** Every card a finished deal brought this person in the last weeks, whether they have added it or not. */
function deals(userId: number, at: Clock): (DealRow & { taken: HandoverRow | undefined; card: Card })[] {
  const db = getDb();
  const since = iso(msOf(at) - OFFER_DAYS * DAY);
  // A reservation that was part of a trade or a loop is that deal's.
  const rows = [
    ...(db
      .prepare(
        `SELECT 't:' || tc.id AS deal, t.id AS ref, 'trade' AS kind, CASE tc.side WHEN 'vendor' THEN t.vendor_id ELSE t.attendee_id END AS from_id, ? AS to_id,
                tc.card_id AS card_id, tc.show_card_id AS show_card_id, t.show_id AS show_id, t.updated_at AS at, t.created_at AS since, t.vendor_id AS host_id
         FROM trades t JOIN trade_cards tc ON tc.trade_id = t.id
         -- What the vendor got is theirs to add once the other person has said that it changed hands (./trade-happened.ts).
         WHERE t.status = 'completed' AND (tc.side = 'vendor' OR t.says = 'yes' AND ${WENT_BY("tc.card_id")}) AND t.updated_at >= ? AND tc.card_id IS NOT NULL AND tc.back_at = ''
           AND ((tc.side = 'vendor' AND t.attendee_id = ?) OR (tc.side = 'attendee' AND t.vendor_id = ?))
           -- 'available' on a finished deal: the vendor put the card back on sale afterwards.
           AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = tc.reservation_id AND r.outcome = 'available') ORDER BY t.updated_at DESC, tc.id`,
      )
      .all(userId, since, userId, userId) as DealRow[]),
    ...(db
      .prepare(
        `SELECT 'l:' || l.id || ':' || g.pos AS deal, l.id AS ref, 'loop' AS kind, g.giver_id AS from_id, g.receiver_id AS to_id, g.card_id AS card_id,
                g.show_card_id AS show_card_id, l.show_id AS show_id, l.updated_at AS at, l.created_at AS since, CASE g.from_case WHEN 1 THEN g.giver_id END AS host_id
         FROM loop_legs g JOIN loops l ON l.id = g.loop_id
         -- Each giver speaks for their own card (finishLoop in ./loops.ts), also when the others have not answered.
         WHERE g.receiver_id = ? AND (l.status = 'done' AND g.says = '' OR g.says = 'yes' AND (g.from_case = 1 OR ${WENT_BY("g.card_id")})) AND l.updated_at >= ? AND g.card_id IS NOT NULL AND g.back_at = ''
           AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.id = g.reservation_id AND r.outcome = 'available') ORDER BY l.updated_at DESC`,
      )
      .all(userId, since) as DealRow[]),
    ...(db
      .prepare(
        `SELECT 'r:' || r.id AS deal, r.id AS ref, 'reservation' AS kind, CASE WHEN sc.lent > 0 THEN (SELECT owner_id FROM cards WHERE id = sc.card_id) ELSE sv.user_id END AS from_id, r.requester_id AS to_id, sc.card_id AS card_id,
                sc.id AS show_card_id, sv.show_id AS show_id, r.updated_at AS at, r.created_at AS since, sv.user_id AS host_id
         FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         WHERE r.requester_id = ? AND r.status = 'completed' AND r.updated_at >= ?
           -- The vendor said that this person bought it. Closed any other way, or before outcomes were kept, a hold gives no claim: the code still works.
           AND r.outcome IN ('sold','traded')
           AND NOT EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.show_card_id = sc.id AND t.attendee_id = r.requester_id AND t.status = 'completed')
           AND NOT EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.show_card_id = sc.id AND g.receiver_id = r.requester_id AND (l.status = 'done' OR g.says = 'yes'))
         ORDER BY r.updated_at DESC, r.id DESC`,
      )
      .all(userId, since) as DealRow[]),
  ];
  if (!rows.length) return [];
  const taken = new Map(
    (db.prepare("SELECT * FROM handovers WHERE deal IN (SELECT value FROM json_each(?))").all(JSON.stringify(rows.map((r) => r.deal))) as HandoverRow[])
      // A deal that was deleted may have had the same number.
      .filter((h) => rows.some((r) => r.deal === h.deal && h.created_at >= r.since)).map((h) => [h.deal, h]),
  );
  const cards = new Map(
    (db.prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(rows.map((r) => r.card_id))) as Card[]).map((c) => [c.id, c]),
  );
  // One purchase, one card. A code names no deal, so each card this person took by code belongs to the first deal about it
  // that was open by then and has nothing yet. One that went back counts too, after those that did not.
  const byCode = db
    .prepare("SELECT * FROM handovers WHERE to_id = ? AND deal = '' AND status IN ('done','back') AND card_id IN (SELECT value FROM json_each(?)) ORDER BY status = 'back', done_at, id")
    .all(userId, JSON.stringify(rows.map((r) => r.card_id))) as HandoverRow[];
  for (const r of [...rows].sort((a, b) => a.since.localeCompare(b.since))) {
    if (taken.has(r.deal)) continue;
    const i = byCode.findIndex((h) => h.card_id === r.card_id && h.from_id === r.from_id && h.done_at >= r.since);
    if (i >= 0) taken.set(r.deal, byCode.splice(i, 1)[0]);
  }
  return rows.flatMap((r) => (cards.has(r.card_id) ? [{ ...r, taken: taken.get(r.deal), card: cards.get(r.card_id)! }] : []));
}

/** Another receiver of the same single copy got there first (or the giver used a code). */
const goneByNow = (r: { card: Card; taken: HandoverRow | undefined }) => r.taken?.status !== "done" && r.card.quantity <= 1 && isHandedOver(r.card.id);

/** For the reservation, trade and loop pages: cards to add with one tap, and cards added already. Newest deal first. */
export function dealCards(userId: number, at: Clock = new Date()): DealCard[] {
  const shows = new Map<string, number | null>();
  const found = deals(userId, at), own = new Map<number | null, number>();
  if (found.length && getDb().prepare("SELECT 1 FROM bought WHERE user_id = ? AND card_id IS NOT NULL LIMIT 1").get(userId)) for (const r of found) {
    const id = r.show_card_id !== null && !r.taken ? addedOf(userId, r.show_card_id) : undefined;
    if (id) own.set(r.show_card_id, id);
  }
  const all = found.flatMap((r): DealCard[] => {
    shows.set(r.deal, r.show_id);
    // Added and given back or deleted since: not offered again.
    if (r.taken && (r.taken.status !== "done" || r.taken.new_card_id === null)) return [];
    if (goneByNow(r)) {
      const mine = getDb().prepare("SELECT new_card_id AS id FROM handovers WHERE card_id = ? AND status = 'done' AND to_id = ? AND new_card_id IS NOT NULL").get(r.card.id, userId) as { id: number } | undefined;
      if (!mine) return [];
      return [{ deal: r.deal, ref: r.ref, kind: r.kind, title: cardTitle(r.card), name: r.card.name, card_id: mine.id, place: null }];
    }
    return [{ deal: r.deal, ref: r.ref, kind: r.kind, title: cardTitle(r.card), name: r.card.name, card_id: r.taken?.new_card_id ?? null, place: null, ...(!r.taken && own.has(r.show_card_id) && { added: own.get(r.show_card_id)! }) }];
  });
  const places = putOutPlaces(userId, all.flatMap((d) => d.card_id ?? []), all.flatMap((d) => (d.card_id === null ? [{ deal: d.deal, show_id: shows.get(d.deal)! }] : [])), at);
  for (const d of all) d.place = (d.card_id === null ? places.deals.get(d.deal) : places.cards.get(d.card_id)) ?? null;
  return all;
}

/** Receiver only: "Not in My cards". It is not offered again, and nothing else changes. */
export function leaveDeal(userId: number, deal: string, at: Clock = new Date()): void {
  tx(() => {
    const r = deals(userId, at).find((d) => d.deal === deal);
    if (!r) throw new NotFoundError("That deal is not one of yours, or it was undone");
    if (r.taken?.status === "done") throw new ValidationError(`${r.card.name} is in My cards already`);
    if (!r.taken) getDb().prepare("INSERT INTO handovers (from_id, card_id, show_id, deal, status, title, to_id, sold_at, created_at) VALUES (?, ?, ?, ?, 'off', ?, ?, ?, ?)").run(r.from_id, r.card.id, r.show_id, deal, cardTitle(r.card), userId, r.at, iso(msOf(at)));
  });
}
/** Receiver only: "Add Gengar to my cards". Tapping it twice gives the same card. */
export function claimDeal(userId: number, deal: string, at: Clock = new Date()): { card_id: number; fresh: boolean } {
  return tx(() => {
    const db = getDb();
    const r = deals(userId, at).find((d) => d.deal === deal);
    if (!r) throw new NotFoundError("That deal is not one of yours, or it was undone");
    if (r.taken?.status === "done" && r.taken.new_card_id !== null) return { card_id: r.taken.new_card_id, fresh: false };
    if (goneByNow(r)) {
      const mine = dealCards(userId, at).find((d) => d.deal === deal)?.card_id;
      if (mine) return { card_id: mine, fresh: false };
      throw new ValidationError("Somebody else has this card in their collection already. Ask the vendor about it");
    }
    if (r.taken?.status === "off") throw new ValidationError("You said that this card stays out of My cards. You can add it there by hand");
    if (r.taken) throw new ValidationError("You added this card before, and it has left your cards since");
    const place = db
      .prepare(
        `SELECT s.name AS show_name, sv.booth AS booth, sv.user_id AS host, u.name AS name FROM shows s
         LEFT JOIN show_vendors sv ON sv.show_id = s.id AND sv.user_id = ? LEFT JOIN users u ON u.id = sv.user_id WHERE s.id = ?`,
      )
      .get(r.host_id, r.show_id) as { show_name: string; booth: string | null; host: number | null; name: string | null } | undefined;
    const named = (id: number) => (place?.host === id ? place.name! : "");
    const desk = r.kind === "reservation" && r.host_id !== r.from_id ? r.host_id : null;
    const id = Number(
      db
        .prepare(
          `INSERT INTO handovers (from_id, desk_id, card_id, show_card_id, show_id, deal, status, show_name, booth, from_name, to_name, sold_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?)`,
        )
        // 'open' only inside this transaction. Without the show card: a code may be waiting on it.
        .run(r.from_id, desk, r.card.id, null, r.show_id, deal, place?.show_name ?? "", place?.booth ?? "", named(desk ?? r.from_id), named(userId), r.at, iso(msOf(at))).lastInsertRowid,
    );
    const card_id = finish({ ...load(id)!, show_card_id: r.show_card_id }, r.card, userId, at);
    db.prepare("UPDATE handovers SET show_card_id = ? WHERE id = ?").run(r.show_card_id, id);
    return { card_id, fresh: true };
  });
}

/**
 * One card straight across, when both people are there and both have said so (./binders). Inside the caller's transaction, which has
 * checked that the card is the giver's and free. `deal` names this one move, so it can never happen twice.
 */
export function handAcross(fromId: number, toId: number, cardId: number, { showId, deal, at }: { showId: number; deal: string; at: Clock }): number {
  const db = getDb();
  const card = cardById(cardId);
  if (!card || card.owner_id !== fromId) throw new NotFoundError("That card is not theirs any more");
  // Somebody with a booth at this show is known there by name. Two visitors stay "a collector" to whoever has the card next.
  const place = db
    .prepare(
      `SELECT s.name AS show_name, sv.id AS reg, sv.booth AS booth, sv.user_id AS host, u.name AS name FROM shows s
       LEFT JOIN show_vendors sv ON sv.show_id = s.id AND sv.user_id IN (?, ?) AND sv.removed_at = '' LEFT JOIN users u ON u.id = sv.user_id
       WHERE s.id = ? ORDER BY sv.user_id = ? DESC LIMIT 1`,
    )
    .get(fromId, toId, showId, fromId) as { show_name: string; reg: number | null; booth: string | null; host: number | null; name: string | null };
  const entry = place.host === fromId ? (db.prepare("SELECT id FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(place.reg, cardId) as { id: number } | undefined) : undefined;
  const named = (id: number) => (place.host === id ? place.name! : "");
  const now = iso(msOf(at));
  // As in claimDeal: 'open' only inside this transaction, and without the show card, because a code may be waiting on it.
  const id = Number(
    db
      .prepare(
        `INSERT INTO handovers (from_id, card_id, show_id, deal, status, show_name, booth, from_name, to_name, sold_at, created_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?)`,
      )
      .run(fromId, cardId, showId, deal, place.show_name, place.booth ?? "", named(fromId), named(toId), now, now).lastInsertRowid,
  );
  const got = finish({ ...load(id)!, show_card_id: entry?.id ?? null }, card, toId, at);
  if (entry) db.prepare("UPDATE handovers SET show_card_id = ? WHERE id = ?").run(entry.id, id);
  return got;
}

/**
 * What a vendor has marked sold or traded to this person, of the card in this entry: where it is in My cards, or the deal that puts it there.
 * One that belongs to another purchase they wrote down does not count twice.
 */
export function soldTo(userId: number, showCardId: number, at: Clock): { card_id: number | null; deal: string } | null {
  const db = getDb(), line = db.prepare("SELECT sc.card_id AS card, sc.show_vendor_id AS reg, sv.show_id AS show FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?").get(showCardId) as { card: number; reg: number; show: number } | undefined;
  if (!line) return null;
  const has = db.prepare(
    `SELECT h.new_card_id AS id FROM cards c JOIN handovers h ON h.card_id = c.id JOIN cards x ON x.id = h.new_card_id AND x.owner_id = h.to_id
     WHERE (c.id = ? OR c.copy_of = ?) AND h.to_id = ? AND h.show_id = ? AND h.status = 'done' AND NOT EXISTS (SELECT 1 FROM bought b WHERE b.user_id = h.to_id AND b.card_id = h.new_card_id) ORDER BY h.id DESC LIMIT 1`,
  ).get(line.card, line.card, userId, line.show) as { id: number } | undefined;
  if (has) return { card_id: has.id, deal: "" };
  const r = deals(userId, at).find((d) => !d.taken && d.show_id === line.show && (d.card.id === line.card || d.card.copy_of === line.card) && !goneByNow(d));
  return r ? { card_id: null, deal: r.deal } : null;
}

/** Tell the receiver of a finished reservation that the card can come along. A trade says so by itself (./trades.ts). Never throws. */
export function offerCards(userId: number, kind: "reservation", ref: number): void {
  try {
    const cards = dealCards(userId).filter((d) => d.kind === kind && d.ref === ref && d.card_id === null);
    if (!cards.length) return;
    const deal = getDb().prepare("SELECT id, created_at FROM reservations WHERE id = ?").get(ref) as { id: number; created_at: string };
    const more = cards.length > 1 ? ` and ${cards.length - 1} more` : "";
    notify(userId, {
      kind: "handover", dedupeKey: `handover:${kind}:${rowKey(deal)}`, href: "/reservations",
      text: cards[0].added && !more ? `Its number and passport can go to the ${cards[0].title} in My cards now. One tap, nothing to type.` : `${cards[0].title}${more} can go straight into My cards, with ${cards.length > 1 ? "their passports" : "its passport"}. One tap, nothing to type.`,
    });
  } catch (err) {
    console.error("handover alert failed", err);
  }
}

// ---------------------------------------------------------------- undoing it

/** The rows of the others that went in the same sale. */
const withIt = (h: HandoverRow) => getDb().prepare("SELECT * FROM handovers WHERE deal > ? AND deal < ? ORDER BY id").all(`c:${h.id}:`, `c:${h.id};`) as HandoverRow[];
/** Nothing has been done with the new card yet. */
const untouched = (h: HandoverRow): boolean => h.to_id !== null && isAsAdded(h.to_id, h.new_card_id, 1 + withIt(h).length);
/** It is as it was put into their cards: not changed, and nowhere else. */
export function isAsAdded(userId: number, cardId: number | null, n: number): boolean {
  const c = cardById(cardId);
  return Boolean(
    c && c.owner_id === userId && c.updated_at === c.created_at && c.quantity === n &&
      !getDb()
        .prepare(
          `SELECT 1 FROM cards c WHERE c.id = ? AND (EXISTS (SELECT 1 FROM show_cards x WHERE x.card_id = c.id) OR EXISTS (SELECT 1 FROM trade_cards x WHERE x.card_id = c.id)
             OR EXISTS (SELECT 1 FROM loop_legs x WHERE x.card_id = c.id) OR EXISTS (SELECT 1 FROM list_cards x WHERE x.card_id = c.id) OR EXISTS (SELECT 1 FROM card_stories x WHERE x.card_id = c.id) OR EXISTS (SELECT 1 FROM handovers x WHERE x.card_id = c.id))`,
        )
        .get(c.id),
  );
}
const canTakeBack = (h: HandoverRow, now: number) => now - Date.parse(h.done_at) < TAKE_BACK_MS && (h.new_card_id === null || untouched(h));

/** The giver's own row counts as a card again. Returns it, or null when they had deleted it. */
function restore(h: HandoverRow, at: Clock): Card | null {
  const db = getDb();
  for (const o of [h, ...withIt(h)]) db.prepare("UPDATE handovers SET status = 'back' WHERE id = ?").run(o.id);
  const card = cardById(h.card_id);
  if (!card) return null;
  // One of several stays the copy that was sold, until it is put back on sale (./copies.ts).
  if (card.copy_of) return card;
  const now = iso(msOf(at));
  db.prepare("UPDATE cards SET quantity = ?, updated_at = ?, mine_at = ? WHERE id = ?").run(h.whole ? Math.max(1, card.quantity) : card.quantity + 1, now, now, card.id);
  return cardById(card.id)!;
}
/** Back in their hands, so back on sale wherever it was listed. Returns its row: a copy is part of its line again. */
function relist(card: Card, others: readonly HandoverRow[] = []): number {
  const entry = getDb().prepare("SELECT id FROM show_cards WHERE card_id = ? AND status IN ('sold','traded') ORDER BY updated_at DESC, id DESC LIMIT 1").get(card.id) as { id: number } | undefined;
  if (entry) undoSale(entry.id, "available", true, {});
  else getDb().prepare("DELETE FROM sales_kept WHERE card_id = ?").run(card.id);
  if (!entry && card.copy_of) copyBack(null, card.id, card.copy_of);
  if (!entry) for (const o of others) { const c = cardById(o.card_id); if (c?.copy_of && c.quantity < 1) copyBack(null, c.id, c.copy_of); }
  return card.copy_of && !cardById(card.id) ? card.copy_of : card.id;
}
/** Who was at the table when it went, and can take it back there: the vendor, also when the card was somebody else's in their case. */
const atDesk = (h: HandoverRow) => h.desk_id ?? h.from_id;

/**
 * Giver only, and soon after: the wrong person had it, or the sale fell through at the table. The card leaves the other
 * collection. It stays marked sold in the case, so a new code can be shown at once; "Available" works again too.
 */
export function takeBack(userId: number, handoverId: number, at: Clock = new Date()): void {
  tx(() => {
    const h = load(handoverId);
    if (!h || atDesk(h) !== userId) throw new NotFoundError("That handover is not one of yours");
    if (h.status !== "done") throw new ValidationError("There is nothing to take back");
    if (h.card_id !== null) assertHome(h.card_id);
    assertNotTheirs(h);
    if (!canTakeBack(h, msOf(at))) throw new ValidationError("It has been in their collection for a while now. Ask them to give it back, or say that you have it again");
    if (h.new_card_id !== null) { getDb().prepare("DELETE FROM cards WHERE id = ?").run(h.new_card_id); if (h.to_id !== null) offSellLists(h.to_id, [h.new_card_id]); }
    restore(h, at);
    if (h.to_id !== null) {
      notify(h.to_id, { kind: "handover", dedupeKey: `handover:${h.id}:back`, href: "/cards", text: `${h.from_name || "The person you got it from"} took back ${h.title}, so it is no longer in your cards. If you have the card, ask them to hand it over again.` });
    }
  });
}

/**
 * Giver, at any time: the card is really back with them, or the sale never happened. Theirs counts again at once, because
 * they cannot be kept waiting for somebody else's phone. The other person's entry is theirs, so it stays until they remove it.
 */
export function haveItAgain(userId: number, handoverId: number, at: Clock = new Date(), /** Part of a no to a whole trade, which has checked for itself. */ denied = false): { card_id: number | null } {
  assertActive(userId);
  return tx(() => {
    const h = load(handoverId);
    if (!h || h.from_id !== userId) throw new NotFoundError("That handover is not one of yours");
    if (h.status !== "done") return { card_id: h.card_id };
    if (h.card_id !== null) assertHome(h.card_id);
    if (!denied) assertNotTheirs(h);
    const card = restore(h, at);
    if (card && h.show_card_id !== null) lentAgain(h.show_card_id);
    const now = card && h.whole ? relist(card, withIt(h)) : card?.id;
    if (h.to_id !== null && h.new_card_id !== null) {
      notify(h.to_id, { kind: "handover", dedupeKey: `handover:${h.id}:again`, href: `/cards/${h.new_card_id}`, text: `${h.from_name || "The person you got it from"} says they have ${h.title} again. If you still have yours, there is nothing to do. If not, remove it from your cards.` });
    }
    return { card_id: now ?? null };
  });
}

/**
 * The giver says that the trade never happened (./trade-happened.ts), so theirs counts again. An entry that nobody has touched goes, with its passport,
 * as if it had never been added. One with a note, a place in a case or a new owner stays, because that is somebody's own work, and is marked as
 * disputed, there and in its passport.
 */
export function copyDenied(userId: number, handoverId: number): void {
  const h = load(handoverId)!, clean = untouched(h), db = getDb();
  if (clean) { db.prepare("DELETE FROM cards WHERE id = ?").run(h.new_card_id); if (h.to_id !== null && h.new_card_id !== null) offSellLists(h.to_id, [h.new_card_id]); }
  haveItAgain(userId, h.id, new Date(), true);
  if (clean) for (const o of [h, ...withIt(h)]) db.prepare("DELETE FROM handovers WHERE id = ?").run(o.id);
  else if (h.new_card_id !== null) disputeMove(h, true);
}
/** "It did after all", or no again: an entry that stayed is disputed or not. */
export function copyStands(deal: string, on: boolean): void {
  const h = getDb().prepare("SELECT * FROM handovers WHERE deal = ? AND status = 'back' AND new_card_id IS NOT NULL").get(deal) as HandoverRow | undefined;
  if (h) disputeMove(h, on);
}

/** Receiver only: it is back with whoever it came from, for sale again if it was. Of a trade, both sides read it there (giveBack in ./trade-happened.ts). `tell` false: they hear it from there. */
export function returnCard(userId: number, cardId: number, at: Clock = new Date(), tell = true): void {
  tx(() => {
    const h = arrivedBy(userId, cardId);
    if (!h) throw new NotFoundError("Nobody handed you that card");
    // What a trade brought may go back at any time: its owner has said yes to it.
    const why = keepsIt(h, msOf(at), tell);
    if (why) throw new ValidationError(why);
    let card = restore(h, at);
    if (!card) {
      card = cardById(copyFor(h.from_id, cardById(cardId)!, { source: h.from_source, key: h.from_key }))!;
      returnPassport(cardId, card.id);
    }
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(cardId);
    offSellLists(userId, [cardId]);
    // From somebody else's case it goes back into that one: that is where it was bought. Its owner hears so (./lent-settle.ts).
    let now = card.id;
    if (h.desk_id !== null && h.show_card_id !== null && cardById(h.card_id)) applyShowCardStatus(h.show_card_id, "available");
    else if (h.whole) now = relist(card, withIt(h));
    if (h.desk_id !== null) notify(h.desk_id, { kind: "handover", dedupeKey: `handover:${h.id}:back`, href: "/my-shows", text: `The buyer gave ${h.title} back. It was in your case for a collector, and they have heard it too.` });
    if (tell) notify(h.from_id, { kind: "handover", dedupeKey: `handover:${h.id}:back`, href: `/cards/${now}`, text: `${h.title} is back in your cards. The buyer gave it back.` });
  });
}
/** The trade that brought them this card: a line of one between two, or a place in one between three. Null: it came another way. */
export function cameBy(userId: number, cardId: number): { trade: number; line: number } | { loop: number; pos: number } | null {
  const h = arrivedBy(userId, cardId), db = getDb();
  if (!h) return null;
  if (h.deal.startsWith("l:")) { const [, loop, pos] = h.deal.split(":").map(Number); return { loop, pos }; }
  return (db.prepare(
    `SELECT t.id AS trade, tc.id AS line FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE (? = 't:' || tc.id OR ? = '' AND tc.card_id = ? AND t.created_at <= ? AND t.status IN ('accepted','completed'))
       AND CASE tc.side WHEN 'vendor' THEN t.attendee_id ELSE t.vendor_id END = ? ORDER BY t.id DESC LIMIT 1`,
  ).get(h.deal, h.deal, h.card_id, h.done_at, userId) as { trade: number; line: number } | undefined) ?? null;
}
const arrivedBy = (userId: number, cardId: number) =>
  getDb().prepare("SELECT h.* FROM handovers h JOIN cards c ON c.id = h.new_card_id WHERE h.new_card_id = ? AND c.owner_id = ? AND h.status = 'done' ORDER BY h.id LIMIT 1").get(cardId, userId) as HandoverRow | undefined;
/** They can say that they gave it back: it is still theirs, and in no case of theirs. */
export function assertReturnable(userId: number, cardId: number): void {
  const h = arrivedBy(userId, cardId), why = h && keepsIt(h, Date.now(), false);
  if (why) throw new ValidationError(why);
}
function keepsIt(h: HandoverRow, now: number, aged = true): string | null {
  if (isHandedOver(h.new_card_id!)) return "You have handed this card on, so it is not yours to give back";
  if (getDb().prepare("SELECT 1 FROM show_cards WHERE card_id = ?").get(h.new_card_id)) return aged ? "This card has been in your own case. Hand it over from there instead" : `${cardById(h.new_card_id)?.name ?? "This card"} is in your own case. Take it out of the case first`;
  return !aged || now - Date.parse(h.done_at) < GIVE_BACK_MS ? null : "You have had this card for more than a month, so it can no longer be given back here";
}

// ---------------------------------------------------------------- the owner's own page

export interface CardJourney {
  /** This row only records a card that went to somebody else. */
  gone: { handover_id: number; at: string; show_name: string; can_take_back: boolean } | null;
  /** It was handed to them, and by whom, as they knew them. */
  from: { name: string; at: string; show_name: string; can_give_back: boolean } | null;
  named: boolean;
}
/** Owner only. */
export function cardJourney(userId: number, cardId: number, at: Clock = new Date()): CardJourney {
  const card = cardById(cardId);
  if (!card || card.owner_id !== userId) throw new NotFoundError("Card not found");
  const gone = getDb().prepare("SELECT * FROM handovers WHERE card_id = ? AND status = 'done' AND whole = 1").get(cardId) as HandoverRow | undefined;
  const from = arrivedBy(userId, cardId);
  const now = msOf(at);
  return {
    gone: gone ? { handover_id: gone.id, at: gone.done_at, show_name: gone.show_name, can_take_back: atDesk(gone) === userId && canTakeBack(gone, now) } : null,
    from: from ? { name: from.from_name || PRIVATE_OWNER, at: from.sold_at, show_name: from.show_name, can_give_back: keepsIt(from, now) === null } : null,
    named: namedInPassports(userId),
  };
}

/** What the new card does for its new owner. */
export interface Arrival {
  card: Card;
  /** Sets they are building where this fills an empty pocket. */
  fills: { set_id: number; name: string; number: string; missing: number }[];
  /** Looking for exactly this: wants to offer as done. */
  wants: Want[];
  /** Copies they had already. This one stays separate, because its passport is its own. */
  others: number;
}
/** Owner only. */
export function arrival(userId: number, cardId: number): Arrival {
  const db = getDb();
  const card = cardById(cardId);
  if (!card || card.owner_id !== userId) throw new NotFoundError("Card not found");
  const fills = myBuiltSets(userId).flatMap((s) => {
    const slot = [...s.have].find(([, c]) => c?.id === cardId)?.[0];
    // `have` holds the oldest copy, so this one being there means there was no other.
    return slot && s.slots ? [{ set_id: s.id, name: s.name, number: slot, missing: s.missing.length }] : [];
  });
  const { text } = db.prepare("SELECT text FROM card_search WHERE card_id = ?").get(cardId) as { text: string };
  // A want never matches its own owner's cards. This one was somebody else's a moment ago.
  const find = wantMatcher([{ card_id: cardId, owner_id: 0, text, grader: card.grader, grade: card.grade } satisfies MatchableCard & { card_id: number }]);
  // Two of the four they need, and the list says so already: they still look for two.
  const counted = new Set((db.prepare("SELECT want_id AS id FROM reservations WHERE requester_id = ? AND want_took > 0 UNION SELECT j.value ->> 0 FROM reservations r, json_each(r.want_also) j WHERE r.requester_id = ? AND r.want_also <> ''").all(userId, userId) as { id: number }[]).map((r) => r.id));
  const wants = (db.prepare("SELECT * FROM wants WHERE user_id = ? AND paused < 2 ORDER BY id").all(userId) as Want[]).filter((w) => find(w).length > 0 && !counted.has(w.id));
  const others = (
    db
      .prepare(
        `SELECT COALESCE(SUM(c.quantity), 0) AS n FROM cards c WHERE c.owner_id = ? AND c.id <> ? AND c.quantity > 0 AND NOT ${HANDED("c")}
           AND c.name = ? COLLATE NOCASE AND c.set_name = ? COLLATE NOCASE AND c.card_number = ? COLLATE NOCASE AND c.variant = ? COLLATE NOCASE
           AND NOT (c.quantity <= 1 AND ${MARKED_GONE("c")})`,
      )
      .get(userId, cardId, card.name, card.set_name, card.card_number, card.variant) as { n: number }
  ).n;
  return { card, fills, wants, others };
}

/** "It is off my want list": only wants of theirs that this card answers. Returns how many went. */
export function finishWants(userId: number, cardId: number, wantIds: readonly number[]): number {
  const { wants } = arrival(userId, cardId);
  const mine = wants.filter((w) => wantIds.includes(w.id));
  for (const w of mine) deleteWant(userId, w.id);
  return mine.length;
}

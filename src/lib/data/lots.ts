// Split the lot: "all 14 of these together, I'm not breaking it up". A vendor groups cards of their case into a lot; ShowSwap finds
// the two to four people at the show who between them want most of it, and brings them to the table together.
//
// Who learns what, and when:
// - Before everybody has said yes: how many people, how many cards. Never who, never which cards, and nothing for the vendor.
// - After that: the group and the vendor see the names and who gets which card.
// Nobody names a price here. The lot's is asked at the table, and how the group shares it is settled there.
//
// ./lot-guard keeps the cards together, ./lot-settle ends what cannot go on, src/lib/lots/split.ts picks the group.
import { wentAs } from "./copies";
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import { findSplit, MAX_LOT_CARDS } from "@/lib/lots/split";
import { clockText } from "@/lib/route";
import type { CaseEntry, Show } from "@/lib/types";
import { visitDays, weekday } from "./bring";
import { matchCalled, type CalledCard } from "./called";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { claimDeal, dealCards } from "./handover";
import { doorsNow, getShowHours, opensOn } from "./hours";
import { asLot, lotReason, lotTags } from "./lot-guard";
import {
  closeLot, dropSeeker, endSplit, lotById, lotCards, lotHref, lotsWhere, openSplit, setSeeker, settleLot, settleLots, settleLotsAt, showOfLot, splitCards, splitPeople, takeOutOf,
  type LotCardRow, type LotRow, type SplitEnd, type SplitPerson, type SplitRow, type SplitStatus,
} from "./lot-settle";
import { settleLoops } from "./loop-settle";
import { meetingTime } from "./loops";
import { getCaseEntries } from "./market";
import { notify, rowKey } from "./notifications";
import { completeReservation, confirmReservation, declineReservation, requestReservation } from "./reservations";
import { comingTo } from "./set-room";
import { getShow } from "./shows";
import { unavailableCollectionCards } from "./trades";
import { applyShowCardStatus, cleanIds, nowIso, tx } from "./util";
import { getRegistration, getVendor } from "./vendors";
import { apartCheck, assertActive, assertReach, closedTo } from "./standing";

export { lotTag, lotTags, type LotTag } from "./lot-guard";
export type { SplitEnd, SplitStatus } from "./lot-settle";
export { MAX_LOT_CARDS };

export const MAX_LOT_NAME = 60;
export const MAX_LOT_NOTE = 140;
/** How long an ask waits for everybody's answer. */
const ANSWER_MINUTES = { live: 2 * 60, upcoming: 48 * 60 };
/** One person is not asked about more lots than this at a time. */
const MAX_ASKED = 3;
/** Opening the show's pages looks for groups at most this often per lot. */
const LOOK_EVERY_MS = 60_000;
/** And for this many lots per visit, those that have waited longest first: everybody else on the site waits while it does. */
const LOOKS_PER_VISIT = 8;
/** Standing lots of one vendor at one show. More than a table has room for. */
export const MAX_LOTS = 30;

const NUMBER = ["No", "One", "Two", "Three"];
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const names = (list: readonly string[]) => (list.length < 3 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const isoAt = (at: Clock) => (at instanceof Date ? at : new Date(at)).toISOString();
const placeOf = (lot: LotRow) => (lot.booth ? `booth ${lot.booth}, ${lot.vendor_name}` : `${lot.vendor_name}’s table`);

function whenText(show: Show, split: Pick<SplitRow, "meet_day" | "meet_minute">, at?: Clock): string {
  if (!split.meet_day || split.meet_minute === null) return "";
  const time = clockText(split.meet_minute);
  return split.meet_day === showToday(show.timezone, at) ? `${time} today` : `${time} on ${weekday(split.meet_day)}`;
}

// ---------------------------------------------------------------- the vendor's lot

function load(lotId: number): LotRow {
  const lot = lotById(lotId);
  if (!lot) throw new NotFoundError("That lot is not here any more");
  return lot;
}
function ownLot(userId: number, lotId: number): LotRow {
  const lot = load(lotId);
  if (lot.vendor_id !== userId) throw new NotAllowedError("That lot belongs to another vendor");
  return lot;
}
function standing(lot: LotRow): LotRow {
  if (lot.status === "sold") throw new ValidationError("This lot has been sold");
  if (lot.status === "off") throw new ValidationError("This lot has been broken up");
  return lot;
}

function text(value: string, max: number, what: string): string {
  const t = value.replace(/\s+/g, " ").trim();
  if (t.length > max) throw new ValidationError(`Keep the ${what} to ${max} characters`);
  return t;
}
function lotName(name: string): string {
  const t = text(name, MAX_LOT_NAME, "name");
  if (!t) throw new ValidationError("Give the lot a name");
  return t;
}

/** These entries of the vendor's own case, if every one of them can go into a lot. Throws with the reason otherwise. */
function lottable(userId: number, showId: number, showCardIds: readonly number[]): CaseEntry[] {
  const ids = cleanIds(showCardIds);
  const entries = getCaseEntries(ids);
  if (entries.length !== ids.length || entries.some((e) => e.vendor_id !== userId || e.show_id !== showId)) throw new NotAllowedError("Only cards in your own case can go in a lot");
  const tags = lotTags(ids);
  const elsewhere = unavailableCollectionCards(entries.map((e) => e.id));
  const promised = promisedCards(ids);
  for (const e of entries) {
    const why = e.lent ? "is not your card, so it cannot go in a lot"
      : tags.has(e.show_card_id) ? lotReason(tags.get(e.show_card_id)!)
      : e.status === "sold" || e.status === "traded" ? `has been ${e.status}`
      : e.status === "reserved" ? "is on hold. Release it first"
      : e.location === "off_site" ? "is not at the show. Mark it as here first"
      : e.intent === "pc" ? "is marked as your personal collection"
      : promised.get(e.show_card_id) ?? elsewhere.get(e.id);
    if (why) throw new ValidationError(`${e.name} ${why}`);
  }
  return entries;
}

/** In a trade or a loop that everybody agreed to. The hold it made may be gone: the vendor can put a card back on sale by hand, and the deal still stands. */
function promisedCards(showCardIds: readonly number[]): Map<number, string> {
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS id, 'trade' AS deal FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN trade_cards tc ON tc.show_card_id = sc.id OR (c.quantity <= 1 AND tc.card_id = c.id)
       JOIN trades t ON t.id = tc.trade_id WHERE t.status = 'accepted' AND sc.id IN (SELECT value FROM json_each(@ids))
       UNION SELECT sc.id, 'three-way trade' FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN loop_legs g ON g.show_card_id = sc.id OR (c.quantity <= 1 AND g.card_id = c.id)
       JOIN loops l ON l.id = g.loop_id WHERE l.status = 'agreed' AND sc.id IN (SELECT value FROM json_each(@ids))`.replaceAll("@ids", "?"),
    )
    .all(JSON.stringify(showCardIds), JSON.stringify(showCardIds)) as { id: number; deal: string }[];
  return new Map(rows.map((r) => [r.id, `is promised in a ${r.deal} you agreed to. Finish that or stop it first`]));
}

/** From now on these cards go together: requests to hold one of them alone are turned down, with the reason. */
function putIn(lot: LotRow, show: Show, entries: readonly CaseEntry[]): void {
  const db = getDb();
  const put = db.prepare("INSERT INTO lot_cards (lot_id, show_card_id, title) VALUES (?, ?, ?)");
  const waiting = db.prepare("SELECT id, created_at, requester_id AS person FROM reservations WHERE show_card_id = ? AND status = 'pending'");
  for (const e of entries) {
    for (const r of waiting.all(e.show_card_id) as { id: number; created_at: string; person: number }[]) {
      declineReservation(lot.vendor_id, r.id, true);
      notify(r.person, {
        kind: "lot", dedupeKey: `lot:hold:${rowKey(r)}`, href: lotHref(show, lot.id),
        text: `${cardTitle(e)}, which you asked ${lot.vendor_name} to hold at ${show.name}, now goes together with others in the lot “${lot.name}”. You can look for somebody to take the rest.`,
      });
    }
    put.run(lot.id, e.show_card_id, cardTitle(e));
  }
}

export interface LotInput { name: string; note?: string; showCardIds: readonly number[] }

/** Vendor only: these cards of your case go together. Returns the lot's id. */
export function makeLot(userId: number, showId: number, input: LotInput, at: Clock = new Date()): number {
  assertActive(userId);
  const show = getShow(showId);
  const reg = show && getRegistration(userId, showId);
  if (!show || !reg) throw new NotAllowedError("Register for this show first");
  if (showPhase(show, at) === "past") throw new ValidationError("This show has ended");
  const name = lotName(input.name);
  const note = text(input.note ?? "", MAX_LOT_NOTE, "line");
  const ids = cleanIds(input.showCardIds);
  if (ids.length < 2) throw new ValidationError("A lot is two cards or more");
  if (ids.length > MAX_LOT_CARDS) throw new ValidationError(`A lot can have up to ${MAX_LOT_CARDS} cards`);
  // The same tap twice makes one lot.
  const same = lotsWhere("l.show_vendor_id = ? AND l.status = 'standing' AND l.name = ?", reg.id, name).find((l) => {
    const have = new Set(lotCards(l.id).map((c) => c.show_card_id));
    return have.size === ids.length && ids.every((id) => have.has(id));
  });
  if (same) return same.id;
  const id = tx(() => {
    if (lotsWhere("l.show_vendor_id = ? AND l.status = 'standing'", reg.id).length >= MAX_LOTS) throw new ValidationError(`You have ${MAX_LOTS} lots at this show, which is the most. Sell one or break one up first`);
    const entries = lottable(userId, showId, ids);
    const now = nowIso();
    const lotId = Number(getDb().prepare("INSERT INTO lots (show_vendor_id, name, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(reg.id, name, note, now, now).lastInsertRowid);
    putIn(load(lotId), show, entries);
    settleLoops(entries.map((e) => e.id)); // a loop nobody has agreed to yet cannot take one card out of a lot
    return lotId;
  });
  lookLater(id, at);
  return id;
}

/** Vendor only. A group that is forming is told that the lot has changed, and looked for again. */
export function addToLot(userId: number, lotId: number, showCardIds: readonly number[], at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const lot = standing(ownLot(userId, lotId));
    const show = openShow(lot, at);
    const have = new Set(lotCards(lotId).map((c) => c.show_card_id));
    const ids = cleanIds(showCardIds).filter((id) => !have.has(id));
    if (!ids.length) return;
    if (have.size + ids.length > MAX_LOT_CARDS) throw new ValidationError(`A lot can have up to ${MAX_LOT_CARDS} cards`);
    const entries = lottable(userId, lot.show_id, ids);
    const split = openSplit(lotId);
    if (split) endSplit(lot, split, "lot", `${lot.vendor_name} put more cards in the lot`, { actor: userId });
    putIn(lot, show, entries);
    getDb().prepare("UPDATE lots SET updated_at = ?, looked_at = '' WHERE id = ?").run(nowIso(), lotId);
    settleLoops(entries.map((e) => e.id));
  });
  lookLater(lotId, at);
}

/** Vendor only. With one card left it is no lot any more. */
export function takeFromLot(userId: number, lotId: number, showCardIds: readonly number[], at: Clock = new Date()): void {
  tx(() => {
    const lot = standing(ownLot(userId, lotId));
    const ids = new Set(cleanIds(showCardIds));
    const gone = lotCards(lotId).filter((c) => c.show_card_id !== null && ids.has(c.show_card_id));
    if (gone.length) takeOutOf(lot, gone, userId);
  });
  lookLater(lotId, at);
}

export function renameLot(userId: number, lotId: number, input: { name: string; note?: string }): void {
  assertActive(userId);
  standing(ownLot(userId, lotId));
  getDb().prepare("UPDATE lots SET name = ?, note = ?, updated_at = ? WHERE id = ?").run(lotName(input.name), text(input.note ?? "", MAX_LOT_NOTE, "line"), nowIso(), lotId);
}

/** Vendor only: the cards can be had one by one again. Doing it twice is the same as once. */
export function breakUpLot(userId: number, lotId: number): void {
  tx(() => {
    const lot = ownLot(userId, lotId);
    if (lot.status === "off") return;
    standing(lot);
    const split = openSplit(lotId);
    if (split) endSplit({ ...lot, status: "off" }, split, "lot", `${lot.vendor_name} broke the lot up, so each card can be had by itself now`, { actor: userId });
    closeLot(lot, "off", `has been broken up. ${lot.vendor_name} sells the cards one by one now.`);
  });
}

/**
 * Vendor only, once at the table: the lot is sold. To the group it was held for, each person's cards are theirs to add to their
 * collection (claimShare), and what nobody claimed is sold without a name to it. To somebody else, the group hears it.
 */
export function sellLot(userId: number, lotId: number, to: { splitId: number } | "other"): void {
  assertActive(userId);
  const sold = tx(() => {
    const lot = ownLot(userId, lotId);
    const split = openSplit(lotId);
    if (lot.status === "sold") return [];
    standing(lot);
    const cards = lotCards(lotId);
    const show = showOfLot(lot);
    const db = getDb();
    if (to === "other") {
      if (split) endSplit({ ...lot, status: "sold" }, split, "lot", "the lot has been sold to somebody else", { actor: userId });
    } else {
      if (split?.id !== to.splitId || split.status !== "held") throw new ValidationError("That group is not on hold any more. Look at the lot again");
      settleLot(lot);
      if (openSplit(lotId)?.id !== split.id) throw new ValidationError("That group is not on hold any more. Look at the lot again");
      db.prepare("UPDATE lot_splits SET status = 'done', updated_at = ? WHERE id = ?").run(nowIso(), split.id);
      db.prepare("DELETE FROM lot_swaps WHERE split_id = ?").run(split.id);
    }
    closeLot(lot, "sold", "has been sold.");
    asLot(() => {
      const holds = new Map(to === "other" || !split ? [] : splitCards(split.id).map((c) => [c.lot_card_id, c.reservation_id]));
      for (const c of cards) {
        const hold = holds.get(c.id);
        wentAs("lot_cards", c.id, hold ? completeReservation(userId, hold, "sold", false, 1).show_card_id : applyShowCardStatus(c.show_card_id!, "sold", { confirmedTo: "declined" }));
      }
    });
    if (split && to !== "other") {
      const shares = splitCards(split.id);
      for (const p of splitPeople(split.id)) {
        const mine = shares.filter((c) => c.user_id === p.user_id).length;
        if (mine) notify(p.user_id, { kind: "lot", dedupeKey: `lot:${split.id}:done`, href: lotHref(show, lotId), text: `“${lot.name}” is yours to share out. Your ${n(mine, "card")} can go straight into My cards: one tap on the lot’s page.` });
      }
    }
    return cards.flatMap((c) => c.card_id ?? []);
  });
  settleLots(sold); // the same single cards in a lot at another show
}

// ---------------------------------------------------------------- finding a group

function openShow(lot: Pick<LotRow, "show_id">, at: Clock): Show {
  const show = getShow(lot.show_id)!;
  if (showPhase(show, at) === "past") throw new ValidationError("This show has ended");
  return show;
}

/** These lots' cards the way ./called matches them to people's want lists, sets and saved cards. */
function matchable(lotIds: readonly number[]): (CalledCard & { lot_card_id: number; lot_id: number })[] {
  return getDb()
    .prepare(
      `SELECT lc.id AS lot_card_id, lc.lot_id AS lot_id, sc.id AS show_card_id, sc.show_vendor_id AS show_vendor_id, c.id AS card_id, '~' AS called_at, c.owner_id AS owner_id,
              c.grader AS grader, c.grade AS grade, c.variant AS variant, t.text AS text, k.set_key AS set_key, k.slot AS slot, k.total AS total
       FROM lot_cards lc JOIN show_cards sc ON sc.id = lc.show_card_id JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id JOIN card_slots k ON k.card_id = c.id
       WHERE lc.lot_id IN (SELECT value FROM json_each(?)) ORDER BY lc.id`,
    )
    // '~' sorts after every time: having been to see the lot already does not mean that they do not want part of it.
    .all(JSON.stringify(lotIds)) as (CalledCard & { lot_card_id: number; lot_id: number })[];
}
/** Lot -> person -> the lot's cards they want, with why. A card they only had a look at is not one. Many lots are matched at once: people's lists are read one time. */
type Wishes = Map<number, { id: number; why: string }[]>;
function wishes(show: Show, lotIds: readonly number[], people: readonly number[]): Map<number, Wishes> {
  const cards = matchable(lotIds);
  // One card can be in one standing lot only.
  const lotCard = new Map(cards.map((c) => [c.show_card_id, c]));
  const out = new Map<number, Wishes>(lotIds.map((id) => [id, new Map()]));
  for (const [person, found] of matchCalled(show, cards, people)) {
    for (const m of found) {
      if (m.kind === "looked") continue;
      const c = lotCard.get(m.show_card_id)!;
      const lot = out.get(c.lot_id)!;
      const mine = lot.get(person);
      if (mine) mine.push({ id: c.lot_card_id, why: m.why }); else lot.set(person, [{ id: c.lot_card_id, why: m.why }]);
    }
  }
  return out;
}

/** The best group in which nobody blocked anybody: when two in it did, it is looked for again without one of them, and without the other. */
function findTogether(cards: readonly number[], wishers: Parameters<typeof findSplit>[1], tries = 6): ReturnType<typeof findSplit> {
  const apart = apartCheck();
  const queue = [wishers];
  let best: ReturnType<typeof findSplit> = null;
  while (queue.length && tries-- > 0) {
    const from = queue.shift()!;
    const found = findSplit(cards, from);
    const ids = found?.shares.map((s) => s.id) ?? [];
    // Fewer left over is better, and the first look has the best of all.
    if (found && best && found.left.length >= best.left.length) continue;
    if (!found || !apart(ids)) { best = found ?? best; continue; }
    const pair = ids.flatMap((a, i) => ids.slice(i + 1).filter((b) => apart([a, b])).map((b) => [a, b]))[0];
    for (const out of pair) queue.push(from.filter((w) => w.id !== out));
  }
  return best;
}

/** Look for a group and ask the people in it. Returns whether one was found. Run it inside a transaction. `known`: who comes to the show and what they want, when several lots are looked at. */
function look(lotId: number, at: Clock, known?: { people: number[]; wishes: Map<number, Wishes> }): boolean {
  const db = getDb();
  const lot = lotById(lotId);
  if (!lot || lot.status !== "standing" || !getShow(lot.show_id) || !getVendor(lot.show_vendor_id)) return false;
  db.prepare("UPDATE lots SET looked_at = ? WHERE id = ?").run(isoAt(at), lotId);
  const show = getShow(lot.show_id)!;
  const phase = showPhase(show, at);
  if (phase === "past" || openSplit(lotId)) return false;
  const cards = lotCards(lotId);
  if (cards.length < 2 || cards.some((c) => c.status !== "available" || c.location === "off_site")) return false;

  const asked = new Map<number, number[]>();
  for (const r of db
    .prepare("SELECT s.user_id AS id, k.lot_card_id AS card FROM lot_seekers s JOIN lot_seeker_cards k ON k.user_id = s.user_id JOIN lot_cards c ON c.id = k.lot_card_id AND c.lot_id = s.lot_id WHERE s.lot_id = ?")
    .all(lotId) as { id: number; card: number }[]) asked.set(r.id, [...(asked.get(r.id) ?? []), r.card]);
  // Asked about this lot before and did not say yes, or the vendor could not hold it for them: once is enough, unless they ask themselves.
  const over = new Set(
    (db.prepare("SELECT p.user_id AS id FROM lot_split_people p JOIN lot_splits s ON s.id = p.split_id WHERE s.lot_id = ? AND (p.answer <> 'yes' OR s.ended = 'vendor')").all(lotId) as { id: number }[]).map((r) => r.id),
  );
  const busy = new Set(
    (db.prepare("SELECT p.user_id AS id FROM lot_split_people p JOIN lot_splits s ON s.id = p.split_id WHERE s.status = 'asking' AND p.answer = '' GROUP BY p.user_id HAVING COUNT(*) >= ?").all(MAX_ASKED) as { id: number }[]).map((r) => r.id),
  );
  // A paused vendor's lot is not offered, and nobody is asked about the lot of somebody they do not deal with.
  const closed = closedTo(lot.vendor_id);
  if (closed.has(lot.vendor_id)) return false;
  for (const id of closed) asked.delete(id);
  const people = (known?.people ?? comingTo(show.id)).filter((id) => id !== lot.vendor_id && !asked.has(id) && !over.has(id) && !busy.has(id) && !closed.has(id));
  const may = new Set(people);
  const found = [...((known?.wishes ?? wishes(show, [lotId], people)).get(lotId) ?? [])].filter(([id]) => may.has(id));
  const wishers = [
    ...[...asked].map(([id, list]) => ({ id, cards: list, asked: true })),
    ...found.map(([id, list]) => ({ id, cards: list.map((c) => c.id) })),
  ];
  const split = findTogether(cards.map((c) => c.id), wishers);
  if (!split) return false;

  const now = isoAt(at);
  const until = new Date(Date.parse(now) + ANSWER_MINUTES[phase === "live" ? "live" : "upcoming"] * 60_000).toISOString();
  const id = Number(db.prepare("INSERT INTO lot_splits (lot_id, size, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(lotId, split.shares.length, until, now, now).lastInsertRowid);
  const person = db.prepare("INSERT INTO lot_split_people (split_id, user_id, wanted) VALUES (?, ?, ?)");
  const card = db.prepare("INSERT INTO lot_split_cards (split_id, lot_card_id, user_id) VALUES (?, ?, ?)");
  const wantedBy = new Map(wishers.map((w) => [w.id, w.cards]));
  for (const s of split.shares) {
    person.run(id, s.id, JSON.stringify(wantedBy.get(s.id)));
    for (const c of s.cards) card.run(id, c, s.id);
  }
  for (const c of split.left) card.run(id, c, null);
  for (const s of split.shares) {
    const c = countsFor(lot, id, s.id);
    notify(s.id, { kind: "lot", dedupeKey: `lot:${id}:ask`, href: lotHref(show, lotId), text: `${asked.has(s.id) ? "Somebody turned up for the rest. " : ""}${askText(c)}` });
  }
  return true;
}
/** After something changed. A search that goes wrong must not undo what the person did. */
function lookLater(lotId: number, at: Clock, known?: Parameters<typeof look>[2]): boolean {
  try {
    return tx(() => look(lotId, at, known));
  } catch (err) {
    console.error("no group could be looked for", err);
    return false;
  }
}

/** Safe on every page view of the show: ends what ran out of time, and looks for groups for a few of the lots that have none. */
export function sweepLots(showId: number, at: Clock = new Date()): void {
  settleLotsAt(showId, at);
  const before = new Date(Date.parse(isoAt(at)) - LOOK_EVERY_MS).toISOString();
  const due = (getDb()
    .prepare(
      `SELECT l.id AS id FROM lots l JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE l.status = 'standing' AND sv.show_id = ? AND sv.removed_at = '' AND l.looked_at < ?
         AND NOT EXISTS (SELECT 1 FROM lot_splits s WHERE s.lot_id = l.id AND s.status IN ('asking','agreed','held')) ORDER BY l.looked_at, l.id LIMIT ?`,
    )
    .all(showId, before, LOOKS_PER_VISIT) as { id: number }[]).map((l) => l.id);
  const show = due.length ? getShow(showId) : null;
  if (!show || showPhase(show, at) === "past") return;
  let known: Parameters<typeof look>[2];
  try {
    const people = comingTo(showId);
    known = { people, wishes: wishes(show, due, people) };
  } catch (err) {
    return console.error("no group could be looked for", err);
  }
  for (const id of due) lookLater(id, at, known);
}

/** What one person is told before everybody has said yes: numbers, and nothing else. */
export interface SplitCounts {
  size: number; place: string;
  /** Cards of the lot they want, and how many of those the split gives them. */
  want: number; get: number;
  others: number;
  /** Cards the others want that this person does not. */
  rest: number;
  /** Cards nobody has claimed. */
  left: number;
}
function countsFor(lot: LotRow, splitId: number, userId: number): SplitCounts {
  const people = splitPeople(splitId);
  const cards = splitCards(splitId);
  const mine = new Set(people.find((p) => p.user_id === userId)!.wanted);
  return {
    size: cards.length, place: lot.booth || `${lot.vendor_name}’s table`, want: mine.size, get: cards.filter((c) => c.user_id === userId).length, others: people.length - 1,
    rest: cards.filter((c) => c.user_id !== null && !mine.has(c.lot_card_id)).length, left: cards.filter((c) => c.user_id === null).length,
  };
}
/** "A lot of 14 at A12 has 5 cards you want. Two other people want 6 of the rest. Want to split it?" */
export function askText(c: SplitCounts): string {
  const who = `${NUMBER[c.others]} other ${c.others === 1 ? "person wants" : "people want"}`;
  return [
    `A lot of ${c.size} at ${c.place} has ${n(c.want, "card")} you want.`,
    c.rest ? `${who} ${c.rest} of the rest.` : `${who} part of it too.`,
    c.get < c.want ? `You would get ${c.get} of yours.` : "",
    "Want to split it?",
  ].filter(Boolean).join(" ");
}

/** "I'd take these, find me someone for the rest." Changing the cards later is the same call. Returns whether a group was found at once. */
export function seekSplit(userId: number, lotId: number, lotCardIds: readonly number[], at: Clock = new Date()): boolean {
  assertActive(userId);
  tx(() => {
    const lot = standing(load(lotId));
    openShow(lot, at);
    if (lot.vendor_id === userId) throw new NotAllowedError("This is your own lot");
    assertReach(userId, lot.vendor_id);
    settleLot(lot, at);
    standing(load(lotId));
    const split = openSplit(lotId);
    if (split && splitPeople(split.id).some((p) => p.user_id === userId)) throw new ValidationError("There is a group for this lot with you in it already");
    const ids = new Set(cleanIds(lotCardIds));
    const mine = lotCards(lotId).filter((c) => ids.has(c.id)).map((c) => c.id);
    if (!mine.length) throw new ValidationError("Pick the cards you would take");
    if (mine.length === lotCards(lotId).length) throw new ValidationError("That is the whole lot. Ask the vendor about it: you do not need anybody else");
    setSeeker(lotId, userId, mine);
  });
  return lookLater(lotId, at);
}
/** Doing it twice is the same as once. */
export function stopSeeking(userId: number, lotId: number): void {
  tx(() => dropSeeker(lotId, userId));
}

// ---------------------------------------------------------------- the group

/** The split, its lot and the people in it, looked at again first. Throws unless this person is one of them. */
function member(userId: number, splitId: number, at: Clock): { lot: LotRow; split: SplitRow; people: SplitPerson[]; show: Show } {
  const read = () => getDb().prepare("SELECT * FROM lot_splits WHERE id = ?").get(splitId) as SplitRow | undefined;
  const first = read();
  if (!first || !splitPeople(splitId).some((p) => p.user_id === userId)) throw new NotFoundError("That group is not one of yours");
  settleLot(load(first.lot_id), at);
  const split = read();
  const lot = load(first.lot_id);
  return { lot, split: split!, people: splitPeople(splitId), show: showOfLot(lot) };
}
/** Settling may have ended the group, and that has to stay even though the tap that found out is refused. */
function inGroup<T>(userId: number, splitId: number, at: Clock, work: (g: ReturnType<typeof member>) => T): T {
  tx(() => { member(userId, splitId, at); });
  return tx(() => work(member(userId, splitId, at)));
}
const isOff = (s: SplitRow): never => { throw new ValidationError(s.status === "done" ? "This lot has been sold to your group" : "This group is off. Look at the lot again"); };

/** Yes, or not for me. Everybody's yes brings them together. The same answer twice is the same as once. */
export function answerSplit(userId: number, splitId: number, yes: boolean, at: Clock = new Date()): SplitStatus {
  if (yes) assertActive(userId);
  if (!yes) { leaveSplit(userId, splitId, at); return "off"; }
  return inGroup(userId, splitId, at, ({ lot, split, people, show }) => {
    if (split.status === "agreed" || split.status === "held" || split.status === "done") return split.status;
    if (split.status === "off") isOff(split);
    const db = getDb();
    db.prepare("UPDATE lot_split_people SET answer = 'yes' WHERE split_id = ? AND user_id = ?").run(splitId, userId);
    if (people.some((p) => p.user_id !== userId && p.answer !== "yes")) return "asking";
    const meet = meetingTime(show, at);
    db.prepare("UPDATE lot_splits SET status = 'agreed', meet_day = ?, meet_minute = ?, updated_at = ? WHERE id = ?").run(meet.day, meet.minute, nowIso(), splitId);
    const when = whenText(show, { meet_day: meet.day, meet_minute: meet.minute }, at);
    const cards = splitCards(splitId);
    for (const p of people) {
      dropSeeker(lot.id, p.user_id);
      if (p.user_id === userId) continue;
      const others = names(people.filter((o) => o.user_id !== p.user_id).map((o) => o.name));
      notify(p.user_id, {
        kind: "lot", dedupeKey: `lot:${splitId}:agreed`, href: lotHref(show, lot.id),
        text: `Everybody is in: you split “${lot.name}” with ${others}. Meet at ${placeOf(lot)}, ${when}. You get ${n(cards.filter((c) => c.user_id === p.user_id).length, "card")}.`,
      });
    }
    notify(lot.vendor_id, {
      kind: "lot", dedupeKey: `lot:${splitId}:agreed`, href: lotHref(show, lot.id),
      text: `${names(people.map((p) => p.name))} want to take your lot “${lot.name}” between them. They come to your table at ${when}. Hold it for them?`,
    });
    return "agreed";
  });
}

/** Not for me, or not any more. It ends the group for everybody, and the others go on waiting for new people. */
export function leaveSplit(userId: number, splitId: number, at: Clock = new Date()): void {
  const lotId = inGroup(userId, splitId, at, ({ lot, split }) => {
    if (split.status === "done") isOff(split);
    if (split.status === "off") return null;
    getDb().prepare("UPDATE lot_split_people SET answer = 'no' WHERE split_id = ? AND user_id = ?").run(splitId, userId);
    dropSeeker(lot.id, userId);
    endSplit(lot, split, "person", "somebody cannot make it", { actor: userId });
    return lot.id;
  });
  if (lotId) lookLater(lotId, at);
}

const nowTogether = (s: SplitRow) => { if (s.status === "asking") throw new ValidationError("Not everybody has answered yet"); if (s.status !== "agreed" && s.status !== "held") isOff(s); };

/** Write down who gets a card. While the lot is held, the hold on it moves to that person's name. */
function give(lot: LotRow, show: Show, split: SplitRow, lotCardId: number, to: number | null): void {
  const db = getDb();
  db.prepare("DELETE FROM lot_swaps WHERE split_id = ? AND (give = ? OR get = ?)").run(split.id, lotCardId, lotCardId);
  if (split.status === "held") {
    const card = lotCards(lot.id).find((c) => c.id === lotCardId)!;
    const now = splitCards(split.id).find((c) => c.lot_card_id === lotCardId)!;
    asLot(() => {
      if (now.reservation_id !== null) declineReservation(lot.vendor_id, now.reservation_id, true);
      else applyShowCardStatus(card.show_card_id!, "available");
      hold(lot, show, split, card, to);
    });
  }
  db.prepare("UPDATE lot_split_cards SET user_id = ? WHERE split_id = ? AND lot_card_id = ?").run(to, split.id, lotCardId);
}

/**
 * Hand one of your cards to somebody in the group, put it back with the unclaimed ones (null), or take an unclaimed one yourself.
 * Everybody sees the new split at once. Tapping twice is the same as once.
 */
export function passLotCard(userId: number, splitId: number, lotCardId: number, to: number | null, at: Clock = new Date()): void {
  assertActive(userId);
  inGroup(userId, splitId, at, ({ lot, split, people, show }) => {
    nowTogether(split);
    if (to !== null && !people.some((p) => p.user_id === to)) throw new NotAllowedError("That person is not in your group");
    const card = splitCards(splitId).find((c) => c.lot_card_id === lotCardId);
    if (!card) throw new NotFoundError("That card is not in the lot");
    if (card.user_id === to) return;
    if (to !== null && to !== userId) assertReach(userId, to);
    if (card.user_id === null ? to !== userId : card.user_id !== userId) throw new ValidationError("That card has moved in the meantime. Look at the split again");
    give(lot, show, split, lotCardId, to);
    if (to !== null && to !== userId) {
      const me = people.find((p) => p.user_id === userId)!.name;
      const title = lotCards(lot.id).find((c) => c.id === lotCardId)!.title;
      notify(to, { kind: "lot", dedupeKey: `lot:${splitId}:card:${lotCardId}:${userId}`, href: lotHref(show, lot.id), text: `${me} passed you ${title} in the split of “${lot.name}”.` });
    }
  });
}

/** "My X for your Y." One offer at a time: a new one takes the place of the old. */
export function offerSwap(userId: number, splitId: number, giveId: number, getId: number, at: Clock = new Date()): void {
  assertActive(userId);
  inGroup(userId, splitId, at, ({ lot, split, people, show }) => {
    nowTogether(split);
    const cards = splitCards(splitId);
    const mine = cards.find((c) => c.lot_card_id === giveId);
    const theirs = cards.find((c) => c.lot_card_id === getId);
    if (mine?.user_id !== userId || !theirs || theirs.user_id === null || theirs.user_id === userId) throw new ValidationError("One of those cards has moved in the meantime. Look at the split again");
    assertReach(userId, theirs.user_id);
    getDb()
      .prepare("INSERT INTO lot_swaps (split_id, from_id, to_id, give, get) VALUES (?, ?, ?, ?, ?) ON CONFLICT (split_id, from_id) DO UPDATE SET to_id = excluded.to_id, give = excluded.give, get = excluded.get")
      .run(splitId, userId, theirs.user_id, giveId, getId);
    const title = new Map(lotCards(lot.id).map((c) => [c.id, c.title]));
    notify(theirs.user_id, {
      kind: "lot", dedupeKey: `lot:${splitId}:swap:${userId}:${giveId}:${getId}`, href: lotHref(show, lot.id),
      text: `${people.find((p) => p.user_id === userId)!.name} would swap ${title.get(giveId)} for your ${title.get(getId)} in the split of “${lot.name}”.`,
    });
  });
}
export function takeBackSwap(userId: number, splitId: number): void {
  getDb().prepare("DELETE FROM lot_swaps WHERE split_id = ? AND from_id = ?").run(splitId, userId);
}
/** The person asked answers exactly the swap they were shown. */
export function answerSwap(userId: number, splitId: number, offer: { from: number; give: number; get: number }, yes: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  inGroup(userId, splitId, at, ({ lot, split, show }) => {
    nowTogether(split);
    const db = getDb();
    const found = db.prepare("SELECT 1 FROM lot_swaps WHERE split_id = ? AND from_id = ? AND to_id = ? AND give = ? AND get = ?").get(splitId, offer.from, userId, offer.give, offer.get);
    if (!found) {
      const cards = splitCards(splitId);
      if (!yes || cards.find((c) => c.lot_card_id === offer.give)?.user_id === userId) return; // the second tap
      throw new ValidationError("That swap is not on offer any more");
    }
    if (yes) {
      // give() clears every offer around these two cards, this one too. The cards have not moved since, or it would be gone.
      give(lot, show, split, offer.give, userId);
      give(lot, show, split, offer.get, offer.from);
    } else db.prepare("DELETE FROM lot_swaps WHERE split_id = ? AND from_id = ?").run(splitId, offer.from);
  });
}

/** Times the group can meet at: on the hour and the half, while the doors are open, over the next days of the show. */
export function meetingChoices(show: Show, at: Clock = new Date()): { value: string; label: string }[] {
  const today = showToday(show.timezone, at);
  const doors = doorsNow(show, at);
  const hours = getShowHours(show);
  return visitDays(show, at).slice(0, 3).flatMap((day) => {
    const no = Math.round((Date.parse(day) - Date.parse(show.starts_on)) / 86_400_000);
    const opens = (doors?.demo && day === today ? doors.opens : opensOn(show, day)) ?? 10 * 60;
    const closes = (doors?.demo && day === today ? doors.closes : hours[no]?.closes) ?? 17 * 60;
    const out: { value: string; label: string }[] = [];
    for (let m = Math.ceil(opens / 30) * 30; m <= Math.min(closes - 15, 1439); m += 30) {
      if (day === today && doors && m < doors.now + 5) continue;
      out.push({ value: `${day}|${m}`, label: day === today ? `${clockText(m)} today` : `${weekday(day)}, ${clockText(m)}` });
    }
    return out;
  });
}
/** Anybody in the group can move the time. The others hear it, and so does the vendor once the lot is held. */
export function setMeeting(userId: number, splitId: number, choice: string, at: Clock = new Date()): void {
  assertActive(userId);
  inGroup(userId, splitId, at, ({ lot, split, people, show }) => {
    nowTogether(split);
    if (!meetingChoices(show, at).some((c) => c.value === choice)) throw new ValidationError("Pick a time from the list");
    const [day, m] = choice.split("|");
    if (split.meet_day === day && split.meet_minute === Number(m)) return;
    const next = { meet_day: day, meet_minute: Number(m) };
    const db = getDb();
    db.prepare("UPDATE lot_splits SET meet_day = ?, meet_minute = ?, updated_at = ? WHERE id = ?").run(day, next.meet_minute, nowIso(), splitId);
    db.prepare("UPDATE reservations SET eta = ? WHERE status = 'confirmed' AND id IN (SELECT reservation_id FROM lot_split_cards WHERE split_id = ?)").run(eta(next), splitId);
    const text = `${people.find((p) => p.user_id === userId)!.name} moved the time for “${lot.name}”: ${whenText(show, next, at)} at ${lot.booth ? `booth ${lot.booth}` : lot.vendor_name}.`;
    for (const id of [...people.map((p) => p.user_id), lot.vendor_id]) {
      if (id !== userId) notify(id, { kind: "lot", dedupeKey: `lot:${splitId}:time:${choice}`, href: lotHref(show, lot.id), text });
    }
  });
}

/** Each person adds exactly the cards that were theirs in the split, through the ordinary handover. Returns how many are new. */
export function claimShare(userId: number, splitId: number, at: Clock = new Date()): number {
  const refs = new Set(splitCards(splitId).filter((c) => c.user_id === userId && c.reservation_id !== null).map((c) => c.reservation_id!));
  const deals = dealCards(userId, at).filter((d) => d.kind === "reservation" && refs.has(d.ref));
  if (!deals.length) throw new NotFoundError("There is nothing for you to add from this lot");
  return tx(() => deals.filter((d) => d.card_id === null && claimDeal(userId, d.deal, at).fresh).length);
}

// ---------------------------------------------------------------- the vendor and the group

const eta = (s: { meet_day: string; meet_minute: number | null }) => (s.meet_minute === null ? "" : `${weekday(s.meet_day)} ${clockText(s.meet_minute)}`);

/** One card of a held lot: in the name of the person who gets it, by the ordinary rules, or simply set aside when nobody has claimed it. */
function hold(lot: LotRow, show: Show, split: SplitRow, card: LotCardRow, person: number | null): void {
  const db = getDb();
  let id: number | null = null;
  if (person === null) applyShowCardStatus(card.show_card_id!, "reserved");
  else {
    id = confirmReservation(lot.vendor_id, requestReservation(person, card.show_card_id!, `Part of the lot “${lot.name}”`, eta(split), true).id, true).id;
    db.prepare("INSERT OR IGNORE INTO lot_holds (reservation_id, split_id) VALUES (?, ?)").run(id, split.id);
  }
  db.prepare("UPDATE lot_split_cards SET reservation_id = ? WHERE split_id = ? AND lot_card_id = ?").run(id, split.id, card.id);
}

function asVendor<T>(userId: number, splitId: number, at: Clock, work: (g: { lot: LotRow; split: SplitRow; show: Show }) => T): T {
  const read = () => getDb().prepare("SELECT * FROM lot_splits WHERE id = ?").get(splitId) as SplitRow | undefined;
  const first = read();
  // Until everybody has said yes, a vendor is not told that there is anybody.
  if (!first || first.status === "asking" || !first.meet_day) throw new NotFoundError("There is no group for that lot");
  const lot = ownLot(userId, first.lot_id);
  tx(() => settleLot(lot, at));
  return tx(() => work({ lot: load(lot.id), split: read()!, show: showOfLot(lot) }));
}

/** Vendor only: the whole lot is held for the group. Twice is the same as once. */
export function holdLot(userId: number, splitId: number, at: Clock = new Date()): void {
  assertActive(userId);
  asVendor(userId, splitId, at, ({ lot, split, show }) => {
    if (split.status === "held") return;
    if (split.status !== "agreed") isOff(split);
    openShow(lot, at);
    const db = getDb();
    db.prepare("UPDATE lot_splits SET status = 'held', updated_at = ? WHERE id = ?").run(nowIso(), splitId);
    const cards = new Map(lotCards(lot.id).map((c) => [c.id, c]));
    asLot(() => { for (const c of splitCards(splitId)) hold(lot, show, { ...split, status: "held" }, cards.get(c.lot_card_id)!, c.user_id); });
    for (const p of splitPeople(splitId)) {
      notify(p.user_id, { kind: "lot", dedupeKey: `lot:${splitId}:held`, href: lotHref(show, lot.id), text: `${lot.vendor_name} is holding “${lot.name}” for your group. Be at ${placeOf(lot)} at ${whenText(show, split, at)}.` });
    }
  });
}
/** Vendor only: not this time, or nobody came. The lot stands, and nothing in it is held any more. */
export function letGroupGo(userId: number, splitId: number, at: Clock = new Date()): void {
  const lotId = asVendor(userId, splitId, at, ({ lot, split }) => {
    if (split.status === "done") isOff(split);
    if (split.status === "off") return null;
    endSplit(lot, split, "vendor", split.status === "held" ? `${lot.vendor_name} is no longer holding the lot` : `${lot.vendor_name} cannot hold it for you. You can still ask at the table`, { actor: userId });
    return lot.id;
  });
  if (lotId) lookLater(lotId, at);
}

// ---------------------------------------------------------------- what pages show

export interface LotCard { id: number; show_card_id: number | null; title: string; entry: CaseEntry | null }
export interface LotSummary {
  id: number; name: string; note: string; status: LotRow["status"]; size: number; show_vendor_id: number; vendor_id: number; vendor_name: string; booth: string; cards: LotCard[];
  /** People who said themselves that they would take part of it. A number, for everybody. */
  seekers: number;
}
export interface SplitView {
  id: number; status: SplitStatus; ended: SplitEnd; ended_text: string;
  counts: SplitCounts | null;
  my_answer: "" | "yes" | "no";
  yes: number; size: number;
  answer_by: string;
  /** From here on only once everybody has said yes. */
  people: { id: number; name: string; me: boolean; cards: number[] }[];
  left: number[];
  when: string; choice: string;
  swaps: { from: number; from_name: string; to: number; to_name: string; give: number; get: number }[];
  /** Sold to the group: this person's cards that are not in their collection yet. */
  to_add: number; added: number;
}
export interface LotPage {
  lot: LotSummary; show: Show; i_am_vendor: boolean; past: boolean;
  /** Lot card id -> why this person wants it. */
  wants: Record<number, string>;
  /** What they said they would take. Null: they are not looking for anybody. */
  seeking: number[] | null;
  split: SplitView | null;
}

function summaries(lots: readonly LotRow[]): LotSummary[] {
  const rows = new Map(lots.map((l) => [l.id, lotCards(l.id)]));
  const entries = new Map(getCaseEntries([...rows.values()].flat().flatMap((c) => c.show_card_id ?? [])).map((e) => [e.show_card_id, e]));
  const seekers = getDb().prepare("SELECT COUNT(*) AS n FROM lot_seekers WHERE lot_id = ?");
  return lots.map((l) => {
    const cards = rows.get(l.id)!.map((c) => ({ id: c.id, show_card_id: c.show_card_id, title: c.title, entry: entries.get(c.show_card_id ?? 0) ?? null }));
    const { id, name, note, status, show_vendor_id, vendor_id, vendor_name, booth } = l;
    return { id, name, note, status, size: cards.length, show_vendor_id, vendor_id, vendor_name, booth, cards, seekers: (seekers.get(id) as { n: number }).n };
  });
}
/** The lots standing in one case. Public. */
export const caseLots = (showVendorId: number): LotSummary[] => summaries(lotsWhere("l.show_vendor_id = ? AND l.status = 'standing'", showVendorId));
/** Every lot standing at a show. Public. */
export const showLots = (showId: number): LotSummary[] => summaries(lotsWhere("sv.show_id = ? AND sv.removed_at = '' AND l.status = 'standing'", showId));
export function countLots(showId: number): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM lots l JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE sv.show_id = ? AND sv.removed_at = '' AND l.status = 'standing'").get(showId) as { n: number }).n;
}

function splitView(lot: LotRow, show: Show, split: SplitRow, userId: number, at: Clock): SplitView {
  const people = splitPeople(split.id);
  const me = people.find((p) => p.user_id === userId);
  const cards = splitCards(split.id);
  // meet_day is written the moment the last person says yes, and stays when the group ends later.
  const together = split.meet_day !== "" && split.status !== "off";
  const nameOf = new Map(people.map((p) => [p.user_id, p.name]));
  const refs = new Set(cards.filter((c) => c.user_id === userId).map((c) => c.reservation_id));
  const deals = split.status === "done" && me ? dealCards(userId, at).filter((d) => d.kind === "reservation" && refs.has(d.ref)) : [];
  const until = new Date(split.expires_at);
  const untilDay = showToday(show.timezone, until);
  return {
    id: split.id, status: split.status, ended: split.ended, ended_text: split.ended_text,
    counts: me ? countsFor(lot, split.id, userId) : null, my_answer: me?.answer ?? "",
    yes: people.filter((p) => p.answer === "yes").length, size: split.size,
    answer_by: split.status === "asking" ? answerBy(show, until, untilDay, at) : "",
    people: together ? people.map((p) => ({ id: p.user_id, name: p.name, me: p.user_id === userId, cards: cards.filter((c) => c.user_id === p.user_id).map((c) => c.lot_card_id) })) : [],
    left: together ? cards.filter((c) => c.user_id === null).map((c) => c.lot_card_id) : [],
    when: together ? whenText(show, split, at) : "", choice: together ? `${split.meet_day}|${split.meet_minute}` : "",
    swaps: together && me
      ? (getDb().prepare("SELECT from_id, to_id, give, get FROM lot_swaps WHERE split_id = ? AND ? IN (from_id, to_id) ORDER BY from_id").all(split.id, userId) as { from_id: number; to_id: number; give: number; get: number }[])
          .map((s) => ({ from: s.from_id, from_name: nameOf.get(s.from_id)!, to: s.to_id, to_name: nameOf.get(s.to_id)!, give: s.give, get: s.get }))
      : [],
    to_add: deals.filter((d) => d.card_id === null).length, added: deals.filter((d) => d.card_id !== null).length,
  };
}
function answerBy(show: Show, until: Date, day: string, at: Clock): string {
  const time = new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, hour: "numeric", minute: "2-digit" }).format(until);
  return day === showToday(show.timezone, at) ? `${time} today` : `${time} on ${weekday(day)}`;
}

/** The latest group for this lot that this person may see: their own, or for the vendor one that everybody in it has agreed to. */
function visibleSplit(lot: LotRow, userId: number): SplitRow | undefined {
  const sql = lot.vendor_id === userId
    ? "SELECT s.* FROM lot_splits s WHERE s.lot_id = ? AND s.meet_day <> '' AND ? > 0 ORDER BY s.id DESC LIMIT 1"
    : "SELECT s.* FROM lot_splits s JOIN lot_split_people p ON p.split_id = s.id WHERE s.lot_id = ? AND p.user_id = ? ORDER BY s.id DESC LIMIT 1";
  return getDb().prepare(sql).get(lot.id, userId) as SplitRow | undefined;
}

/** A lot's page. Null when there is no such lot at this show. */
export function getLotPage(userId: number | null, showId: number, lotId: number, at: Clock = new Date()): LotPage | null {
  let lot = lotById(lotId);
  if (!lot || lot.show_id !== showId || !getVendor(lot.show_vendor_id)) return null;
  try { tx(() => settleLot(lot!, at)); } catch (err) { console.error("lot could not be settled", err); }
  lot = lotById(lotId)!;
  const show = getShow(showId)!;
  const out: LotPage = { lot: summaries([lot])[0], show, i_am_vendor: lot.vendor_id === userId, past: showPhase(show, at) === "past", wants: {}, seeking: null, split: null };
  if (userId === null) return out;
  const split = visibleSplit(lot, userId);
  if (split) out.split = splitView(lot, show, split, userId, at);
  if (out.i_am_vendor || lot.status !== "standing") return out;
  for (const w of wishes(show, [lotId], [userId]).get(lotId)?.get(userId) ?? []) out.wants[w.id] = w.why;
  const mine = getDb().prepare("SELECT k.lot_card_id AS id FROM lot_seeker_cards k JOIN lot_cards c ON c.id = k.lot_card_id WHERE c.lot_id = ? AND k.user_id = ? ORDER BY k.lot_card_id").all(lotId, userId) as { id: number }[];
  if (mine.length) out.seeking = mine.map((r) => r.id);
  return out;
}

export interface MySplit { lot_id: number; name: string; show: string; slug: string; status: SplitStatus; answered: boolean; seeking: boolean }
/** Groups this person is in or waiting for, at every show that is not over: for the page Holds. */
export function mySplits(userId: number): MySplit[] {
  const AT = "l.id AS lot_id, l.name AS name, s.name AS show, s.slug AS slug, s.starts_on, s.ends_on, s.timezone", LOT = "JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN shows s ON s.id = sv.show_id", UP = "s.removed_at = ''";
  const rows = getDb().prepare(
    `SELECT ${AT}, g.status AS status, p.answer = 'yes' AS answered, 0 AS seeking FROM lot_split_people p JOIN lot_splits g ON g.id = p.split_id JOIN lots l ON l.id = g.lot_id ${LOT}
     WHERE p.user_id = ? AND g.status IN ('asking','agreed','held') AND ${UP}
     UNION ALL SELECT ${AT}, 'asking', 1, 1 FROM lot_seekers k JOIN lots l ON l.id = k.lot_id ${LOT} WHERE k.user_id = ? AND l.status = 'standing' AND ${UP}`,
  ).all(userId, userId) as (Omit<MySplit, "answered" | "seeking"> & Pick<Show, "starts_on" | "ends_on" | "timezone"> & { answered: number; seeking: number })[];
  // In a group: that says more than that they were looking for one.
  return rows.filter((r) => showPhase(r) !== "past" && (!r.seeking || !rows.some((o) => !o.seeking && o.lot_id === r.lot_id))).map(({ lot_id, name, show, slug, status, ...r }) => ({ lot_id, name, show, slug, status, answered: Boolean(r.answered), seeking: Boolean(r.seeking) }));
}
/** Vendor: groups that everybody has agreed to and that wait for "hold it". */
export function groupsWaiting(userId: number, showId: number): { lot_id: number; name: string; status: "agreed" | "held"; when: string }[] {
  const show = getShow(showId)!;
  const rows = getDb()
    .prepare(
      `SELECT l.id AS lot_id, l.name AS name, s.status AS status, s.meet_day AS meet_day, s.meet_minute AS meet_minute
       FROM lot_splits s JOIN lots l ON l.id = s.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id
       WHERE sv.user_id = ? AND sv.show_id = ? AND s.status IN ('agreed','held') ORDER BY s.status = 'held', s.id`,
    )
    .all(userId, showId) as { lot_id: number; name: string; status: "agreed" | "held"; meet_day: string; meet_minute: number | null }[];
  return rows.map((r) => ({ lot_id: r.lot_id, name: r.name, status: r.status, when: whenText(show, r) }));
}

/** Holds that are part of a lot, so that a list of holds can show the lot once instead: reservation id -> the lot. */
export function lotOfHolds(reservationIds: readonly number[]): Map<number, { lot_id: number; name: string; show_slug: string; status: SplitStatus }> {
  const rows = getDb()
    .prepare(
      `SELECT h.reservation_id AS id, l.id AS lot_id, l.name AS name, s.slug AS show_slug, p.status AS status FROM lot_holds h JOIN lot_splits p ON p.id = h.split_id
       JOIN lots l ON l.id = p.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE h.reservation_id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(reservationIds)) as { id: number; lot_id: number; name: string; show_slug: string; status: SplitStatus }[];
  return new Map(rows.map((r) => [r.id, r]));
}

export interface LotStop {
  id: number; lot_id: number; name: string; size: number; since: string; held: boolean;
  /** A card of the lot: it stands for the booth to walk to. */
  card: number;
  /** Every show card of the lot. The holds on them are this one stop. */
  cards: number[];
  mine: number; others: string[]; day: string; minute: number;
}
/** Data-layer use: agreed and held groups at a show, for one person who has to walk to the lot's booth. */
export function lotStops(userId: number, showId: number): LotStop[] {
  const rows = getDb()
    .prepare(
      `SELECT s.* FROM lot_splits s JOIN lot_split_people p ON p.split_id = s.id JOIN lots l ON l.id = s.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id
       WHERE p.user_id = ? AND sv.show_id = ? AND s.status IN ('agreed','held') ORDER BY s.meet_day, s.meet_minute, s.id`,
    )
    .all(userId, showId) as SplitRow[];
  return rows.flatMap((s): LotStop[] => {
    const lot = lotById(s.lot_id)!;
    const cards = lotCards(s.lot_id).flatMap((c) => c.show_card_id ?? []);
    const shares = splitCards(s.id);
    if (!cards.length || s.meet_minute === null) return [];
    return [{
      id: s.id, lot_id: lot.id, name: lot.name, size: cards.length, since: s.updated_at, held: s.status === "held", card: cards[0], cards,
      mine: shares.filter((c) => c.user_id === userId).length, others: splitPeople(s.id).filter((p) => p.user_id !== userId).map((p) => p.name), day: s.meet_day, minute: s.meet_minute,
    }];
  });
}
/** What became of the last group a person met with over this card, if there was one. */
export function lotOutcome(userId: number, showCardId: number): SplitStatus | null {
  const r = getDb()
    .prepare(
      `SELECT s.status AS status FROM lot_splits s JOIN lot_split_people p ON p.split_id = s.id JOIN lot_cards c ON c.lot_id = s.lot_id
       WHERE c.show_card_id = ? AND p.user_id = ? AND s.meet_day <> '' ORDER BY s.id DESC LIMIT 1`,
    )
    .get(showCardId, userId) as { status: SplitStatus } | undefined;
  return r?.status ?? null;
}

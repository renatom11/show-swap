// One card, two cases of the same vendor, and shows that share a date. It cannot be at both. The site asks, before anything is saved, and does
// not guess and not refuse: "Take them to Toledo", "Leave them at Great Lakes", "Decide later".
//  - The rule is here, and the one way into a case (addCardsToCase in ./case.ts) goes through it. Without an answer it throws SameDayError with
//    the question in it, and nothing was saved. Whoever has the answer calls saying(answer, …) around whatever puts the cards in.
//  - "Decide later" is no state. Undecided is a card whose cases show more copies on one day than there are, and that is read from the cases.
//  - Several copies: show_cards.part says how many of them a case shows (./part.ts).
//  - The last free copy is on hold at one show: it is on hold at the other too (show_cards.away, holdsAcross), and free again when that ends.
//  - Shows that are over or called off, and cases that were taken down, do not count. Other days are normal, and nobody reads a word.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { SameAnswer, SameAsk, SameCase } from "@/lib/same-day";
import { sameSays } from "@/lib/same-day";
import type { CaseEntry, Show } from "@/lib/types";
import { removeManyFromCase } from "./case";
import { holdsFor } from "./copies";
import { ValidationError } from "./errors";
import { shownOf, shownSql } from "./part";
import { cardsIn, isAtTable, listedIn } from "./sheets";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

/** Nothing was saved: they are asked first. The message is for a page that has no buttons for it. */
export class SameDayError extends ValidationError {
  constructor(readonly ask: SameAsk) {
    super(sameSays(ask));
    this.name = "SameDayError";
  }
}

interface Place { reg: number; user: number; show_id: number; slug: string; name: string; starts_on: string; ends_on: string; timezone: string }
/** Cases that count, of these vendors. */
function placesOf(userIds: readonly number[], at?: Clock): Place[] {
  return (getDb().prepare(
    `SELECT sv.id AS reg, sv.user_id AS user, s.id AS show_id, s.slug AS slug, s.name AS name, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone
     FROM json_each(?) j CROSS JOIN show_vendors sv ON sv.user_id = j.value JOIN shows s ON s.id = sv.show_id WHERE sv.removed_at = '' AND s.removed_at = '' AND s.called_off = '' ORDER BY s.starts_on, s.id`,
  ).all(JSON.stringify([...new Set(userIds)])) as Place[]).filter((p) => showPhase(p, at) !== "past");
}
type Days = Pick<Show, "starts_on" | "ends_on">;
/** The days two shows share, or null. */
export function sharedDays(a: Days, b: Days): { from: string; to: string } | null {
  const from = a.starts_on > b.starts_on ? a.starts_on : b.starts_on, to = a.ends_on < b.ends_on ? a.ends_on : b.ends_on;
  return from <= to ? { from, to } : null;
}
/** This case and the vendor's others that share a date with it. No others: there is nothing to ask, and nothing more is read. */
function around(userId: number, showId: number, at?: Clock): { here: Place; others: Place[] } | null {
  const all = placesOf([userId], at), here = all.length > 1 ? all.find((p) => p.show_id === showId) : undefined, others = here ? all.filter((p) => p !== here && sharedDays(p, here)) : [];
  return others.length ? { here: here!, others } : null;
}

interface Row { id: number; reg: number; card: number; n: number; q: number }
/** What stands in these cases of these cards, to be had there. */
const rowsOf = (regs: readonly number[], cardIds: readonly number[]) => getDb().prepare(
  `SELECT sc.id AS id, sc.show_vendor_id AS reg, sc.card_id AS card, ${shownSql()} AS n, c.quantity AS q FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN cards c ON c.id = sc.card_id
   WHERE sc.show_vendor_id IN (SELECT value FROM json_each(?)) AND sc.lent = 0 AND sc.status IN ('available','reserved') AND sc.location <> 'off_site'`,
).all(JSON.stringify(cardIds), JSON.stringify(regs)) as Row[];
/** Of the others, those with which this one shows more copies on one day than there are. */
function clash(here: Place, rows: readonly Row[], places: ReadonlyMap<number, Place>): Place[] {
  const mine = rows.find((r) => r.reg === here.reg), all = rows.map((r) => ({ p: places.get(r.reg)!, n: r.n }));
  if (!mine || rows.length < 2) return [];
  // The most of them stand somewhere on a day when one of the shows begins.
  const full = all.map((x) => x.p.starts_on).filter((d) => d <= here.ends_on).map((d) => (d < here.starts_on ? here.starts_on : d))
    .filter((d) => all.reduce((n, x) => n + (x.p.starts_on <= d && d <= x.p.ends_on ? x.n : 0), 0) > mine.q);
  return all.filter((x) => x.p !== here && full.some((d) => x.p.starts_on <= d && d <= x.p.ends_on)).map((x) => x.p);
}

let said: SameAnswer | undefined;
/** What they answered, for everything that `put` puts into a case. Not asked yet: undefined, and then it is asked. */
export function saying<T>(answer: SameAnswer | undefined, put: () => T): T {
  const before = said;
  said = answer;
  try { return put(); } finally { said = before; }
}

/**
 * These cards are on their way into this case. Throws the question when some are in a case that shares a date. Otherwise which of them stay out,
 * and what is left to do once the others are in.
 */
export function onTheWay(userId: number, showId: number, all: readonly number[], /** Is it really on its way in: not in there, not sold. */ comes: (cardId: number) => boolean = () => true): { stay: ReadonlySet<number>; settle: () => void } | null {
  const a = all.length ? around(userId, showId) : null;
  if (!a) return null;
  const cardIds = all.filter(comes);
  const rows = rowsOf(a.others.map((p) => p.reg), cardIds), twice = [...new Set(rows.map((r) => r.card))];
  if (!rows.length) return { stay: new Set(), settle: () => holdsAcross(cardIds) };
  if (!said) throw new SameDayError(asking(a.here, a.others, rows, cardIds.length));
  const answer = said;
  // "None of them" for one card is "leave it there" for that one.
  const none = new Set(answer.do === "here" ? rows.filter((r) => r.q > 1 && (answer.along?.[r.card] ?? answer.each ?? r.q) < 1).map((r) => r.card) : []);
  return {
    stay: answer.do === "there" ? new Set(twice) : none,
    settle: () => { if (answer.do === "here") split(userId, a.here, a.others, twice.filter((id) => !none.has(id)), answer); holdsAcross(cardIds); },
  };
}
/** The question for all of them at once, for a way in that has several steps. */
export function askFirst(userId: number, showId: number, cardIds: readonly number[]): void {
  if (said || !cardIds.length) return;
  const here = getDb().prepare("SELECT 1 FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ? AND sc.card_id = ?");
  onTheWay(userId, showId, cardIds, (id) => !here.get(showId, userId, id));
}

/** A card of this case that was to stay at home comes along after all: the same question. `put` moves it. False: it stays at the other show. */
export function comesAlong(userId: number, showId: number, cardId: number, put: () => void): boolean {
  assertActive(userId);
  const way = onTheWay(userId, showId, [cardId]);
  if (way?.stay.has(cardId)) return false;
  tx(() => { put(); way?.settle(); });
  return true;
}

function asking(here: Place, others: readonly Place[], rows: readonly Row[], of: number): SameAsk {
  const db = getDb(), cards = new Map(rows.map((r) => [r.card, r]));
  const waits = db.prepare(`SELECT sc.show_vendor_id AS reg, r.status AS status, u.name AS who, c.name AS card FROM json_each(?) j CROSS JOIN reservations r ON r.show_card_id = j.value JOIN show_cards sc ON sc.id = r.show_card_id
    JOIN cards c ON c.id = sc.card_id JOIN users u ON u.id = r.requester_id WHERE r.status IN ('pending','confirmed') ORDER BY r.id`).all(JSON.stringify(rows.map((r) => r.id))) as { reg: number; status: string; who: string; card: string }[];
  const cases = others.flatMap((p): SameCase[] => {
    const n = rows.filter((r) => r.reg === p.reg).length, w = waits.filter((x) => x.reg === p.reg);
    return n ? [{ show_id: p.show_id, slug: p.slug, name: p.name, starts_on: p.starts_on, ends_on: p.ends_on, n, held: w.filter((x) => x.status === "confirmed").map(({ who, card }) => ({ who, card })), asked: w.filter((x) => x.status === "pending").length }] : [];
  });
  const many = [...cards.values()].filter((r) => r.q > 1).map((r) => r.card);
  const several = many.length ? db.prepare("SELECT c.id AS id, c.name AS name, c.quantity AS copies FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value").all(JSON.stringify(many)) as SameAsk["several"] : [];
  const [one] = cards.keys(), name = cards.size === 1 ? (db.prepare("SELECT name FROM cards WHERE id = ?").get(one) as { name: string }).name : undefined;
  return { to: here.name, of, n: cards.size, ...(name && { name }), cases, several };
}

/** They go to `to`, or so many copies of them, and the others keep what is left. Run it inside a transaction. */
function split(userId: number, to: Place, from: readonly Place[], cardIds: readonly number[], answer: SameAnswer): void {
  const rows = rowsOf([to, ...from].map((p) => p.reg), cardIds), out: number[] = [], parts: [entry: number, part: number][] = [], cut = new Map<number, number>();
  for (const [card, of] of Map.groupBy(rows, (r) => r.card)) {
    const q = of[0].q, goes = q > 1 ? Math.min(q, answer.along?.[card] ?? answer.each ?? q) : q, there = of.find((r) => r.reg === to.reg), kept: { p: Place; n: number }[] = [];
    const put = (r: Row, n: number) => { if (n < 1) out.push(r.id); else { parts.push([r.id, n >= q ? 0 : n]); if (n < r.n) cut.set(card, q); } };
    if (there) put(there, goes);
    for (const p of from) {
      const r = of.find((x) => x.reg === p.reg);
      if (!r) continue;
      const n = Math.min(r.n, q - goes - kept.reduce((s, k) => s + (sharedDays(k.p, p) ? k.n : 0), 0));
      kept.push({ p, n: Math.max(0, n) });
      put(r, n);
    }
  }
  if (out.length) removeManyFromCase(userId, out);
  const db = getDb(), set = db.prepare("UPDATE show_cards SET part = ?, updated_at = ? WHERE id = ?");
  for (const [entry, part] of parts) set.run(part, nowIso(), entry);
  // More were promised there than stay there.
  for (const [card, q] of cut) holdsFor(card, q, q, "declined");
}

export interface Undecided { show_id: number; slug: string; name: string; from: string; to: string; cards: number[] }
/** Cards of this case that are in another one on the same day, more of them than there are. From the lists that are kept (./sheets.ts). */
export function undecided(userId: number, showId: number, at?: Clock): Undecided[] {
  const a = around(userId, showId, at);
  if (!a) return [];
  const all = [a.here, ...a.others], places = new Map(all.map((p) => [p.reg, p])), by = new Map<number, Row[]>();
  for (const p of all) {
    const print = cardsIn(p.reg);
    for (const l of listedIn(p.reg, userId)) {
      if (l.lent || !isAtTable(l) || (p !== a.here && !by.has(l.card_id))) continue;
      const q = print.get(l.card_id)!.quantity, row = { id: l.id, reg: p.reg, card: l.card_id, n: shownOf(q, l.part), q }, had = by.get(l.card_id);
      if (had) had.push(row); else by.set(l.card_id, [row]);
    }
  }
  const out = new Map<Place, number[]>();
  for (const [card, rows] of by) for (const p of rows.length > 1 ? clash(a.here, rows, places) : []) out.set(p, [...(out.get(p) ?? []), card]);
  return a.others.flatMap((p) => (out.has(p) ? [{ show_id: p.show_id, slug: p.slug, name: p.name, ...sharedDays(a.here, p)!, cards: out.get(p)! }] : []));
}
/** The question about some of them, for the page where it is decided. Null: it was decided meanwhile. */
export function undecidedAsk(userId: number, showId: number, otherId: number, cardIds: readonly number[]): SameAsk | null {
  const a = around(userId, showId), other = a?.others.find((p) => p.show_id === otherId);
  if (!a || !other) return null;
  const rows = rowsOf([other.reg], cardIds);
  return rows.length ? asking(a.here, [other], rows, cardIds.length) : null;
}

/** Vendor only: where these cards go. Only what is still undecided is touched. Returns how many. */
export function decideWhere(userId: number, showId: number, otherId: number, cardIds: readonly number[], answer: SameAnswer): number {
  assertActive(userId);
  if (answer.do === "later") return 0;
  return tx(() => {
    const a = around(userId, showId), other = a?.others.find((p) => p.show_id === otherId), open = new Set(undecided(userId, showId).find((u) => u.show_id === otherId)?.cards), ids = [...new Set(cardIds)].filter((id) => open.has(id));
    if (!a || !other || !ids.length) throw new ValidationError("That was decided already. Look at your case again");
    if (answer.do === "here") split(userId, a.here, [other], ids, answer);
    else split(userId, other, [a.here], ids, { do: "here" });
    holdsAcross(ids);
    return ids.length;
  });
}

export interface AlsoAt { name: string; slug: string; from: string; to: string }
/** For visitors: where else these are listed on the same day while their vendor has not decided. For the cards of one page: it reads each of them. */
export function alsoListed(entries: readonly Pick<CaseEntry, "show_card_id" | "id" | "show_vendor_id" | "vendor_id" | "lent" | "location" | "status">[], at?: Clock): Map<number, AlsoAt[]> {
  const out = new Map<number, AlsoAt[]>(), open = entries.filter((e) => !e.lent && isAtTable(e));
  if (!open.length) return out;
  const of = Map.groupBy(placesOf(open.map((e) => e.vendor_id), at), (p) => p.user), near = open.filter((e) => { const all = of.get(e.vendor_id) ?? [], here = all.find((p) => p.reg === e.show_vendor_id); return here && all.some((p) => p !== here && sharedDays(p, here)); });
  if (!near.length) return out;
  const places = new Map([...of.values()].flat().map((p) => [p.reg, p])), rows = Map.groupBy(rowsOf([...places.keys()], [...new Set(near.map((e) => e.id))]), (r) => r.card);
  for (const e of near) {
    const here = places.get(e.show_vendor_id)!, also = clash(here, rows.get(e.id) ?? [], places);
    if (also.length) out.set(e.show_card_id, also.map((p) => ({ name: p.name, slug: p.slug, ...sharedDays(here, p)! })));
  }
  return out;
}

type Held = { id: number; reg: number; card: number; user: number; show: string; status: string; part: number; away: number; aside: number; q: number; n: number; asked: number };
const OPEN = "sc.lent = 0 AND sc.status IN ('available','reserved')";
/** Every case one of these cards stands in, with what is promised there, and which of the others share a date with it. */
function heldIn(cardIds: readonly number[]): { rows: Held[]; near: (r: Held) => Held[]; on: (r: Held) => boolean } {
  const rows = getDb().prepare(
    `SELECT sc.id AS id, sc.show_vendor_id AS reg, sc.card_id AS card, sv.user_id AS user, s.name AS show, sc.status AS status, sc.part AS part, sc.away AS away, sc.held AS aside, MAX(1, c.quantity) AS q, MAX(1, ${shownSql()}) AS n,
       (SELECT COALESCE(SUM(r.copies), 0) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') AS asked
     FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE ${OPEN}`).all(JSON.stringify(cardIds)) as Held[];
  const places = new Map(placesOf(rows.map((r) => r.user)).map((p) => [p.reg, p])), of = Map.groupBy(rows, (r) => r.card);
  return { rows, on: (r) => places.has(r.reg), near: (r) => { const here = places.get(r.reg); return here ? of.get(r.card)!.filter((o) => { const p = places.get(o.reg); return o !== r && p && sharedDays(p, here); }) : []; } };
}
/** How many copies are promised in a case, or put aside there by hand. */
const kept = (r: Held) => r.asked + (r.n > 1 ? r.aside : Number(r.status === "reserved" && !r.asked && !r.away));
/**
 * Something happened to these cards. Whoever was promised the last free copy at one show has it at the other one too, for as long as the promise
 * stands. And a case that shows only some of the copies shows all of them again, once the rest is in no other case on that day.
 */
export function holdsAcross(cardIds: readonly number[]): void {
  if (!cardIds.length) return;
  const db = getDb();
  const some = db.prepare(`SELECT sc.card_id AS id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value WHERE ${OPEN} GROUP BY sc.card_id HAVING COUNT(*) > 1 OR MAX(sc.away) > 0 OR MAX(sc.part) > 0`).all(JSON.stringify([...new Set(cardIds)])) as { id: number }[];
  if (!some.length) return;
  const { rows, near, on } = heldIn(some.map((r) => r.id));
  // There are more than the cases show together: nobody said where the others are, so each shows all of them, and it is asked.
  // A case of a show that is over goes on saying what stood there.
  const all = rows.filter((r) => r.part > 0 && r.part < r.q && on(r) && near(r).reduce((n, o) => n + o.n, r.n) < r.q);
  for (const r of all) { db.prepare("UPDATE show_cards SET part = 0, updated_at = ? WHERE id = ?").run(nowIso(), r.id); r.n = r.q; }
  for (const r of rows) {
    const there = near(r).reduce((n, o) => n + kept(o), 0), own = kept(r), full = own >= r.n, away = !full && there > 0 && r.q - there - own < 1;
    const status = full || away ? "reserved" : "available";
    // What the vendor set by hand is theirs: only what came from the other show goes with it.
    if (Number(away) !== r.away || (away && r.status !== "reserved") || (status !== r.status && r.status === "reserved" && r.part > 0)) db.prepare("UPDATE show_cards SET away = ?, status = ?, updated_at = ? WHERE id = ?").run(Number(away), status, nowIso(), r.id);
  }
}
/** Holds of this card at shows on the same day, those of people first. One look into an index for a card that stands in one case. */
function heldThere(showCardId: number): { q: number; there: Held[] } | null {
  const c = getDb().prepare("SELECT sc.card_id AS id FROM show_cards sc WHERE sc.id = ? AND sc.lent = 0 AND EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = sc.card_id AND o.id <> sc.id AND o.lent = 0 AND o.status IN ('available','reserved'))").get(showCardId) as { id: number } | undefined;
  if (!c) return null;
  const { rows, near } = heldIn([c.id]), here = rows.find((r) => r.id === showCardId), there = here ? near(here).filter((o) => kept(o) > 0) : [];
  return there.length ? { q: here!.q, there: there.sort((a, b) => Number(b.asked > 0) - Number(a.asked > 0) || a.id - b.id) } : null;
}
/** How many copies there are for this case, when those that are promised at another show on the same day are taken off. Nothing is: as many as you like. */
export function leftHere(showCardId: number): number {
  const h = heldThere(showCardId);
  return h ? Math.max(0, h.q - h.there.reduce((n, o) => n + kept(o), 0)) : Infinity;
}
/** Who has the last copy at another show on the same day: "Jo at Toledo Swap". Null: nobody has. */
export function heldAway(showCardId: number): string | null {
  const o = heldThere(showCardId)?.there[0];
  if (!o) return null;
  const r = getDb().prepare("SELECT u.name AS who FROM reservations r JOIN users u ON u.id = r.requester_id WHERE r.show_card_id = ? AND r.status = 'confirmed' ORDER BY r.id LIMIT 1").get(o.id) as { who: string } | undefined;
  return r ? `for ${r.who} at ${o.show}` : `at ${o.show}`;
}
/** A show was called off, takes place after all, or has other days. */
export const daysChanged = (showId: number): void => holdsAcross((getDb().prepare("SELECT DISTINCT sc.card_id AS id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ?").all(showId) as { id: number }[]).map((r) => r.id));
/** Shows end, and tables are taken down, and nobody taps anything. */
export function sweepHeldOver(): void {
  holdsAcross((getDb().prepare(`SELECT card_id AS id FROM show_cards WHERE away = 1 UNION SELECT sc.card_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
    WHERE sc.part > 0 AND sc.status IN ('available','reserved') AND s.ends_on >= date('now', '-2 days')`).all() as { id: number }[]).map((r) => r.id));
}

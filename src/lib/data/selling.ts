// "Who here would buy this?": the cards somebody brings to a show to sell, and the few tables worth walking to with them.
//
// WHO SEES IT. What a person carries is a reason to rob them, so the list is theirs alone: no vendor, no organizer and no other visitor
// can read a row of it, and nothing tells anybody that it exists. Two things leave it, and only these:
//   - what they send ahead themselves to one table ("Ask first", sell_asks), until they take it back;
//   - a count of people per kind, from three people up, for vendors who asked to see it (peopleSelling in ./buying).
// The list goes when the show is over (sweepSelling).
//
// Which table wants what is src/lib/sell/match.ts. There is no price here, no offer and no sum of what the cards are worth.
import { breaksAt } from "./away";
import { cameFrom, cameWords } from "./came-from";
import { type Along, comesBack, goesAlong, keepsRow } from "./card-goes";
import { crowdOn } from "./crowd";
import { ValidationError, NotFoundError } from "./errors";
import { HANDED, MARKED_GONE, STILL_HERE } from "./handed";
import { doorsNow } from "./hours";
import { leavingCollection } from "./leaving";
import { settleLoopsOf } from "./loop-settle";
import { getShowMap } from "./maps";
import type { MarketValue } from "./market";
import { ownValues } from "./own-values";
import { notify } from "./notifications";
import { nameAt } from "./old-names";
import { saySports } from "./sports";
import { assertActive, assertReach, closedTo, pauseOf } from "./standing";
import { promisedBy, unavailableCollectionCards } from "./trades";
import { chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { getRegistration } from "./vendors";
import { minuteAt, standsAt } from "./walk";
import { setUnsaid, wantMatcher } from "./want-match";
import { buyingAt } from "./buying";
import { labels } from "@/lib/best/round";
import { isSport } from "@/lib/boxes/sets";
import { getDb, kept, keptWork } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { clockText, planRoute } from "@/lib/route";
import { KINDS, WHEN_WORDS, buyingWords, kindFits, kindLabel, kindsOf, saysMoney, thingOfCard, thingOfLine, type KindOf, type Thing } from "@/lib/sell/kinds";
import { leavesOut, limitsOf, whichSport } from "@/lib/sell/limits";
import { MAX_STOPS, asksFor, chooseTables, dealsLine, fitOf, type Dealer } from "@/lib/sell/match";
import { MAX_AHEAD, cleanOps, stopSays, type AskState, type SellCard, type SellPlan, type SellTable, type Sold } from "@/lib/sell/plan";
import { isUnclear, readTyped, withSport } from "@/lib/sell/typed";
import { openCases } from "./sheets";
import { shownWith } from "./shown";
import { getShow } from "./shows";
import type { Card, Show, Want } from "@/lib/types";

export const MAX_SELL_CARDS = 400, MAX_SELL_LINES = 12, MAX_SELL_LINE = 100;
/** Tables somebody can have asked ahead at one time. */
export const MAX_ASKS = 6;
const MAX_SALES = 40;

interface Line { k: number; text: string; kind: string }
/** Enough to put a card back the way it was. */
interface Gone { id: number; n: number; name: string; /** The purchase it came from (./bought.ts). */ tap?: string; /** When the card is gone: all of it. Left out when some copies stayed, or its history did. */ back?: Along }
interface Sale { at: number; cards: Gone[]; lines: Line[] }
/** What the visits to one table were about. A key in neither was not on the list then. `off`: skipped, or nobody knows any more if it was shown. */
interface Seen { shown: string[]; off: string[]; /** The last time they skipped it. */ skip?: true }
interface SellList { cards: number[]; lines: Line[]; been: number[]; /** By table. Missing for a visit from before this was written down. */ seen?: Record<string, Seen>; sales: Sale[]; /** The number the next line gets. */ next: number; /** What they said a card is, when nothing on it did: key -> kind. */ said?: Record<string, string>; /** Cards they took off this list themselves: it does not offer them again. */ off?: number[] }
const EMPTY = (): SellList => ({ cards: [], lines: [], been: [], sales: [], next: 1 });

function read(userId: number, showId: number): SellList {
  const row = getDb().prepare("SELECT list FROM selling_lists WHERE user_id = ? AND show_id = ?").get(userId, showId) as { list: string } | undefined;
  try { return row ? { ...EMPTY(), ...(JSON.parse(row.list) as SellList) } : EMPTY(); } catch { return EMPTY(); }
}
/** Everything a visit can have been about: what is on the list, and what was sold off it, which "Undo" brings back. */
const keysOf = (l: SellList): string[] => [...l.cards.map((id) => `c${id}`), ...l.lines.map((x) => `l${x.k}`), ...l.sales.flatMap((s) => [...s.cards.map((c) => `c${c.id}`), ...s.lines.map((x) => `l${x.k}`)])];
/** Before anything new comes on the list: what is there now is not new to a table that they were done with before visits were written down. */
function settleSeen(l: SellList): SellList {
  const old = l.been.filter((id) => !l.seen?.[id]);
  return old.length ? { ...l, seen: { ...l.seen, ...Object.fromEntries(old.map((id) => [id, { shown: [], off: keysOf(l) }])) } } : l;
}
/** Done with a table. `keys`: what the phone had on the list. An old page does not say, nor whether it was "Skip": then nothing is claimed. A second time it was there for the new ones only, and what was skipped before stays so. */
function doneWith(l: SellList, o: { table: number; keys?: string[]; skip?: true }): void {
  const all = new Set(keysOf(l)), had = l.seen?.[o.table], now = o.keys?.filter((k) => all.has(k)) ?? [...all], real = Boolean(o.keys && !o.skip);
  const shown = new Set([...(had?.shown ?? []), ...(real ? now.filter((k) => !had?.off.includes(k)) : [])]), off = new Set([...(had?.off ?? []), ...(real ? [] : now)].filter((k) => !shown.has(k)));
  l.seen = { ...l.seen, [o.table]: { shown: [...shown], off: [...off], ...(o.skip && { skip: true }) } };
  l.been = [...l.been.filter((id) => id !== o.table), o.table];
}
const STILL = `c.owner_id = ? AND ${STILL_HERE("c")}`;
/** Those of these cards that they still have. One that was sold or traded since stays written on the list, so that Undo puts it back there too. */
const mineSql = `SELECT c.* FROM cards c WHERE ${STILL} AND c.id IN `;
function cardsOf(userId: number, ids: readonly number[]): Card[] {
  const rows = new Map(chunks(ids).flatMap((part) => getDb().prepare(`${mineSql}(${placeholders(part.length)})`).all(userId, ...part) as Card[]).map((c) => [c.id, c]));
  return ids.flatMap((id) => rows.get(id) ?? []);
}
/** Without the copies that are promised in an agreed trade: nobody else is to be offered those. They stay written on the list, and are back when it is called off. */
function free(userId: number, cards: readonly Card[]): Card[] {
  const away = cards.length ? promisedBy(userId) : null;
  return cards.map((c) => ({ ...c, quantity: c.quantity - (away!.get(c.id)?.n ?? 0) })).filter((c) => c.quantity > 0);
}
/** What cards at the show with these words are, when they are all of one kind: the show's own search knows a card by it too. */
const hallOf = (showId: number) => (words: string): KindOf | null => {
  const ids = new Set(words.length > 2 ? shownWith([words]) : []);
  if (!ids.size) return null;
  const hits = openCases(showId).flatMap((c) => c.cards.filter((l) => ids.has(l.card_id))).map((l) => kindsOf({ ...l, year: null }));
  const [k] = hits, same = (of: "era" | "set") => hits.every((h) => h[of] === k[of]);
  return k?.kinds.length && k.kinds[0] !== "pokemon" && hits.every((h) => h.kinds[0] === k.kinds[0]) ? { ...k, year: null, ...(!same("set") && { set: "", setName: "" }), ...(!same("era") && { era: "" }) } : null;
};
const YEAR = /\b(1[89]\d\d|20[0-4]\d)\b/;
/** With what they said it is, where it does not say so itself. An old card that only lacks its sport stays an old card. */
const sayAs = (t: Thing, said = ""): Thing => (said && isUnclear(t) ? { ...t, kinds: [said] } : said && whichSport(t) ? { ...t, kinds: said !== "non sport" && isSport(said) ? [...new Set([said, "sport:old"])] : [said] } : t);
/** Everything on the list as the matching reads it. A card that is only a name is read like a search. */
function thingsOn(l: SellList, showId: number, cards: readonly Card[], cents: (id: number) => number | null = () => null): Thing[] {
  const hall = hallOf(showId);
  return [
    ...cards.map((c) => readTyped(thingOfCard({ ...c, year: c.year ?? (Number(YEAR.exec(`${c.set_name} ${c.name}`)?.[0] ?? 0) || null) }, cents(c.id)), `${c.name} ${c.set_name} ${c.variant} ${c.card_number}`, hall)),
    ...l.lines.map((x) => readTyped(thingOfLine(`l${x.k}`, x.text, x.kind), x.text, hall)),
  ].map((t) => sayAs(t, l.said?.[t.key])).map((t) => withSport(t, t.name, hall));
}
function save(userId: number, show: Show, l: SellList): void {
  const db = getDb();
  if (!l.cards.length && !l.lines.length && !l.sales.length && !l.off?.length) {
    db.prepare("DELETE FROM selling_lists WHERE user_id = ? AND show_id = ?").run(userId, show.id);
    return;
  }
  const kinds = new Set(thingsOn(l, show.id, cardsOf(userId, l.cards)).flatMap((t) => t.kinds));
  db.prepare("INSERT INTO selling_lists (user_id, show_id, list, kinds, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET list = excluded.list, kinds = excluded.kinds, updated_at = excluded.updated_at")
    .run(userId, show.id, JSON.stringify(l), kinds.size ? `|${[...kinds].sort().join("|")}|` : "", nowIso());
}
/** After a show nobody needs to know what anybody had with them. */
export function sweepSelling(at: Clock = new Date()): void {
  const over = new Date((at instanceof Date ? at.getTime() : Date.parse(at)) - 2 * 86_400_000).toISOString().slice(0, 10), db = getDb();
  const shows = db.prepare("SELECT DISTINCT s.id FROM shows s WHERE s.ends_on < ? AND EXISTS (SELECT 1 FROM selling_lists l WHERE l.show_id = s.id)").all(over) as { id: number }[];
  for (const { id } of shows) {
    db.prepare("DELETE FROM sell_asks WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)").run(id);
    db.prepare("DELETE FROM selling_lists WHERE show_id = ?").run(id);
  }
}
function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return show;
}

/** Why a card cannot be sold off the list. Cards in somebody's own case are sold from the case. */
function promised(userId: number, ids: readonly number[], show: Show): Map<number, string> {
  const out = unavailableCollectionCards(ids);
  const today = showToday(show.timezone);
  for (const part of chunks(ids)) {
    const rows = getDb().prepare(
      `SELECT DISTINCT sc.card_id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.ends_on >= ? AND sc.status NOT IN ('sold','traded') AND sc.card_id IN (${placeholders(part.length)})`,
    ).all(userId, today, ...part) as { id: number }[];
    for (const r of rows) if (!out.has(r.id)) out.set(r.id, "is in your own case");
  }
  return out;
}

// ---------------------------------------------------------------- the list

/** Puts cards of theirs on the list. Returns how many are new on it, and why others are not. */
export function addToSell(userId: number, showId: number, cardIds: readonly number[], at: Clock = new Date()): { added: number; left: string } {
  const show = openShow(showId, at);
  sweepSelling(at);
  return tx(() => {
    const l = settleSeen(read(userId, showId)), have = new Set(l.cards);
    const cards = cardsOf(userId, cleanIds(cardIds).filter((id) => !have.has(id)).slice(0, 5000)), no = promised(userId, cards.map((c) => c.id), show);
    const good = cards.filter((c) => !no.has(c.id)), room = Math.max(0, MAX_SELL_CARDS - l.cards.length), take = good.slice(0, room);
    if (take.length) {
      const on = new Set(take.map((c) => c.id));
      save(userId, show, { ...l, cards: [...l.cards, ...on], ...(l.off && { off: l.off.filter((id) => !on.has(id)) }) });
    }
    const first = cards.find((c) => no.has(c.id));
    const left = [
      first ? `${first.name} ${no.get(first.id)}${no.size > 1 ? `, and ${no.size - 1} more cannot be sold this way either` : ""}.` : "",
      good.length > take.length ? `${good.length - take.length} did not fit: a list holds ${MAX_SELL_CARDS} cards. For more, write a line such as “two long boxes of modern Pokémon”.` : "",
    ].filter(Boolean).join(" ");
    return { added: take.length, left };
  });
}
/** Every card they have marked for sale or trade. `show`: without those in their own case at a show that is not over, which are sold from there. */
export function sellableIds(userId: number, show?: Show): number[] {
  return free(userId, getDb().prepare(`SELECT c.id, c.quantity FROM cards c WHERE c.owner_id = ? AND c.intent <> 'pc' AND c.quantity > 0 AND NOT ${HANDED("c")} AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.card_id = c.id AND (sc.status <> 'available' OR EXISTS (SELECT 1 FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.id = sc.show_vendor_id AND s.ends_on >= ?))) AND NOT (c.quantity <= 1 AND ${MARKED_GONE("c")}) ORDER BY c.id`).all(userId, show ? showToday(show.timezone) : "9999") as Card[]).map((r) => r.id);
}
/** Those of them that are not on this list, and that nobody took off it. None when the list is full. */
export function notOnSell(userId: number, show: Show): number[] {
  const l = read(userId, show.id), not = new Set([...l.cards, ...(l.off ?? [])]);
  return l.cards.length < MAX_SELL_CARDS ? sellableIds(userId, show).filter((id) => !not.has(id)) : [];
}
export type MySlabRow = Pick<Card, "id" | "name" | "set_name" | "year" | "variant" | "grader" | "grade" | "condition"> & { cert: string };
/** Their own slabs with a number on the label, to scan one onto the list. */
export function mySlabs(userId: number): MySlabRow[] {
  return getDb().prepare(`SELECT c.id, c.name, c.set_name, c.year, c.variant, c.grader, c.grade, c.condition, c.cert_number AS cert FROM cards c WHERE c.owner_id = ? AND c.cert_number <> '' AND c.quantity > 0 AND NOT ${HANDED("c")} ORDER BY c.id LIMIT 2000`).all(userId) as MySlabRow[];
}
/** The one show that somebody with a box of cards is at right now. Null when there is none, or several and nothing says which. */
const openNow = (at: Clock): Show[] => {
  const day = (n: number) => new Date((at instanceof Date ? at.getTime() : Date.parse(at)) + n * 86_400_000).toISOString().slice(0, 10);
  return kept<Show>("SELECT * FROM shows WHERE removed_at = '' AND starts_on <= ? AND ends_on >= ?", day(1), day(-1)).filter((s) => showPhase(s, at) === "live");
};
/** By slug: for a phone that keeps what somebody brought to each (src/components/told/Got.tsx). */
export const openToday = (at: Clock = new Date()): string[] => openNow(at).map((s) => s.slug);
export function showToSellAt(userId: number, at: Clock = new Date()): Show | null {
  const on = openNow(at);
  if (on.length < 2) return on[0] ?? null;
  const theirs = on.filter((s) => sellNote(userId, s.id) !== null || getRegistration(userId, s.id));
  return theirs.length === 1 ? theirs[0] : null;
}
/** "A binder of Sword and Shield holos". `kind` when the words do not say what it is. */
export function addSellLine(userId: number, showId: number, text: string, kind = "", at: Clock = new Date()): void {
  const show = openShow(showId, at), clean = text.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) throw new ValidationError("Write what you have, such as “a binder of Sword and Shield holos”");
  if (clean.length > MAX_SELL_LINE) throw new ValidationError(`Keep it under ${MAX_SELL_LINE} letters`);
  if (saysMoney(clean)) throw new ValidationError("Leave out the price. You agree that at the table.");
  const known = KINDS.some(([k]) => k === kind) ? kind : "";
  if (!readTyped(thingOfLine("l1", clean, known), clean, hallOf(show.id)).kinds.length) throw new ValidationError("ShowSwap cannot tell what kind of cards those are. Choose it below the line.");
  sweepSelling(at);
  tx(() => {
    const l = settleSeen(read(userId, showId));
    if (l.lines.some((x) => x.text.toLowerCase() === clean.toLowerCase())) return;
    if (l.lines.length >= MAX_SELL_LINES) throw new ValidationError(`${MAX_SELL_LINES} lines are the most. Take one off first.`);
    save(userId, show, { ...l, lines: [...l.lines, { k: l.next, text: clean, kind: known }], next: l.next + 1 });
  });
}
/** What a card of this kind has as its sport or game. "Vintage sports" is none. */
const categoryOf = (kind: string) => (kind.startsWith("pokemon") ? "Pokemon" : kind === "sport:old" ? "" : kindLabel(kind));
/** "What kind of card is this?", answered. Kept with the list, and on a card in My cards that has no sport or game yet. */
export function sayWhatItIs(userId: number, showId: number, answers: readonly (readonly [key: string, kind: string])[], at: Clock = new Date()): void {
  const show = openShow(showId, at);
  tx(() => {
    const l = read(userId, showId), on = new Set([...l.cards.map((id) => `c${id}`), ...l.lines.map((x) => `l${x.k}`)]);
    const good = answers.filter(([key, kind]) => on.has(key) && KINDS.some(([k]) => k === kind));
    if (!good.length) throw new ValidationError("Choose what at least one of them is");
    save(userId, show, { ...l, said: { ...Object.fromEntries(Object.entries(l.said ?? {}).filter(([k]) => on.has(k))), ...Object.fromEntries(good) } });
    if (!pauseOf(userId)) saySports(userId, new Map(good.filter(([key]) => key.startsWith("c")).map(([key, kind]) => [Number(key.slice(1)), categoryOf(kind)])));
  });
}
/** Off the list, and still in the collection. No keys: everything. */
export function takeOffSell(userId: number, showId: number, keys: readonly string[] | null, at: Clock = new Date()): void {
  const show = openShow(showId, at);
  tx(() => {
    const l = read(userId, showId), off = new Set(keys ?? []);
    if (keys === null) {
      dropAsks(userId, showId);
      // With what was sold: an "Undo" for a list that is gone would bring back cards that nobody asks for any more.
      return save(userId, show, { ...EMPTY(), next: l.next, off: [...new Set([...(l.off ?? []), ...l.cards])] });
    }
    const next = { ...l, cards: l.cards.filter((id) => !off.has(`c${id}`)), lines: l.lines.filter((x) => !off.has(`l${x.k}`)), off: [...new Set([...(l.off ?? []), ...l.cards.filter((id) => off.has(`c${id}`))])] };
    if (next.cards.length !== l.cards.length || next.lines.length !== l.lines.length) save(userId, show, next);
  });
}
/** For the ways into a show: how much is on the list. Null when there is nothing. One row read, and the cards of whoever has a list. */
export function sellNote(userId: number, showId: number): number | null {
  const l = read(userId, showId);
  return free(userId, cardsOf(userId, l.cards)).length + l.lines.length || null;
}

// ---------------------------------------------------------------- the round

interface Group { category: string; set_name: string; year: number | null; slab: number; jp: number; n: number; trades: number }
type Profile = Pick<Dealer, "total" | "slabs" | "trades" | "kinds" | "eras" | "sets">;
type Cases = Map<number, Profile>;
/** One case, as it is stored: read again when a card comes in or goes out or is written over, and not for a hold or a sale. */
const profileOf = (showVendorId: number) => keptWork(`profile ${showVendorId}`, [`print ${showVendorId}`], () => {
  const rows = getDb().prepare(
    `SELECT c.category AS category, c.set_name AS set_name, c.year AS year, c.grader <> '' AS slab, instr(lower(c.variant || ' ' || c.set_name || ' ' || c.name), 'japan') > 0 AS jp, COUNT(*) AS n, SUM(c.intent IN ('for_trade', 'sale_or_trade')) AS trades
     FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND c.intent <> 'pc' GROUP BY 1, 2, 3, 4, 5`,
  ).all(showVendorId) as Group[];
  const d = { total: 0, slabs: 0, trades: 0, kinds: new Map<string, number>(), eras: new Map<string, number>(), sets: new Map<string, number>() };
  const more = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  for (const r of rows) {
    d.total += r.n;
    d.trades += r.trades;
    if (r.slab) d.slabs += r.n;
    const k = kindsOf({ name: "", ...r }, r.jp === 1);
    for (const kind of k.kinds) { more(d.kinds, kind, r.n); if (k.era) more(d.eras, `${kind}/${k.era}`, r.n); }
    if (k.set) more(d.sets, k.set, r.n);
  }
  return { ...d, kinds: [...d.kinds], eras: [...d.eras], sets: [...d.sets] };
}, { worth: 30 });
const profiles = new WeakMap<object, Map<number, { until: number; of: Cases }>>();
const PROFILE_MS = 10 * 60_000;
/**
 * What every case at a show is made of. What somebody deals in does not change with one card, so a picture of up to ten minutes old will do.
 */
function casesAt(showId: number): Cases {
  const db = getDb(), had = profiles.get(db)?.get(showId);
  if (had && Date.now() < had.until) return had.of;
  const of: Cases = new Map();
  for (const { id } of kept<{ id: number }>("SELECT sv.id AS id FROM show_vendors sv WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id", showId)) {
    const p = profileOf(id);
    if (p.total) of.set(id, { ...p, kinds: new Map(p.kinds), eras: new Map(p.eras), sets: new Map(p.sets) });
  }
  const shows = profiles.get(db) ?? new Map<number, { until: number; of: Cases }>();
  if (shows.size > 7) shows.clear();
  // Before the doors open cases fill up by the hour, and an empty one says nothing.
  if (of.size) profiles.set(db, shows.set(showId, { until: Date.now() + PROFILE_MS, of }));
  return of;
}
/** What vendors at a show look for by name, when they let visitors know it (./handshake). `reg`: their place at it. */
export const wantsKnownAt = (show: Show) => kept<Want & { reg: number } & Record<string, unknown>>(
  `SELECT w.*, sv.id AS reg FROM show_vendors sv JOIN wants w ON w.user_id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' AND w.paused = 0 AND (w.show_id IS NULL OR w.show_id = ?)
   AND NOT EXISTS (SELECT 1 FROM handshake_quiet q WHERE q.show_vendor_id = sv.id) ORDER BY w.id`, show.id, show.id,
);
/** Which of these cards are on whose want list. */
export function wantedAt(show: Show, cards: readonly Card[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  if (!cards.length) return out;
  const wants = wantsKnownAt(show);
  if (!wants.length) return out;
  const text = new Map(chunks(cards.map((c) => c.id)).flatMap((p) => getDb().prepare(`SELECT card_id, text FROM card_search WHERE card_id IN (${placeholders(p.length)})`).all(...p) as { card_id: number; text: string }[]).map((r) => [r.card_id, r.text]));
  const find = wantMatcher(cards.map((c) => ({ owner_id: c.owner_id, card_id: c.id, text: text.get(c.id) ?? "", grader: c.grader, grade: c.grade })));
  for (const w of wants) for (const c of find(w)) if (!setUnsaid(w.query, [text.get(c.card_id) ?? ""])) out.set(w.reg, (out.get(w.reg) ?? new Set()).add(`c${c.card_id}`));
  return out;
}
interface Place extends Record<string, unknown> { id: number; user_id: number; name: string; booth: string }
export function dealersAt(userId: number, show: Show, cards: readonly Card[], at: Clock): (Dealer & { userId: number })[] {
  const places = kept<Place>("SELECT sv.id AS id, sv.user_id AS user_id, u.name AS name, sv.booth AS booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id", show.id);
  const cases = casesAt(show.id), says = buyingAt(show, at), wants = wantedAt(show, cards), closed = closedTo(userId);
  const empty = { total: 0, slabs: 0, kinds: new Map(), eras: new Map(), sets: new Map() };
  return places.filter((p) => p.user_id !== userId && !closed.has(p.user_id)).map((p) => {
    const s = says.get(p.user_id);
    return { ...(cases.get(p.id) ?? empty), id: p.id, userId: p.user_id, name: nameAt(show.id, p.user_id, p.name), booth: p.booth, says: s?.says ?? null, full: s?.full ?? false, wants: wants.get(p.id) };
  });
}

/** When a table buys, and what that means now. `late`: better at the end of a round. */
export function timingAt(map: SellPlan["map"], crowd: SellPlan["crowd"], doors: ReturnType<typeof doorsNow>) {
  return (d: Pick<Dealer, "says" | "booth">): { text: string; late: boolean } => {
    const when = d.says?.when ?? "any";
    if (when === "any") return { text: "", late: false };
    if (when === "closing") {
      const soon = doors?.left != null && doors.left <= 60;
      return { text: soon ? `${WHEN_WORDS.closing}. That is now.` : doors?.closes != null ? `${WHEN_WORDS.closing}. Doors close at ${clockText(doors.closes)}.` : `${WHEN_WORDS.closing}. Go there later.`, late: !soon };
    }
    const around = map && crowd.length ? busyAt(map, d.booth, crowd) : 0;
    return { text: around >= 2 ? `${WHEN_WORDS.quiet}. It is busy around there now, so this table comes last.` : crowd.length ? `${WHEN_WORDS.quiet}. It is not busy around there now.` : `${WHEN_WORDS.quiet}. If people are waiting, come back later.`, late: around >= 2 };
  };
}

/** Everything the page and the phone need. Only ever for the person whose list it is. */
export function sellPlan(userId: number, showId: number, at: Clock = new Date()): SellPlan | null {
  const show = getShow(showId);
  if (!show) return null;
  const phase = showPhase(show, at), live = phase === "live", l = phase === "past" ? EMPTY() : read(userId, showId);
  const sold: Sold[] = l.sales.map((s) => ({ at: s.at, names: [...s.cards.map((c) => c.name), ...s.lines.map((x) => x.text)], count: s.cards.reduce((n, c) => n + c.n, 0) + s.lines.length })).reverse();
  const base: SellPlan = { v: 1, showId, slug: show.slug, showName: show.name, phase, cards: {}, tables: [], done: [], loose: [], bag: [], asks: [], sold, map: null, start: null, crowd: [] };
  if (!l.cards.length && !l.lines.length) return base;

  const still = cardsOf(userId, l.cards), cards = free(userId, still), left = new Set(cards.map((c) => c.id)), values = ownValues(cards.map((c) => c.id), userId);
  const things = thingsOn(l, showId, cards, (id) => values[id]?.cents ?? null), unsure = things.filter(isUnclear).map((t) => ({ key: t.key, years: t.kinds.length > 0 }));
  const by = new Map(things.map((t) => [t.key, t]));
  const dealers = dealersAt(userId, show, cards, at), dealer = new Map(dealers.map((d) => [d.id, d])), been = new Set(l.been);
  // Where they got a card today is no place to sell it.
  const came = cameFrom([userId], showId), backTo = (d: Dealer, t: Thing) => t.key.startsWith("c") && came.get(Number(t.key.slice(1)))?.users.has((d as (typeof dealers)[number]).userId) === true;
  const might = (d: Dealer, t: Thing) => (backTo(d, t) ? null : fitOf(d, t));
  // A table they are done with is there again for what was not on the list then, and for nothing else.
  const known = new Map(l.been.flatMap((id) => { const s = l.seen?.[id]; return s ? [[id, new Set([...s.shown, ...s.off])] as const] : []; }));
  const isNew = (id: number, t: Thing) => known.has(id) && !known.get(id)!.has(t.key);
  const fit = (d: Dealer, t: Thing) => (been.has(d.id) && !isNew(d.id, t) ? null : might(d, t));
  // A question ends with the last card it was about. A "not today" stands: it was about the table.
  const asks = new Map((getDb().prepare("SELECT a.show_vendor_id AS id, a.status AS status, a.things AS things FROM sell_asks a JOIN show_vendors sv ON sv.id = a.show_vendor_id WHERE a.user_id = ? AND sv.show_id = ?").all(userId, showId) as { id: number; status: AskState; things: string }[])
    .filter((a) => a.status === "no" || (JSON.parse(a.things) as string[]).some((k) => by.has(k))).map((a) => [a.id, a.status]));
  const choice = chooseTables(things, dealers.filter((d) => !been.has(d.id) || things.some((t) => isNew(d.id, t))), Math.max(3, MAX_STOPS - been.size), fit, { wants: asksFor, asked: new Set(asks.keys()), no: new Set([...asks].filter(([, s]) => s === "no").map(([id]) => id)) });

  // ---- In walking order. Whoever buys at a quiet hour or before closing comes last, while it is neither ----
  const map = getShowMap(showId), now = live ? minuteAt(show, at) : null, crowd = live && map ? crowdOn(show, map, at)?.areas ?? [] : [], doors = live ? doorsNow(show, at) : null;
  const away = live ? breaksAt(show, at) : new Map<number, never>();
  const last = l.been.map((id) => dealer.get(id)).filter((d) => d !== undefined).at(-1);
  const here = !live ? null : (last && map && labels(map, last.booth)[0]) || standsAt(userId, show, map, at);
  const timing = timingAt(map, crowd, doors);
  const times = new Map(choice.stops.map((s) => [s.id, timing(dealer.get(s.id)!)]));
  const route = map && choice.stops.length ? planRoute({
    map, here, now, last: choice.stops.filter((s) => times.get(s.id)!.late).map((s) => s.id),
    stops: choice.stops.map((s) => ({ id: s.id, booths: labels(map, dealer.get(s.id)!.booth), back: away.get(s.id)?.minute ?? null })),
  }) : null;
  const legs = new Map(route?.legs.map((x) => [x.id, x]));
  const order = route ? [...route.legs.map((x) => x.id), ...route.unreachable] : choice.stops.map((s) => s.id);

  const tables = order.map((id): SellTable => {
    const s = choice.stops.find((x) => x.id === id)!, d = dealer.get(id)!, leg = legs.get(id), gone = away.get(id);
    const own = [...s.cards, ...s.also].map((k) => by.get(k)!);
    const listed = own.filter((t) => d.wants?.has(t.key));
    return {
      id, vendor: d.name, booth: d.booth, why: s.why, cards: s.cards, also: s.also, named: own.filter((t) => asksFor(d, t)).map((t) => t.key), ask: asks.get(id) ?? "", quote: s.why === "deals" ? "" : d.says?.line ?? "", timing: times.get(id)!.text,
      reason: [listed.length ? `${names(listed)} ${listed.length === 1 ? "is" : "are"} on their want list` : "", s.why === "says" || (s.why === "wants" && d.says) ? buyingWords(d.says!) : s.why === "deals" ? dealsLine(d, own) : ""].filter(Boolean).join(". "),
      away: gone ? { about: gone.about, until: gone.until } : null, steps: leg?.steps ?? [], path: leg?.path ?? [], onMap: Boolean(leg), trades: (d.trades ?? 0) > 0, ...(been.has(id) && { again: true as const }),
    };
  });
  const others = (choice.others ?? []).map(({ id, keys }) => {
    const d = dealer.get(id)!, own = keys.map((k) => by.get(k)!), why = d.says ? "says" as const : d.wants?.size ? "wants" as const : "deals" as const;
    return { id, vendor: d.name, booth: d.booth, want: stopSays({ why, away: null, cards: keys, also: [], named: own.filter((t) => asksFor(d, t)).map((t) => t.key) }, false).want };
  });
  const kinds = (t: Thing) => t.kinds.map(kindLabel)[0], asked = new Set(unsure.map((a) => a.key));
  /** Somebody buys the kind, and their own words leave this one out. */
  const notThis = (t: Thing) => dealers.some((d) => d.says && kindFits(d.says.kinds, t) && leavesOut(limitsOf(d.says.line), t, false, d.says.kinds.includes("sport:old")));
  // An old card whose sport nothing says, that would stay in the bag for it: somebody here buys one sport or another.
  const oneSport = dealers.some((d) => [...(d.says?.kinds ?? []), ...d.kinds.keys()].some((k) => k !== "sport:old" && k !== "non sport" && isSport(k)));
  const seenBy = (t: Thing) => [...been].map((id) => dealer.get(id)).find((d) => d && fit(d, t));
  const sportless = choice.none.filter((x) => { const t = by.get(x.key)!; return x.full === null && whichSport(t) && (notThis(t) || oneSport) && !seenBy(t); }).map((x) => ({ key: x.key, years: false, sport: true }));
  for (const a of sportless) asked.add(a.key);
  return {
    ...base, promised: still.flatMap((c) => (left.has(c.id) ? [] : [c.name])), map, start: route?.start ?? null, crowd,
    cards: Object.fromEntries([
      ...cards.map((c): [string, SellCard] => [`c${c.id}`, { key: `c${c.id}`, name: c.name, count: c.quantity, value: values[c.id] as MarketValue | null ?? null, face: { name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url } }]),
      ...l.lines.map((x): [string, SellCard] => [`l${x.k}`, { key: `l${x.k}`, name: x.text, count: 1, value: null, face: null }]),
    ]),
    tables, ...(others.length && { others }), done: l.been.filter((id) => !order.includes(id)).flatMap((id) => { const d = dealer.get(id), s = l.seen?.[id]; return d ? [{ id, vendor: d.name, booth: d.booth, ...(s?.skip && !s.shown.length ? { how: "skip" as const } : s && !s.skip && !s.off.length ? { how: "been" as const } : {}) }] : []; }),
    loose: choice.loose.map((x) => { const d = dealer.get(x.id)!; return { key: x.key, vendor: d.name, booth: d.booth }; }),
    asks: [...unsure, ...sportless],
    bag: choice.none.filter((x) => !asked.has(x.key)).map(({ key, full }) => {
      const t = by.get(key)!, shut = full === null ? null : dealer.get(full)!, seen = l.been.filter((id) => { const d = dealer.get(id); return d && might(d, t); }), at = (of: "shown" | "off") => (id: number) => Boolean(l.seen?.[id]?.[of].includes(key));
      if (!seen.length && !shut && dealers.some((d) => backTo(d, t) && fitOf(d, t))) return { key, why: `${cameWords(came.get(Number(key.slice(1)))!)}, and no other table here says it wants it` };
      return { key, why: shut ? `${shut.name} would, but is not buying today` : seen.length ? (seen.every(at("shown")) ? "You have shown it to everybody here who might want it" : seen.every((id) => at("off")(id) && l.seen![id].skip) ? "You skipped every table here that might want it" : "You have crossed off every table here that might want it") : t.sealed ? `Nobody here says they buy sealed ${kinds(t)}` : t.bulk ? `Nobody here buys bulk ${kinds(t)}` : notThis(t) ? `No table here asks for this. The ones that buy ${kinds(t)} say they want other cards` : `Nobody here seems to buy ${kinds(t)}` };
    }),
  };
}
const names = (t: readonly Thing[]) => (t.length > 2 ? `${t[0].name}, ${t[1].name} and ${t.length - 2} more` : t.map((x) => x.name).join(" and "));
/** How full the aisle in front of a booth is: 0 when nothing is known. */
function busyAt(map: NonNullable<SellPlan["map"]>, booth: string, crowd: SellPlan["crowd"]): number {
  const at = new Set(labels(map, booth)), spots = map.booths.filter((b) => at.has(b.label));
  return Math.max(0, ...crowd.filter((a) => a.cells.some(([x, y]) => spots.some((b) => Math.abs(b.x - x) + Math.abs(b.y - y) === 1))).map((a) => a.level));
}

// ---------------------------------------------------------------- on the way

/** Taps from the round, now or when there is signal again. Every one can come twice. Returns what could not be done, in words. */
export function sellOps(userId: number, showId: number, sent: unknown, at: Clock = new Date()): string {
  const show = openShow(showId, at), ops = cleanOps(sent);
  let trouble = "", sold = false;
  tx(() => {
    const before = JSON.stringify(read(userId, showId)), l = settleSeen(JSON.parse(before) as SellList);
    for (const o of ops) {
      if (o.op === "been") {
        if ((l.been.includes(o.table) || l.been.length < 200) && getDb().prepare("SELECT 1 FROM show_vendors WHERE id = ? AND show_id = ?").get(o.table, showId)) doneWith(l, o);
      } else if (o.op === "back") { l.been = l.been.filter((id) => id !== o.table); delete l.seen?.[o.table]; }
      else if (o.op === "forget") l.sales = l.sales.filter((s) => s.at > o.at);
      else if (o.op === "undo") { const s = l.sales.find((x) => x.at === o.at); if (s) { trouble = putBack(userId, l, s) || trouble; sold = true; } }
      else if (o.op === "sold" && !l.sales.some((s) => s.at === o.at)) { trouble = sell(userId, show, l, o.at, o.things) || trouble; sold = true; }
    }
    if (JSON.stringify(l) !== before) save(userId, show, l);
  });
  if (sold) settleLoopsOf(userId);
  return trouble;
}
function sell(userId: number, show: Show, l: SellList, at: number, things: { key: string; n: number }[]): string {
  const db = getDb(), n = new Map(things.map((t) => [t.key, t.n]));
  const mine = cardsOf(userId, l.cards.filter((id) => n.has(`c${id}`))), no = promised(userId, mine.map((c) => c.id), show), left = new Map(free(userId, mine).map((c) => [c.id, c.quantity])), sale: Sale = { at, cards: [], lines: l.lines.filter((x) => n.has(`l${x.k}`)) };
  for (const c of mine) {
    if (no.has(c.id) || !left.has(c.id)) continue;
    const some = Math.min(n.get(`c${c.id}`)!, left.get(c.id) ?? 0), from = db.prepare("SELECT tap FROM bought WHERE user_id = ? AND card_id = ?").get(userId, c.id) as { tap: string } | undefined, gone: Gone = { id: c.id, n: some, name: c.name, ...from };
    if (some < c.quantity || keepsRow(c.id)) db.prepare("UPDATE cards SET quantity = quantity - ?, updated_at = ? WHERE id = ?").run(some, nowIso(), c.id);
    else {
      gone.back = goesAlong({ ...c });
      leavingCollection([c.id]);
      db.prepare("DELETE FROM cards WHERE id = ?").run(c.id);
    }
    if (some === c.quantity) l.cards = l.cards.filter((id) => id !== c.id);
    sale.cards.push(gone);
  }
  l.lines = l.lines.filter((x) => !n.has(`l${x.k}`));
  // The oldest can no longer be undone.
  if (sale.cards.length || sale.lines.length) l.sales = [...l.sales, sale].slice(-MAX_SALES);
  const stuck = mine.find((c) => no.has(c.id));
  return stuck ? `${stuck.name} ${no.get(stuck.id)}, so it is still in My cards. Settle that first.` : "";
}
/** Purchases that a card on a sale came from. One sold before `tap` was written down has it only when the whole card went. */
const tapsOf = (g: Gone): string[] => (g.tap ? [g.tap] : (g.back?.links?.bought ?? []).map(String));
/** A purchase was taken back: what they sold of it is no sale any more, and no "Undo" can bring it. `cardId`: where it still is in My cards. */
export function dropSoldOf(userId: number, tap: string, cardId: number | null): void {
  for (const { show_id } of getDb().prepare("SELECT show_id FROM selling_lists WHERE user_id = ?").all(userId) as { show_id: number }[]) {
    const l = read(userId, show_id), show = getShow(show_id), all = l.sales.flatMap((s) => s.cards);
    const ids = new Set([cardId, ...all.filter((g) => tapsOf(g).includes(tap)).map((g) => g.id)]), theirs = (g: Gone) => tapsOf(g).includes(tap) || (!tapsOf(g).length && ids.has(g.id));
    if (!show || !all.some(theirs)) continue;
    save(userId, show, { ...l, sales: l.sales.map((s) => ({ ...s, cards: s.cards.filter((g) => !theirs(g)) })).filter((s) => s.cards.length + s.lines.length > 0) });
  }
}
/** Returns what did not come back, in words. */
function putBack(userId: number, l: SellList, s: Sale): string {
  const db = getDb(), left: string[] = [];
  // As sales were written down before ./card-goes.ts. A list goes two days after its show, so this can go soon.
  for (const g of l.sales.flatMap((x) => x.cards) as (Gone & Partial<Along> & { lists?: number[]; prices?: Along["row"][]; checks?: Along["row"][] })[]) {
    if (g.row && !g.back) g.back = { row: g.row, rows: { list_cards: (g.lists ?? []).map((list_id) => ({ list_id })), card_prices: g.prices ?? [], card_price_checks: g.checks ?? [] } };
    delete g.row;
  }
  for (const g of s.cards) {
    let id = g.id;
    // Bought at a show: only while that purchase stands, and not when they have put it into My cards again since.
    const from = tapsOf(g).map((tap) => db.prepare("SELECT card_id FROM bought WHERE user_id = ? AND tap = ?").get(userId, tap) as { card_id: number | null } | undefined);
    if (from.some((b) => !b || (b.card_id !== null && b.card_id !== g.id))) { left.push(g.name); continue; }
    // Some copies went first and the last ones later: the later sale has the card. It comes back with these copies, and that sale keeps its own.
    const later = g.back ? undefined : l.sales.flatMap((x) => x.cards).find((x) => x !== g && x.id === g.id && x.back);
    if (later) {
      g.back = { ...later.back!, row: { ...later.back!.row, quantity: g.n } };
      delete later.back;
    }
    if (!g.back) {
      // By name too: a card that was deleted since may have left its number to another one.
      if (!db.prepare("UPDATE cards SET quantity = quantity + ?, updated_at = ? WHERE id = ? AND owner_id = ? AND name = ?").run(g.n, nowIso(), id, userId, g.name).changes) continue;
    } else {
      id = comesBack(userId, g.back);
      if (id !== g.id) {
        for (const x of l.sales.flatMap((y) => y.cards)) if (x !== g && x.id === g.id) x.id = id;
        if (l.said?.[`c${g.id}`]) l.said[`c${id}`] = l.said[`c${g.id}`];
        for (const v of Object.values(l.seen ?? {})) for (const keys of [v.shown, v.off]) if (keys.includes(`c${g.id}`)) keys.push(`c${id}`);
      }
    }
    if (!l.cards.includes(id)) l.cards.push(id);
  }
  for (const x of s.lines) if (!l.lines.some((y) => y.k === x.k)) l.lines.push(x);
  l.sales = l.sales.filter((x) => x !== s);
  return left.length ? `Not put back: ${left.join(", ")}. ${left.length > 1 ? "Those are" : "That is"} in My cards again already, or you took the purchase back.` : "";
}

// ---------------------------------------------------------------- asking ahead

function dropAsks(userId: number, showId: number): void {
  getDb().prepare("DELETE FROM sell_asks WHERE user_id = ? AND show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)").run(userId, showId);
}
/** One alert for a person and a table, however often they ask. */
const askKey = (showVendorId: number, userId: number) => `sell-ask:${showVendorId}:${userId}`;
/** "Shall I bring these over?" The one thing that shows a vendor what somebody has with them: these cards, to this table, with their name. */
export function askAhead(userId: number, showVendorId: number, keys: readonly string[], at: Clock = new Date()): void {
  assertActive(userId);
  const reg = getDb().prepare("SELECT sv.show_id AS show_id, sv.user_id AS user_id, sv.removed_at AS gone FROM show_vendors sv WHERE sv.id = ?").get(showVendorId) as { show_id: number; user_id: number; gone: string } | undefined;
  if (!reg || reg.gone) throw new NotFoundError("That vendor is no longer at this show");
  if (reg.user_id === userId) throw new ValidationError("That is your own table");
  assertReach(userId, reg.user_id);
  const show = openShow(reg.show_id, at), plan = sellPlan(userId, reg.show_id, at)!, table = plan.tables.find((t) => t.id === showVendorId);
  if (!table) throw new ValidationError("That table is no longer on your round");
  if (table.ask) return;
  const things = [...table.cards, ...table.also].filter((k) => keys.includes(k)).slice(0, MAX_AHEAD);
  if (!things.length) throw new ValidationError("Choose at least one card to ask about");
  const others = plan.tables.filter((t) => t.ask === "asked").length;
  if (others >= MAX_ASKS) throw new ValidationError(`You are waiting for ${others} answers already. Take one back first.`);
  getDb().prepare("INSERT OR REPLACE INTO sell_asks (show_vendor_id, user_id, things, created_at) VALUES (?, ?, ?, ?)").run(showVendorId, userId, JSON.stringify(things), nowIso());
  // No names and no value: an alert can be read over somebody's shoulder. One for a person and a table, however often it is taken back.
  notify(reg.user_id, { kind: "sell", dedupeKey: askKey(showVendorId, userId), href: `/my-shows/${show.slug}/buy#asked`, text: `Somebody at ${show.name} has ${things.length === 1 ? "a card" : `${things.length} cards`} to sell and asks if they should bring ${things.length === 1 ? "it" : "them"} over.` });
}
/** From then on the table sees nothing of it. */
export function takeBackAsk(userId: number, showVendorId: number): void {
  getDb().prepare("DELETE FROM sell_asks WHERE user_id = ? AND show_vendor_id = ?").run(userId, showVendorId);
}
export interface AskedAhead { id: number; name: string; status: "asked" | "yes" | "no"; at: string; cards: SellCard[] }
/** For the vendor: who asked to bring what over. Only what was sent, and only while it is still on that person's list. */
export function askedAhead(vendorUserId: number, show: Show, at: Clock = new Date()): AskedAhead[] {
  const reg = showPhase(show, at) === "past" ? null : getRegistration(vendorUserId, show.id);
  if (!reg) return [];
  const rows = getDb().prepare("SELECT a.id, a.user_id, a.things, a.status, a.created_at, u.name FROM sell_asks a JOIN users u ON u.id = a.user_id WHERE a.show_vendor_id = ? AND a.status <> 'no' ORDER BY a.id LIMIT 60").all(reg.id) as { id: number; user_id: number; things: string; status: "asked" | "yes"; created_at: string; name: string }[];
  if (!rows.length) return [];
  const closed = closedTo(vendorUserId);
  return rows.filter((r) => !closed.has(r.user_id)).flatMap((r) => {
    const l = read(r.user_id, show.id), keys = JSON.parse(r.things) as string[];
    const cards = free(r.user_id, cardsOf(r.user_id, l.cards.filter((id) => keys.includes(`c${id}`)))), values = ownValues(cards.map((c) => c.id));
    const shown = [
      ...cards.map((c): SellCard => ({ key: `c${c.id}`, name: c.name, count: 1, value: values[c.id] ?? null, face: { name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url } })),
      ...l.lines.filter((x) => keys.includes(`l${x.k}`)).map((x): SellCard => ({ key: `l${x.k}`, name: x.text, count: 1, value: null, face: null })),
    ];
    return shown.length ? [{ id: r.id, name: r.name, status: r.status, at: r.created_at, cards: shown }] : [];
  });
}
/** "Bring it over", or "Not today". The first answer counts. */
export function answerAhead(vendorUserId: number, askId: number, yes: boolean, at: Clock = new Date()): void {
  assertActive(vendorUserId);
  const a = getDb().prepare("SELECT a.id, a.user_id, a.status, a.created_at, sv.id AS reg, sv.user_id AS vendor, sv.show_id, sv.booth, v.name FROM sell_asks a JOIN show_vendors sv ON sv.id = a.show_vendor_id JOIN users v ON v.id = sv.user_id WHERE a.id = ?").get(askId) as
    { id: number; user_id: number; status: string; created_at: string; reg: number; vendor: number; show_id: number; booth: string; name: string } | undefined;
  if (!a || a.vendor !== vendorUserId) throw new NotFoundError("They have taken that back");
  if (a.status !== "asked") return;
  const show = openShow(a.show_id, at);
  assertReach(vendorUserId, a.user_id);
  getDb().prepare("UPDATE sell_asks SET status = ? WHERE id = ? AND status = 'asked'").run(yes ? "yes" : "no", askId);
  notify(a.user_id, { kind: "sell", dedupeKey: `sell-answer:${a.id}@${a.created_at}`, href: `/shows/${show.slug}/sell`, text: yes ? `${a.name}${a.booth ? `, booth ${a.booth}` : ""}, says: bring it over.` : `${a.name} says not today.` });
}
/** These cards of theirs are deleted: off their lists, and a question that was about nothing else is over. The table that was asked reads that. */
export function offSellLists(userId: number, cardIds: readonly number[]): void {
  const db = getDb(), gone = new Set(cardIds);
  for (const { show_id } of db.prepare("SELECT show_id FROM selling_lists WHERE user_id = ?").all(userId) as { show_id: number }[]) {
    const l = read(userId, show_id), show = getShow(show_id);
    if (!show || ![...l.cards, ...(l.off ?? [])].some((id) => gone.has(id))) continue;
    if (l.off) l.off = l.off.filter((id) => !gone.has(id));
    l.cards = l.cards.filter((id) => !gone.has(id));
    for (const id of gone) delete l.said?.[`c${id}`];
    save(userId, show, l);
    const left = new Set([...l.cards.map((id) => `c${id}`), ...l.lines.map((x) => `l${x.k}`)]);
    const asks = db.prepare("SELECT a.id, a.things, a.status, a.created_at, sv.id AS reg, sv.user_id AS vendor, u.name FROM sell_asks a JOIN show_vendors sv ON sv.id = a.show_vendor_id JOIN users u ON u.id = a.user_id WHERE a.user_id = ? AND sv.show_id = ? AND a.status <> 'no'")
      .all(userId, show_id) as { id: number; things: string; status: "asked" | "yes"; created_at: string; reg: number; vendor: number; name: string }[];
    for (const a of asks) {
      const were = JSON.parse(a.things) as string[], n = were.length;
      if (!were.some((k) => gone.has(Number(k.slice(1))) && k[0] === "c") || were.some((k) => left.has(k))) continue;
      db.prepare("DELETE FROM sell_asks WHERE id = ?").run(a.id);
      if (closedTo(a.vendor).has(userId)) continue;
      const href = `/my-shows/${show.slug}/buy`, them = n === 1 ? "It is" : "They are";
      notify(a.vendor, { kind: "sell", dedupeKey: askKey(a.reg, userId), href, text: `Somebody at ${show.name} asked if they should bring ${n === 1 ? "a card" : `${n} cards`} over. ${them} no longer offered.` });
      // They said yes, and may be waiting for them.
      if (a.status === "yes") notify(a.vendor, { kind: "sell", dedupeKey: `sell-gone:${a.id}@${a.created_at}`, href, text: `${a.name} is not bringing the ${n === 1 ? "card" : "cards"} over that you said yes to. ${them} no longer offered.` });
    }
  }
}
/** For the top of their case page. */
export function asksAheadWaiting(vendorUserId: number, show: Show): number {
  return askedAhead(vendorUserId, show).filter((a) => a.status === "asked").length;
}

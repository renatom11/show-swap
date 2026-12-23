// The warm-up: what one person likes, from a minute of yes and no, and what that finds at a show. How it is worked out is in
// src/lib/taste; here are the answers people keep and the cards of a show.
// A taste belongs to one person. Every function here takes the person it is for, nothing that is made for vendors or organizers
// reads taste_answers (not demand.ts, not asks.ts), and it is never counted for anybody. A want somebody accepts is an ordinary want.
import { getDb } from "@/lib/db";
import { boothIndex, matchBooths, type FloorMap } from "@/lib/floormap";
import { showPhase, type Clock } from "@/lib/format";
import type { Cell } from "@/lib/route";
import { planLoop, MAX_LOOP_STOPS } from "@/lib/route/loop";
import {
  FEWEST_CARDS, Learner, LONGEST, dealDeck, isProduct, portrait, reasonFor, roundLength, sameDesign, traitsOf, wantIdeas,
  type Answer, type Portrait, type TasteCard, type WantIdea,
} from "@/lib/taste";
import type { CardLocation, CaseEntry, Intent, Show, ShowCardStatus, Want } from "@/lib/types";
import type { ShowSearch } from "./case";
import { searchShowIds } from "./case";
import { NotFoundError, ValidationError } from "./errors";
import { getShowMap } from "./maps";
import { getCaseEntries, marketValues, type MarketValues } from "./market";
import { getShow, listShows } from "./shows";
import { chunks, clampLimit, clampOffset, nowIso, placeholders, tx } from "./util";
import { getRegistration } from "./vendors";
import { wantMatcher, type MatchableCard } from "./want-match";
import { isVagueWant } from "./wants";

/** Answers kept per person: the newest four rounds. */
export const MAX_ANSWERS = LONGEST * 4;
/** Shown to somebody as "your kind of card" from here on. */
const LIKELY = 0.5;
const CARDS_PER_BOOTH = 3;

/** One answer, as the phone sends it. */
export interface AnswerRef { id: number; liked: boolean }
export type KeptAnswer = Answer & { show_id: number | null };

const FIELDS = "c.name AS name, c.category AS category, c.set_name AS set_name, c.card_number AS card_number, c.year AS year, c.variant AS variant, c.grader AS grader, c.grade AS grade";
type FieldRow = Omit<TasteCard, "cents"> & { card_id: number };
const toTaste = ({ card_id, ...c }: FieldRow, values: MarketValues): TasteCard => ({
  id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
  grader: c.grader, grade: c.grade, cents: values[card_id]?.cents ?? null,
});

// ---------------------------------------------------------------- the answers

/** What this person said, oldest first. */
export function getTaste(userId: number): KeptAnswer[] {
  const rows = getDb().prepare("SELECT show_card_id, show_id, liked, card FROM taste_answers WHERE user_id = ? ORDER BY id").all(userId) as {
    show_card_id: number; show_id: number | null; liked: number; card: string;
  }[];
  return rows.map((r) => ({ card: { ...(JSON.parse(r.card) as TasteCard), id: r.show_card_id }, liked: r.liked === 1, show_id: r.show_id }));
}

/** The answers behind these references, in their order: what a phone kept for somebody who is not signed in. Cards that are gone from every case are left out. */
export function readAnswers(refs: readonly AnswerRef[]): KeptAnswer[] {
  const newest = new Map(refs.slice(-MAX_ANSWERS).filter((r) => Number.isInteger(r.id) && r.id > 0).map((r) => [r.id, r.liked === true]));
  const rows = chunks([...newest.keys()]).flatMap(
    (ids) =>
      getDb()
        .prepare(`SELECT sc.id AS id, c.id AS card_id, sv.show_id AS show_id, ${FIELDS} FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id WHERE sc.id IN (${placeholders(ids.length)})`)
        .all(...ids) as (FieldRow & { show_id: number })[],
  );
  const values = marketValues(rows.map((r) => r.card_id));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return [...newest].flatMap(([id, liked]) => {
    const r = byId.get(id);
    return r ? [{ card: toTaste(r, values), liked, show_id: r.show_id }] : [];
  });
}

function store(userId: number, answers: readonly KeptAnswer[]): void {
  const db = getDb();
  const put = db.prepare("INSERT INTO taste_answers (user_id, show_card_id, show_id, liked, card, at) VALUES (?, ?, ?, ?, ?, ?)");
  const drop = db.prepare("DELETE FROM taste_answers WHERE user_id = ? AND show_card_id = ?");
  const now = nowIso();
  for (const a of answers) {
    drop.run(userId, a.card.id);
    put.run(userId, a.card.id, a.show_id, a.liked ? 1 : 0, JSON.stringify(a.card), now);
  }
  db.prepare("DELETE FROM taste_answers WHERE user_id = ? AND id NOT IN (SELECT id FROM taste_answers WHERE user_id = ? ORDER BY id DESC LIMIT ?)").run(userId, userId, MAX_ANSWERS);
}

/** Only cards of this show, one answer each. Throws when nothing is left. */
export function checkRound(showId: number, refs: readonly AnswerRef[], at: Clock = new Date()): KeptAnswer[] {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (showPhase(show, at) === "past") throw new ValidationError("That show is over");
  const answers = readAnswers(refs.slice(0, LONGEST)).filter((a) => a.show_id === showId);
  if (!answers.length) throw new ValidationError("Those cards have left their cases. Play again with the ones that are here now.");
  return answers;
}

/** Keep a finished round. It takes the place of an earlier one at the same show; what was said at other shows stays. */
export function saveRound(userId: number, showId: number, refs: readonly AnswerRef[], at: Clock = new Date()): void {
  const answers = checkRound(showId, refs, at);
  tx(() => {
    getDb().prepare("DELETE FROM taste_answers WHERE user_id = ? AND show_id = ?").run(userId, showId);
    store(userId, answers);
  });
}

/** Signing up or in: what the phone kept goes into the account. Returns how many answers came along. */
export function carryTaste(userId: number, refs: readonly AnswerRef[]): number {
  const answers = readAnswers(refs);
  if (answers.length) tx(() => store(userId, answers));
  return answers.length;
}

export function forgetAnswer(userId: number, showCardId: number): void {
  getDb().prepare("DELETE FROM taste_answers WHERE user_id = ? AND show_card_id = ?").run(userId, showCardId);
}
/** Everything, for good. */
export function forgetTaste(userId: number): void {
  getDb().prepare("DELETE FROM taste_answers WHERE user_id = ?").run(userId);
}

/** What ShowSwap thinks somebody likes, from their answers alone. Null before the first one. */
export function tasteOf(answers: readonly Answer[]): { portrait: Portrait; answers: { card: TasteCard; liked: boolean; why: string }[] } | null {
  if (!answers.length) return null;
  return {
    portrait: portrait(answers),
    answers: answers.map((a, i) => ({ card: a.card, liked: a.liked, why: reasonFor(answers.slice(0, i), a.card) })),
  };
}

/** What they said about this very card, null when they were not asked. The number of a deleted case entry can be given out again, so the card is compared too. */
function saidTo(answers: readonly Answer[]): (c: TasteCard) => boolean | null {
  const by = new Map(answers.map((a) => [a.card.id, a]));
  return (c) => { const a = by.get(c.id); return a && sameDesign(a.card) === sameDesign(c) ? a.liked : null; };
}

// ---------------------------------------------------------------- the cards of a show

interface RoomCard extends TasteCard, MatchableCard {
  card_id: number; image_url: string; condition: string; location: CardLocation; status: ShowCardStatus; intent: Intent; show_vendor_id: number;
}
/** Every card somebody can still go and look at, except their own. */
function room(showId: number, viewerId: number | null): RoomCard[] {
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS id, c.id AS card_id, ${FIELDS}, c.image_url AS image_url, c.condition AS condition, c.intent AS intent, c.owner_id AS owner_id, t.text AS text,
              sc.location AS location, sc.status AS status, sc.show_vendor_id AS show_vendor_id
       FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id
       WHERE sv.show_id = ? AND sv.user_id <> ? AND sc.status IN ('available','reserved') AND sc.location <> 'off_site' ORDER BY sc.id`,
    )
    .all(showId, viewerId ?? 0) as Omit<RoomCard, "cents">[];
  const values = marketValues(rows.map((r) => r.card_id));
  return rows.map((r) => ({ ...r, cents: values[r.card_id]?.cents ?? null }));
}

export type DeckCard = TasteCard & { image_url: string; condition: string; source: NonNullable<MarketValues[number]>["source"] | null };
export interface WarmUp {
  deck: DeckCard[];
  /** How many cards to ask about, at least and at most. Zero: too few to play with. */
  least: number;
  most: number;
  /** Different cards at the show so far. */
  different: number;
}
/** The cards to choose from for one round. */
export function warmUpDeck(showId: number, viewerId: number | null): WarmUp {
  const cards = room(showId, viewerId);
  const different = new Set(cards.filter((c) => !isProduct(c)).map(sameDesign)).size;
  const deck = dealDeck(cards);
  const values = marketValues(deck.map((c) => c.card_id));
  return {
    ...roundLength(different), different,
    deck: deck.map((c) => ({ ...toTaste(c, values), image_url: c.image_url, condition: c.condition, source: values[c.card_id]?.source ?? null })),
  };
}

/** The show to send somebody to who has no wants yet: on now, or the next one with enough in its cases. */
export function warmUpShow(at: Clock = new Date()): Show | null {
  return listShows({ upcoming: true, today: at }).find((s) => canWarmUp(s, at)) ?? null;
}
export function canWarmUp(show: Show, at: Clock = new Date()): boolean {
  if (showPhase(show, at) === "past") return false;
  const { n } = getDb()
    .prepare("SELECT COUNT(*) AS n FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sc.status IN ('available','reserved') AND sc.location <> 'off_site'")
    .get(show.id) as { n: number };
  return n >= FEWEST_CARDS;
}

export interface TasteBooth {
  show_vendor_id: number;
  vendor_name: string;
  booth: string;
  /** Position on the walk, null when the booth is not on the map (or the show has none). */
  number: number | null;
  path: Cell[];
  directions: string[];
  /** `said`: they gave this very card a yes. */
  cards: { card: CaseEntry; said: boolean }[];
}
export interface WarmUpResult {
  portrait: Portrait;
  map: FloorMap | null;
  start: ReturnType<typeof planLoop>["start"];
  /** In walking order. */
  booths: TasteBooth[];
  walking: number | null;
  /** `have`: on their want list in these very words. */
  ideas: (WantIdea & { have: boolean })[];
  /** Cards at the show that look like theirs, those on the walk included. */
  likely: number;
  /** Only after a round without a yes: names with the most cards here that they were not shown. */
  others: { name: string; cards: number }[];
}

/**
 * What the answers come to at one show: who they are, a walk of at most six booths, and wants to accept. `answers` in the order they
 * were given.
 */
export function warmUpResult(answers: readonly Answer[], showId: number, viewerId: number | null): WarmUpResult {
  const cards = room(showId, viewerId);
  const learner = new Learner(cards, answers);
  const who = portrait(answers);
  const said = saidTo(answers);
  // A no is a no, whatever the pattern says; a yes is a yes.
  const scored = cards.map((c) => ({ c, p: said(c) !== null ? (said(c) ? 2 : 0) : who.kind === "clear" && !isProduct(c) ? learner.score(c) : 0 })).filter((s) => s.p >= LIKELY);
  // Personal collection is on the walk only when they picked it themselves.
  const wanted = scored.filter((s) => s.c.intent !== "pc" || s.p > 1);
  const byBooth = new Map<number, typeof scored>();
  for (const s of wanted) byBooth.set(s.c.show_vendor_id, [...(byBooth.get(s.c.show_vendor_id) ?? []), s]);
  const picked = [...byBooth.entries()].map(([id, list]) => {
    const best = list.sort((a, b) => b.p - a.p || (b.c.cents ?? 0) - (a.c.cents ?? 0) || a.c.id - b.c.id).slice(0, CARDS_PER_BOOTH);
    return { id, best, worth: best.reduce((n, b) => n + b.p, 0) + Math.min(list.length, 20) / 100 };
  }).sort((a, b) => b.worth - a.worth || a.id - b.id).slice(0, MAX_LOOP_STOPS);

  const entries = new Map(getCaseEntries(picked.flatMap((b) => b.best.map((s) => s.c.id))).map((e) => [e.show_card_id, e]));
  const booths = picked.map(({ id, best }): TasteBooth => {
    const own = best.map((s) => ({ card: entries.get(s.c.id)!, said: s.p > 1 }));
    return { show_vendor_id: id, vendor_name: own[0].card.vendor_name, booth: own[0].card.booth, number: null, path: [], directions: [], cards: own };
  });
  const map = getShowMap(showId);
  let start: WarmUpResult["start"] = null, walking: number | null = null;
  if (map && booths.length) {
    const index = boothIndex(map.booths.map((b) => b.label));
    const mine = viewerId === null ? undefined : matchBooths(getRegistration(viewerId, showId)?.booth ?? "", index)[0];
    const loop = planLoop({ map, here: mine ?? null, left: null, stops: booths.map((b) => ({ id: b.show_vendor_id, booths: matchBooths(b.booth, index), pulls: true })) });
    start = loop.start;
    walking = loop.legs.length ? loop.walking : null;
    loop.legs.forEach((leg, i) => Object.assign(booths.find((b) => b.show_vendor_id === leg.id)!, { number: i + 1, booth: leg.booth, path: leg.path, directions: leg.steps }));
  }
  booths.sort((a, b) => (a.number ?? 99) - (b.number ?? 99));

  const have = viewerId === null ? [] : (getDb().prepare("SELECT * FROM wants WHERE user_id = ?").all(viewerId) as Want[]);
  const listed = (query: string, form: Want["form"]) => have.some((w) => w.query.trim().toLowerCase() === query.toLowerCase() && w.form === form);
  const find = wantMatcher(cards);
  const count = (query: string, form: Want["form"]) => {
    if (isVagueWant(query)) return 0;
    const hits = find({ user_id: viewerId ?? 0, query, form, min_grade: null });
    // Half the room is no want; and everything it finds may be on the list by other words.
    if (cards.length >= 30 && hits.length > cards.length / 3) return 0;
    const covered = !listed(query, form) && have.some((w) => { const theirs = new Set(find({ user_id: viewerId ?? 0, query: w.query, form: w.form, min_grade: w.min_grade })); return hits.length > 0 && hits.every((h) => theirs.has(h)); });
    return covered ? 0 : hits.length;
  };
  return {
    portrait: who, map, start, booths, walking, ideas: wantIdeas(learner, who.likings, count).map((i) => ({ ...i, have: listed(i.query, i.form) })), likely: scored.length,
    others: who.kind === "none" ? notShown(cards, answers) : [],
  };
}

function notShown(cards: readonly RoomCard[], answers: readonly Answer[]): WarmUpResult["others"] {
  const shown = new Set(answers.flatMap((a) => traitsOf(a.card).who.map((w) => w.key)));
  const names = new Map<string, { name: string; cards: number }>();
  for (const c of cards) {
    const w = traitsOf(c).who[0];
    if (!w || shown.has(w.key)) continue;
    const n = names.get(w.key) ?? { name: w.label, cards: 0 };
    n.cards++;
    names.set(w.key, n);
  }
  return [...names.values()].sort((a, b) => b.cards - a.cards || (a.name < b.name ? -1 : 1)).slice(0, 8);
}

/** "More like these": every match of the search, the likeliest first. Nothing is left out, and what is gone still comes last. */
export function searchShowByTaste(answers: readonly Answer[], showId: number, filters: ShowSearch = {}): { entries: CaseEntry[]; values: MarketValues; total: number } {
  const all = searchShowIds(showId, filters);
  const rows = getDb()
    .prepare(`SELECT sc.id AS id, c.id AS card_id, ${FIELDS}, sc.status AS status FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id WHERE sv.show_id = ? ORDER BY sc.id`)
    .all(showId) as (FieldRow & { status: ShowCardStatus })[];
  const values = marketValues(rows.map((r) => r.card_id));
  const cards = new Map(rows.map((r) => [r.id, { status: r.status, taste: toTaste(r, values) }]));
  const learner = new Learner([...cards.values()].map((c) => c.taste), answers);
  const said = saidTo(answers);
  const rank = (id: number) => {
    const c = cards.get(id);
    if (!c) return -2;
    const yes = said(c.taste);
    const p = yes !== null ? Number(yes) : learner.score(c.taste);
    return p - (c.status === "sold" || c.status === "traded" ? 2 : 0);
  };
  const offset = clampOffset(filters.offset);
  const page = all.map((r, i) => ({ id: r.show_card_id, i, p: Math.round(rank(r.show_card_id) * 1000) })).sort((a, b) => b.p - a.p || a.i - b.i).slice(offset, offset + clampLimit(filters.limit, 60));
  const entries = getCaseEntries(page.map((r) => r.id));
  return { entries, values: Object.fromEntries(entries.map((e) => [e.id, values[e.id] ?? null])), total: all.length };
}

/** For a visitor at one booth whose lists say nothing about it: up to three cards there of the kind they said yes to. */
export function tasteAtBooth(answers: readonly Answer[], showId: number, showVendorId: number, viewerId: number | null): CaseEntry[] {
  if (!answers.some((a) => a.liked)) return [];
  const cards = room(showId, viewerId);
  const learner = new Learner(cards, answers);
  const clear = portrait(answers).kind === "clear";
  const said = saidTo(answers);
  const best = cards.filter((c) => c.show_vendor_id === showVendorId && !isProduct(c))
    .map((c) => ({ id: c.id, cents: c.cents ?? 0, p: said(c) !== null ? (said(c) ? 2 : 0) : clear ? learner.score(c) : 0 }))
    .filter((c) => c.p >= LIKELY).sort((a, b) => b.p - a.p || b.cents - a.cents || a.id - b.id).slice(0, CARDS_PER_BOOTH);
  return getCaseEntries(best.map((b) => b.id));
}

/** Nothing on their want list yet, paused or not: who the warm-up is for. */
export function hasNoWants(userId: number): boolean {
  return !getDb().prepare("SELECT 1 FROM wants WHERE user_id = ? LIMIT 1").get(userId);
}

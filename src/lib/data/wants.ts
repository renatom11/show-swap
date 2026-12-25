import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { properWords } from "@/lib/search/meaning";
import type { Show, Want, WantForm } from "@/lib/types";
import type { GlobalCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { unsendWant } from "./along";
import { unshareWant } from "./hunt-share";
import { getCaseEntries } from "./market";
import { isThere, listedIn } from "./sheets";
import { cleanNote } from "./note";
import { getShow } from "./shows";
import { withdrawSightingAsks } from "./sightings";
import { assertOneOf, chunks, cleanIds, normalizeText, nowIso, placeholders, showTodaySql, tokenize } from "./util";
import { counted, enough } from "./small-groups";
import { activeWantsFor, caseMatcher, meantBy, wantMatcher, type MatchableCard, type WantCriteria } from "./want-match";

export const WANT_FORMS: readonly WantForm[] = ["any", "graded", "raw"];
export const MAX_WANT_LENGTH = 80;
export const MAX_WANTS = 50;
/** Matches listed per want; match_count has the real total. */
export const MATCHES_PER_WANT = 40;

export interface WantInput {
  query: string;
  form?: WantForm;
  /** 1 to 10 in half steps. Only graded cards have one, so it turns form "any" into "graded". */
  min_grade?: number | null;
  /** Only this show. Left out or null: every show. */
  show_id?: number | null;
  /** "For whom, or a note": nobody but its owner ever sees it. Left out: as it was. */
  note?: string;
}

/** Words that describe half the cards at a show. A want needs something besides these. */
const GENERIC = new Set(
  (
    "a an and any the of for or in with my all some " +
    "card cards tcg ccg single singles slab slabs slabbed graded raw ungraded grade grader lot lots sealed pack packs box boxes " +
    "psa bgs bvg cgc sgc tag csg gem mint near excellent good poor played lightly moderately heavily damaged nm lp mp hp dmg ex " +
    "set base holo holos foil foils reverse rare rares common uncommon ultra secret promo promos insert inserts parallel parallels " +
    "rookie rookies rc auto autos autograph autographs autographed signed patch numbered refractor refractors silver gold " +
    "edition 1st first unlimited vintage modern cheap best nice " +
    "pokemon magic mtg yugioh onepiece lorcana sports sport basketball football baseball hockey soccer nba nfl mlb nhl wnba ufc"
  ).split(" "),
);

/**
 * True when the text says nothing about which card: only numbers, grades and words like "holo" or "pokemon", or too few
 * letters to mean anything ("ch"). Short names are fine when their words add up ("Ho-Oh").
 */
export function isVagueWant(query: string): boolean {
  const words = tokenize(query).filter((t) => !GENERIC.has(t));
  // A nickname can be short and still say exactly which card: "mj", "sga". "oh" alone is half of Ho-Oh, so the game goes first.
  const telling = properWords(words).join(" ").replace(/\byu gi oh\b/, " ").split(" ").filter((t) => !GENERIC.has(t) && /\p{L}/u.test(t));
  // Scripts such as Japanese say more per character.
  if (telling.some((t) => /[^\u0000-\u024f]/.test(t) && t.length >= 2)) return false;
  return telling.join("").replace(/[^\p{L}]/gu, "").length < 3;
}

export interface OpenCard extends Omit<MatchableCard, "text"> { show_card_id: number; card_id: number; show_id: number }

/** Every card still to be had at a show that has not ended and that one of these wants could mean: soonest show first, then by name. */
export function openCards(wants: readonly Pick<Want, "query">[], at?: Clock): OpenCard[] {
  const today = showTodaySql(at);
  const only = meantBy(wants);
  return getDb()
    .prepare(
      `SELECT sc.id AS show_card_id, c.id AS card_id, s.id AS show_id, CASE WHEN sc.lent > 0 THEN sv.user_id ELSE c.owner_id END AS owner_id, c.grader AS grader, c.grade AS grade, c.year AS year
       FROM shows s JOIN show_vendors sv ON sv.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = sv.id
       JOIN cards c ON c.id = sc.card_id
       WHERE sv.removed_at = '' AND s.called_off = '' AND s.ends_on >= ${today.sql} AND sc.status IN ('available','reserved') AND ${only.sql}
       ORDER BY s.starts_on, s.id, c.name COLLATE NOCASE, sc.id`,
    )
    .all(...today.params, ...only.params) as OpenCard[];
}
/** How many there are of them, whatever they are. */
function countOpenCards(): number {
  const today = showTodaySql();
  return (getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM shows s JOIN show_vendors sv ON sv.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = sv.id
       WHERE sv.removed_at = '' AND s.called_off = '' AND s.ends_on >= ${today.sql} AND sc.status IN ('available','reserved')`,
    )
    .get(...today.params) as { n: number }).n;
}

function ownWant(userId: number, wantId: number): Want {
  const w = getDb().prepare("SELECT * FROM wants WHERE id = ?").get(wantId) as Want | undefined;
  if (!w) throw new NotFoundError("That is no longer on your want list");
  if (w.user_id !== userId) throw new NotAllowedError("That want list belongs to someone else");
  return w;
}

/** Checks everything about a want before it is saved. `current`: the want being edited. */
function clean(userId: number, input: WantInput, current?: Want): Pick<Want, "query" | "form" | "min_grade" | "show_id" | "note"> {
  const query = String(input.query ?? "").replace(/\s+/g, " ").trim();
  if (!query) throw new ValidationError("Write down the card you are looking for");
  if (query.length > MAX_WANT_LENGTH) throw new ValidationError(`Keep it under ${MAX_WANT_LENGTH} characters: a name, a set, a number`);
  if (isVagueWant(query)) {
    throw new ValidationError(`“${query}” would match far too many cards. Add the name of a card, player or set, like “charizard base set”.`);
  }
  let form = assertOneOf(input.form ?? "any", WANT_FORMS, "choice of graded or raw");
  const min_grade = input.min_grade ?? null;
  if (min_grade !== null) {
    if (!(min_grade >= 1 && min_grade <= 10 && Number.isInteger(min_grade * 2))) throw new ValidationError("Pick a minimum grade from 1 to 10");
    if (form === "raw") throw new ValidationError("Raw cards have no grade. Take off the minimum grade, or look for graded cards.");
    form = "graded";
  }
  const note = input.note === undefined ? current?.note ?? "" : cleanNote(input.note);
  const show_id = input.show_id ?? null;
  if (show_id !== null && show_id !== current?.show_id) {
    const show = getShow(show_id);
    if (!show) throw new ValidationError("That show is no longer listed");
    if (showPhase(show) === "past") throw new ValidationError("That show is over. Pick one that is still to come, or any show.");
  }

  const same = (getDb().prepare("SELECT * FROM wants WHERE user_id = ?").all(userId) as Want[]).some(
    (w) => w.id !== current?.id && normalizeText(w.query) === normalizeText(query) && w.form === form && w.min_grade === min_grade && w.show_id === show_id,
  );
  if (same) throw new ValidationError(`“${query}” is already on your want list`);

  // The word list cannot know every set or brand, so also look at what is really on show.
  if (query !== current?.query) {
    const all = countOpenCards();
    const n = all < 30 ? 0 : caseMatcher(openCards([{ query }]))({ user_id: 0, query, form: "any", min_grade: null }).length;
    if (n > all / 3) throw new ValidationError(`“${query}” matches ${n} of the ${all} cards on show right now. Add a word, like a name or a number.`);
  }
  return { query, form, min_grade, show_id, note };
}

/** Put something on your want list. Sends no alerts: what is already on show is listed with the want. */
export function createWant(userId: number, input: WantInput): Want {
  const db = getDb();
  const w = clean(userId, input);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM wants WHERE user_id = ?").get(userId) as { n: number };
  if (n >= MAX_WANTS) throw new ValidationError(`A want list holds ${MAX_WANTS} entries. Delete one to make room.`);
  const now = nowIso();
  const { lastInsertRowid } = db
    .prepare("INSERT INTO wants (user_id, query, form, min_grade, show_id, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(userId, w.query, w.form, w.min_grade, w.show_id, w.note, now, now);
  return ownWant(userId, Number(lastInsertRowid));
}

/** Replaces every field of the want. Owner only. Sends no alerts, like createWant. */
export function updateWant(userId: number, wantId: number, input: WantInput): Want {
  const old = ownWant(userId, wantId);
  const w = clean(userId, input, old);
  // A vendor who was asked for the card they wanted before must not go on looking for it.
  if ((["query", "form", "min_grade", "show_id"] as const).some((k) => w[k] !== old[k])) withdrawSightingAsks(userId, { wantId });
  getDb()
    .prepare("UPDATE wants SET query = ?, form = ?, min_grade = ?, show_id = ?, note = ?, updated_at = ? WHERE id = ?")
    .run(w.query, w.form, w.min_grade, w.show_id, w.note, nowIso(), wantId);
  return ownWant(userId, wantId);
}

/** Paused wants stay on the list but send no alerts. Owner only. */
export function setWantPaused(userId: number, wantId: number, paused: boolean): Want {
  ownWant(userId, wantId);
  // The vendor was told that they hear when it is in the case, and now they would not.
  if (paused) withdrawSightingAsks(userId, { wantId });
  getDb().prepare("UPDATE wants SET paused = ?, updated_at = ? WHERE id = ?").run(paused ? 1 : 0, nowIso(), wantId);
  return ownWant(userId, wantId);
}

/** Owner only. Alerts it already sent stay. */
export function deleteWant(userId: number, wantId: number): void {
  ownWant(userId, wantId);
  withdrawSightingAsks(userId, { wantId });
  unshareWant(userId, wantId);
  unsendWant(userId, wantId);
  getDb().prepare("DELETE FROM wants WHERE id = ?").run(wantId);
}

export type WantView = Want & {
  /** The show it is limited to, if any. */
  show: Show | null;
  /** Cards it matches now at live and upcoming shows. Not your own, not sold or traded. */
  match_count: number;
  /** The first MATCHES_PER_WANT of them, soonest show first. */
  matches: GlobalCaseEntry[];
};

/** These cards as a page prints them, each with its show. */
export function placed(cards: readonly OpenCard[]): GlobalCaseEntry[] {
  const entries = new Map(getCaseEntries([...new Set(cards.map((c) => c.show_card_id))]).map((e) => [e.show_card_id, e])), shows = new Map<number, Show | null>();
  return cards.flatMap((c) => {
    if (!shows.has(c.show_id)) shows.set(c.show_id, getShow(c.show_id));
    const e = entries.get(c.show_card_id), s = shows.get(c.show_id);
    if (!e || !s) return [];
    return [{
      ...e, show_slug: s.slug, show_name: s.name, starts_on: s.starts_on, ends_on: s.ends_on,
      city: s.city, region: s.region, venue: s.venue, timezone: s.timezone,
    }];
  });
}

/** Your want list, newest first, each with what it matches right now. */
export function listWants(userId: number, at?: Clock): WantView[] {
  const wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? ORDER BY id DESC").all(userId) as Want[];
  if (!wants.length) return [];
  const find = caseMatcher(openCards(wants, at));
  const found = wants.map((w) => find(w).filter((c) => w.show_id === null || c.show_id === w.show_id));
  const shown = found.map((f) => f.slice(0, MATCHES_PER_WANT)), entries = new Map(placed(shown.flat()).map((e) => [e.show_card_id, e]));
  const shows = new Map([...new Set(wants.map((w) => w.show_id))].map((id) => [id, id === null ? null : getShow(id)]));
  return wants.map((w, i) => ({
    ...w, show: shows.get(w.show_id) ?? null, match_count: found[i].length,
    matches: shown[i].flatMap((c) => entries.get(c.show_card_id) ?? []),
  }));
}

/** For vendors: how many people want how many of their cards, never who. */
export interface CaseDemand { people: number; cards: number }

/**
 * How many of the cards still to be had in your case are on the want lists of enough other people, and how many people that is in all.
 * The minimum is per card: with one on the total alone, taking a card out and looking again would tell what one person is after.
 * Zeros when you have no case at the show or the show is over.
 */
export function caseDemand(userId: number, showId: number, at?: Clock): CaseDemand {
  const none = { people: 0, cards: 0 };
  const show = getShow(showId);
  if (!show || showPhase(show, at) === "past") return none;
  const reg = getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as { id: number } | undefined;
  const cards = reg ? listedIn(reg.id, userId).filter(isThere) : [];
  if (!cards.length) return none;
  const wanted = wantedBy(userId, showId, caseMatcher(cards));
  return { people: new Set([...wanted.values()].flatMap((who) => [...who])).size, cards: wanted.size };
}

/** Card id -> who wants it, for the cards that enough people do (./small-groups). Only ever shown to the vendor as a number. */
export function wantedBy<C extends { card_id: number }>(vendorId: number, showId: number, find: (want: WantCriteria) => C[]): Map<number, Set<number>> {
  const wants = activeWantsFor(vendorId, showId);
  const known = counted(vendorId, wants.map((w) => w.user_id));
  const out = new Map<number, Set<number>>();
  for (const w of wants) if (known.has(w.user_id)) for (const c of find(w)) out.set(c.card_id, (out.get(c.card_id) ?? new Set()).add(w.user_id));
  for (const [id, who] of out) if (!enough(who.size)) out.delete(id);
  return out;
}

/**
 * Card id -> how many people want it at this show, for the cards of yours that enough people do. For the add-cards picker.
 * Only your own cards are looked at.
 */
export function wantedCounts(userId: number, showId: number, cardIds: readonly number[], at?: Clock): Record<number, number> {
  const show = getShow(showId);
  const ids = cleanIds(cardIds);
  if (!ids.length || !show || showPhase(show, at) === "past") return {};
  const db = getDb();
  const cards = chunks(ids).flatMap(
    (part) =>
      db
        .prepare(
          `SELECT c.id AS card_id, c.owner_id AS owner_id, c.grader AS grader, c.grade AS grade, t.text AS text
           FROM cards c JOIN card_search t ON t.card_id = c.id WHERE c.owner_id = ? AND c.id IN (${placeholders(part.length)})`,
        )
        .all(userId, ...part) as (MatchableCard & { card_id: number })[],
  );
  return Object.fromEntries([...wantedBy(userId, showId, wantMatcher(cards))].map(([id, who]) => [id, who.size]));
}

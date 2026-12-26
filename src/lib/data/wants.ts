import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import { showPhase, type Clock } from "@/lib/format";
import { withoutOne } from "@/lib/search/deck";
import { codeAt, properWords } from "@/lib/search/meaning";
import type { Card, CardLocation, Intent, Show, Want, WantForm } from "@/lib/types";
import { isDeckGame } from "@/lib/wants/deck";
import { besideOf, copiesAfter, type Again } from "@/lib/wants/same";
import type { GlobalCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { unsendWant } from "./along";
import { unshareWant } from "./hunt-share";
import { getCaseEntries } from "./market";
import { gotFor } from "./hold-want";
import { isThere, listedIn } from "./sheets";
import { cleanNote } from "./note";
import { getShow } from "./shows";
import { withdrawSightingAsks } from "./sightings";
import { assertOneOf, chunks, cleanIds, normalizeText, nowIso, placeholders, showTodaySql, tokenize, tx } from "./util";
import { counted, enough } from "./small-groups";
import { activeWantsFor, caseMatcher, meantBy, wantMatcher, type MatchableCard, type WantCriteria } from "./want-match";
import { sameCardLines, saysSport, wantKey } from "./want-twins";

export const WANT_FORMS: readonly WantForm[] = ["any", "graded", "raw"];
export const MAX_WANT_LENGTH = 80;
/** A shop that buys for its customers comes with sixty and more. Every place that goes through somebody's wants takes this many. */
export const MAX_WANTS = 150;
/** With the ones they bought, which are kept so that a purchase can be taken back. */
const MAX_KEPT = 600;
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
  /** How many they need. Left out: as it was, or one. */
  copies?: number;
  /** Of a pasted deck: only cards of this game count. Left out: as it was, until they write another card. */
  game?: string;
}
export const MAX_COPIES = 99;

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
  const all = tokenize(query), words = all.filter((t) => !GENERIC.has(t));
  // "ST01-012" is one card, and has hardly a letter.
  if (all.some((_, i) => codeAt(all.slice(i)))) return false;
  // A nickname can be short and still say exactly which card: "mj", "sga". "oh" alone is half of Ho-Oh, so the game goes first.
  const telling = properWords(words).join(" ").replace(/\byu gi oh\b/, " ").split(" ").filter((t) => !GENERIC.has(t) && /\p{L}/u.test(t));
  // Scripts such as Japanese say more per character.
  if (telling.some((t) => /[^\u0000-\u024f]/.test(t) && t.length >= 2)) return false;
  return telling.join("").replace(/[^\p{L}]/gu, "").length < 3;
}

export interface OpenCard extends Omit<MatchableCard, "text">, Pick<Card, "name" | "category" | "set_name"> { show_card_id: number; card_id: number; show_id: number; intent: Intent; location: CardLocation; status: string }

/** Every card still to be had at a show that has not ended and that one of these wants could mean: soonest show first, then by name. */
export function openCards(wants: readonly Pick<Want, "query">[], at?: Clock): OpenCard[] {
  const today = showTodaySql(at);
  const only = meantBy(wants);
  return getDb()
    .prepare(
      `SELECT sc.id AS show_card_id, c.id AS card_id, s.id AS show_id, CASE WHEN sc.lent > 0 THEN sv.user_id ELSE c.owner_id END AS owner_id, c.grader AS grader, c.grade AS grade, c.year AS year, c.name AS name, c.category AS category, c.set_name AS set_name, c.intent AS intent, sc.location AS location, sc.status AS status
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

/** How many of the cards on show a want would match, or null when it is no more than a third of them. */
type Crowd = (query: string) => { n: number; all: number } | null;
/** For these wants, with everything they need read once. */
function crowdOf(queries: readonly string[]): Crowd {
  let all: number | null = null, find: ReturnType<typeof caseMatcher<OpenCard>> | null = null;
  return (query) => {
    all ??= countOpenCards();
    if (all < 30) return null;
    find ??= caseMatcher(openCards(queries.map((q) => ({ query: q }))));
    const n = find({ user_id: 0, query, form: "any", min_grade: null }).length;
    return n > all / 3 ? { n, all } : null;
  };
}
const ownWants = (userId: number) => getDb().prepare("SELECT * FROM wants WHERE user_id = ?").all(userId) as Want[];
type Line = ReturnType<typeof sameCardLines>;
const sameWant = (line: Line, a: Pick<Want, "query" | "form" | "min_grade" | "show_id">, b: Pick<Want, "query" | "form" | "min_grade" | "show_id">) =>
  line(a.query) === line(b.query) && a.form === b.form && a.min_grade === b.min_grade && a.show_id === b.show_id;
const FULL = `A want list holds ${MAX_WANTS} entries. Delete one to make room.`;
function assertRoom(own: readonly Want[]): void {
  if (own.filter((w) => w.paused < 2).length >= MAX_WANTS) throw new ValidationError(FULL);
  if (own.length >= MAX_KEPT) throw new ValidationError("There are too many cards under “Bought” on your want list. Delete some to make room.");
}

/** Their lines and those that come, to tell which mean the same card. */
const linesWith = (userId: number, own: readonly Want[], queries: readonly string[]): Line => sameCardLines(userId, [...own.map((w) => w.query), ...queries]);
const alreadyOn = (query: string, had: string) => new ValidationError(`“${query}” is already on your want list${normalizeText(had) === normalizeText(query) ? "" : `, as “${had}”`}`);
const oneLine = (query: unknown) => withoutOne(String(query ?? "").replace(/\s+/g, " ").trim());

/** Checks everything about a want before it is saved. `current`: the want being edited. `longer`: is told of a want for the same card that does not say the sport yet, which this one may replace. */
function clean(userId: number, input: WantInput, current?: Want, own = ownWants(userId), crowd: Crowd = crowdOf([String(input.query ?? "")]), line: Line = linesWith(userId, own, [oneLine(input.query)]), longer?: (w: Want) => void): Pick<Want, "query" | "form" | "min_grade" | "show_id" | "note" | "copies" | "game"> {
  const query = oneLine(input.query);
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
  const copies = input.copies ?? current?.copies ?? 1;
  if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) throw new ValidationError(`How many? A number from 1 to ${MAX_COPIES}`);
  const show_id = input.show_id ?? null;
  if (show_id !== null && show_id !== current?.show_id) {
    const show = getShow(show_id);
    if (!show) throw new ValidationError("That show is no longer listed");
    if (showPhase(show) === "past") throw new ValidationError("That show is over. Pick one that is still to come, or any show.");
  }

  const had = own.filter((w) => w.id !== current?.id && w.paused < 2 && sameWant(line, w, { query, form, min_grade, show_id }));
  if (had.length === 1 && longer && had[0].paused === 0 && saysSport(query) && !saysSport(had[0].query)) longer(had[0]);
  else if (had.length) throw alreadyOn(query, (had.find((w) => normalizeText(w.query) === normalizeText(query)) ?? had[0]).query);

  // The word list cannot know every set or brand, so also look at what is really on show.
  if (query !== current?.query) {
    const many = crowd(query);
    if (many) throw new ValidationError(`“${query}” matches ${many.n} of the ${many.all} cards on show right now. Add a word, like a name or a number.`);
  }
  const game = isDeckGame(input.game) ? input.game : current?.query === query ? current.game : "";
  return { query, form, min_grade, show_id, note, copies, game };
}

/** Put something on your want list. Sends no alerts: what is already on show is listed with the want. */
export function createWant(userId: number, input: WantInput): Want {
  const own = ownWants(userId);
  let short: Want | undefined;
  const w = clean(userId, input, undefined, own, undefined, undefined, (x) => { if (input.note === undefined || cleanNote(input.note).toLowerCase() === x.note.toLowerCase()) short = x; else throw alreadyOn(oneLine(input.query), x.query); });
  if (short) return ownWant(userId, sayMore(userId, short, w));
  assertRoom(own);
  return ownWant(userId, insertWant(userId, w));
}
/** "1971 Topps baseball #5" comes after "1971 Topps #5": the want they have says it from now on, and stays the same one for everything that hangs on it. */
function sayMore(userId: number, old: Want, w: Pick<Want, "query" | "copies">): number {
  tx(() => {
    const copies = Math.max(old.copies, w.copies);
    getDb().prepare("UPDATE wants SET query = ?, copies = ?, updated_at = ? WHERE id = ?").run(w.query, copies, nowIso(), old.id);
    // What was at a show for this want still was.
    const [from, to] = [old, { ...old, query: w.query }].map((x) => JSON.stringify(wantKey(x)));
    getDb().prepare("UPDATE show_looks SET seen = replace(seen, @from, @to), had = replace(had, @from, @to), now = replace(now, @from, @to), less = replace(less, @from, @to) WHERE user_id = @userId").run({ from, to, userId });
    Object.assign(old, { query: w.query, copies });
  });
  return old.id;
}
function insertWant(userId: number, w: ReturnType<typeof clean>): number {
  const now = nowIso();
  return Number(getDb()
    .prepare("INSERT INTO wants (id, user_id, query, form, min_grade, show_id, note, copies, game, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(nextNumber("wants"), userId, w.query, w.form, w.min_grade, w.show_id, w.note, w.copies, w.game, now, now).lastInsertRowid);
}

/** One at least, unless what is in My cards was counted already: nothing but a purchase makes a want one that was bought. */
const purchasesFor = (userId: number, wantId: number, elsewhere?: boolean): number => (elsewhere ? gotFor(userId, wantId, true) : Math.max(1, gotFor(userId, wantId)));
/** What became of each line of a list: the id of its want, that of one they have bought already, or why it is not on the list. */
export type WantSaved = { id: number; /** It was on the list already, and this many are needed now. */ now?: number } | { bought: number } | { why: string };
/** What the paste page knows of the list, to say what a line would do to it. `got`: bought already. */
export interface OnList { id: number; query: string; note: string; form: WantForm; min_grade: number | null; show_id: number | null; copies: number; got: number; /** Of those, how many are not in My cards. */ out: number }
export const onList = (userId: number): OnList[] => plainWants(userId).map(({ id, query, note, form, min_grade, show_id, copies }) => ({ id, query, note, form, min_grade, show_id, copies, got: gotFor(userId, id), out: gotFor(userId, id, true) }));
/** `with`: the want it is the same card as, because they said so. `missing`: what lies in My cards is taken off `copies` already. */
export type ListedInput = WantInput & { with?: number; missing?: boolean };
/**
 * A whole list at once ("Have a list? Paste it"). Every line stands for itself: one that cannot be saved comes back with the reason and stops
 * no other. The same card for two customers is one line each. What is on show is read once for all of them. What was bought for that person stays
 * bought when its line comes again, however the want was narrowed since: only a line that asks for more than they bought is looked for again, for the rest.
 * `again`: what a line does that is on the list already, also written another way (src/lib/wants/same.ts): its number is added, the higher one stays, or the new one counts: with 0 it goes off the list.
 * Left out, such a line is refused.
 */
export function createWants(userId: number, inputs: readonly ListedInput[], again?: Again): WantSaved[] {
  return tx(() => {
    const own = ownWants(userId), crowd = crowdOf(inputs.map((i) => String(i.query ?? ""))), line = linesWith(userId, own, inputs.map((i) => oneLine(i.query)));
    const lineOf = (input: WantInput) => ({ query: String(input.query ?? ""), note: cleanNote(input.note ?? ""), form: input.form ?? "any", min_grade: input.min_grade, show_id: input.show_id });
    /** The want of the list that a line is. */
    const listed = (input: ListedInput) => {
      if (!again) return undefined;
      const open = own.filter((w) => w.paused < 2), told = input.with ? open.find((w) => w.id === input.with) : undefined, met = told ? null : besideOf(lineOf(input), open);
      if (told || met?.is === "same") return told ?? met!.want;
      // "1971 Topps baseball #5" beside "1971 Topps #5" (./want-twins.ts).
      const l = lineOf(input), said = { query: oneLine(input.query), form: l.form, min_grade: l.min_grade ?? null, show_id: l.show_id ?? null };
      return open.find((w) => w.note.toLowerCase() === l.note.toLowerCase() && sameWant(line, w, said));
    };
    // Two lines of one card in the same list are one line for all of them, before the list is looked at.
    const heads: { at: number; line: Line; copies: number }[] = [], headOf: number[] = [];
    type Line = ReturnType<typeof lineOf> & { copies: number; with?: number };
    const all = inputs.slice(0, MAX_WANTS * 2);
    if (again) all.forEach((input, at) => {
      let line: Line;
      try { line = { ...lineOf(input), copies: Number(input.copies ?? 1), with: input.with }; } catch { return; }
      const to = input.with ? undefined : besideOf(line, heads.filter((h) => !h.line.with).map((h) => ({ ...h.line, h })));
      if (to?.is === "same") { to.want.h.copies = Math.min(MAX_COPIES, to.want.h.copies + line.copies); headOf[at] = to.want.h.at; } else heads.push({ at, line, copies: line.copies });
    });
    const sums = new Map(heads.map((h) => [h.at, h.copies])), done: WantSaved[] = [], fresh = new Map<number, number>();
    all.forEach((one, at) => done.push(headOf[at] !== undefined ? done[headOf[at]] : save(sums.has(at) ? { ...one, copies: sums.get(at) } : one)));
    return done;
    function save(input: ListedInput): WantSaved {
      try {
        const note = cleanNote(input.note ?? ""), on = listed(input);
        if (on) {
          // Two lines that they said are this one card: the second adds to the first, also where the new number counts.
          const said = (fresh.get(on.id) ?? 0) + (input.copies ?? 1);
          if (again === "new") fresh.set(on.id, said);
          const now = copiesAfter(again!, on.copies, again === "new" ? said : input.copies ?? 1, gotFor(userId, on.id, input.missing));
          if (!now) {
            // What was bought for it stays under "Bought".
            if (gotFor(userId, on.id)) { withdrawSightingAsks(userId, { wantId: on.id }); getDb().prepare("UPDATE wants SET paused = 2, updated_at = ? WHERE id = ?").run(nowIso(), on.id); on.paused = 2; }
            else { deleteWant(userId, on.id); own.splice(own.indexOf(on), 1); }
            return { id: on.id, now };
          }
          if (now !== on.copies) getDb().prepare("UPDATE wants SET copies = ?, updated_at = ? WHERE id = ?").run(now, nowIso(), on.id);
          on.copies = now;
          // The same words again, and now it is known of which game.
          if (isDeckGame(input.game) && !on.game && normalizeText(on.query) === normalizeText(oneLine(input.query))) { getDb().prepare("UPDATE wants SET game = ? WHERE id = ?").run(input.game, on.id); on.game = input.game; }
          const query = oneLine(input.query);
          if (!input.with && saysSport(query) && !saysSport(on.query) && query.length <= MAX_WANT_LENGTH) sayMore(userId, on, { query, copies: now });
          return { id: on.id, now };
        }
        // They have them all, and it went off the list in the meantime.
        if (input.copies === 0) return { why: "It is not on your list any more" };
        // For somebody else it is another want.
        const theirs = own.filter((x) => x.note.toLowerCase() === note.toLowerCase()), query = oneLine(input.query), same = theirs.filter((x) => line(x.query) === line(query)), had = same.find((x) => x.paused === 2);
        if (had) {
          const there = same.find((x) => x.paused < 2);
          if (there) throw alreadyOn(query, there.query);
          const more = (input.copies ?? 1) - same.reduce((n, x) => n + purchasesFor(userId, x.id, input.missing), 0);
          if (more <= 0) return { bought: had.id };
          assertRoom(own);
          getDb().prepare("UPDATE wants SET paused = 0, copies = ?, updated_at = ? WHERE id = ?").run(more, nowIso(), had.id);
          Object.assign(had, { paused: 0, copies: more });
          return { id: had.id };
        }
        let short: Want | undefined;
        const w = clean(userId, input, undefined, theirs, crowd, line, (x) => { short = x; });
        if (short) return { id: sayMore(userId, short, w) };
        assertRoom(own);
        const id = insertWant(userId, w);
        own.push({ ...w, id, user_id: userId, paused: 0, created_at: "", updated_at: "" });
        return { id };
      } catch (e) {
        if (!(e instanceof ValidationError)) throw e;
        return { why: e.message };
      }
    }
  });
}

/** Replaces every field of the want. Owner only. Sends no alerts, like createWant. */
export function updateWant(userId: number, wantId: number, input: WantInput): Want {
  const old = ownWant(userId, wantId);
  const w = clean(userId, input, old);
  // A vendor who was asked for the card they wanted before must not go on looking for it.
  if ((["query", "form", "min_grade", "show_id"] as const).some((k) => w[k] !== old[k])) withdrawSightingAsks(userId, { wantId });
  getDb()
    .prepare("UPDATE wants SET query = ?, form = ?, min_grade = ?, show_id = ?, note = ?, copies = ?, game = ?, updated_at = ? WHERE id = ?")
    .run(w.query, w.form, w.min_grade, w.show_id, w.note, w.copies, w.game, nowIso(), wantId);
  return ownWant(userId, wantId);
}

/** Paused wants stay on the list but send no alerts. One that was bought is looked for again. Owner only. */
export function setWantPaused(userId: number, wantId: number, paused: boolean): Want {
  const old = ownWant(userId, wantId);
  if (old.paused === 2) {
    const own = ownWants(userId), line = linesWith(userId, own, []);
    if (paused) throw new ValidationError("You have bought that one");
    const there = own.find((w) => w.paused < 2 && w.note === old.note && sameWant(line, w, old));
    if (there) throw alreadyOn(old.query, there.query);
    if (own.filter((w) => w.paused < 2).length >= MAX_WANTS) throw new ValidationError(FULL);
  }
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
  /** How many of those are only listed there: the vendor did not bring them. */
  home_count: number;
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

/** The want list as it is written down, newest first: without what was bought, or only that. */
export const plainWants = (userId: number, bought = false): Want[] => getDb().prepare(`SELECT * FROM wants WHERE user_id = ? AND paused ${bought ? "= 2" : "< 2"} ORDER BY id DESC`).all(userId) as Want[];

/** Your want list, newest first, each with what it matches right now. `wants`: only these of it. */
export function listWants(userId: number, at?: Clock, wants: readonly Want[] = plainWants(userId)): WantView[] {
  if (!wants.length) return [];
  const find = caseMatcher(openCards(wants, at));
  const found = wants.map((w) => find(w).filter((c) => w.show_id === null || c.show_id === w.show_id));
  // At each show what is on a table comes before what stayed at home.
  for (const f of found) { const order = new Map([...new Set(f.map((c) => c.show_id))].map((id, i) => [id, i])); f.sort((a, b) => order.get(a.show_id)! - order.get(b.show_id)! || Number(a.location === "off_site") - Number(b.location === "off_site")); }
  const shown = found.map((f) => f.slice(0, MATCHES_PER_WANT)), entries = new Map(placed(shown.flat()).map((e) => [e.show_card_id, e]));
  const shows = new Map([...new Set(wants.map((w) => w.show_id))].map((id) => [id, id === null ? null : getShow(id)]));
  return wants.map((w, i) => ({
    ...w, show: shows.get(w.show_id) ?? null, match_count: found[i].length, home_count: found[i].filter((c) => c.location === "off_site").length,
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

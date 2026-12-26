// The ask log: what people at a show search for, counted by person, including the questions no case can answer.
//
// What is kept: per show, the cleaned words (ask-text.ts), when, whether a card was there, and a one-way hash of a random
// visit cookie and the show. No account, address or device, and the same visitor cannot be matched between two shows.
// What somebody asks a vendor at the table counts too (recordTableAsk). Nothing is known about who that was.
// Nobody is ever shown a search until MIN_ASKERS different people made it.
import { isNonSport } from "@/lib/tables/nonsport";
import { createHash, createHmac } from "node:crypto";
import { getDb, kept } from "@/lib/db";
import { showPhase, showToday, todayIso, type Clock } from "@/lib/format";
import type { Card, CardLocation, Show, Want } from "@/lib/types";
import { askLabel, parseAsk, withoutPoliteWords, type Ask } from "./ask-text";
import { addCardsToCase, setLocation } from "./case";
import { comesAlong } from "./same-day";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { ownCardsLeft } from "./case-desk";
import { meantAtShow } from "./meant";
import { getRegistration } from "./vendors";
import { getShow } from "./shows";
import { FEWEST_PEOPLE } from "./small-groups";
import { kindsOf, thingOfLine } from "@/lib/sell/kinds";
import type { Unanswered } from "@/lib/tables/words";
import { LOCATIONS, assertOneOf, chunks, normalizeText, placeholders, tokenize } from "./util";
import { isAtTable, isThere, listedById, openCases, type Listed } from "./sheets";
import { shownWith } from "./shown";
import { caseMatcher, wantMatcher, type WantCriteria } from "./want-match";
import { createWant, isVagueWant, setWantPaused, wantedCounts } from "./wants";
import { assertActive, closedTo, pauseOf } from "./standing";
import { appSecret } from "./secrets";

/** A search is shown to nobody until this many different people have made it. */
export const MIN_ASKERS = FEWEST_PEOPLE;
/** Everything recorded at a show is deleted this long after its last day. */
export const ASKS_KEPT_DAYS = 60;
/** One visitor counts for at most this many questions at a show, and a show keeps at most this many in all: the newest ones. */
export const MAX_ASKS_PER_VISIT = 60;
export const MAX_ASKS_PER_SHOW = 20_000;
/** "lugia", then "lugia neo genesis" within this time is one question getting more exact. */
/** Rows dropped at a time when a show is full, so that a busy one does not look for its oldest row on every question. */
const EVICT = 100;
const REFINE_MS = 3 * 60_000;
const PRUNE_EVERY_MS = 3600_000;
const DAY_MS = 24 * 3600_000;

// ---------------------------------------------------------------- recording

/** At the show and still to be had. A card that is only listed ("not at the show") does not answer someone in the room. */
function isHere(showId: number, key: string): boolean {
  const ids = new Set(shownWith([key]));
  return ids.size > 0 && openCases(showId).some((c) => c.cards.some((l) => isAtTable(l) && ids.has(l.card_id)));
}

const SAID: Record<string, string> = {
  pokemon: "Pokemon", mtg: "Magic", yugioh: "Yu-Gi-Oh!", lorcana: "Lorcana", basketball: "Basketball", nba: "Basketball",
  football: "Football", nfl: "Football", baseball: "Baseball", mlb: "Baseball", hockey: "Hockey", nhl: "Hockey", soccer: "Soccer",
};

/** Works out a category from the words and from cards in cases anywhere on ShowSwap (public ones only). "" when nothing says. */
export function guessCategory(raw: string, key: string): string { return guessOf(raw, key).category; }
/** `sure`: all of the words are on such a card, or one of them says it. Otherwise it is the first card with the longest word, and "George Brett" may be football. */
export function guessOf(raw: string, key: string): { category: string; sure: boolean } {
  if (isNonSport(raw)) return { category: "Non-sport", sure: true };
  const typed = tokenize(raw);
  for (const t of typed) if (Object.hasOwn(SAID, t)) return { category: SAID[t], sure: true };
  const tokens = key.split(" ").filter((t) => t.length > 3 && !isVagueWant(t)).sort((a, b) => b.length - a.length);
  for (const text of [key, ...tokens.slice(0, 3)]) {
    const ids = shownWith([text]);
    if (!ids.length) continue;
    const hit = getDb()
      .prepare(
        `SELECT c.category AS category FROM cards c
         WHERE c.id IN (SELECT value FROM json_each(?)) AND c.category <> '' AND EXISTS (SELECT 1 FROM show_cards sc WHERE sc.card_id = c.id)
         GROUP BY c.category COLLATE NOCASE ORDER BY COUNT(*) DESC, c.category LIMIT 1`,
      )
      .get(JSON.stringify(ids)) as { category: string } | undefined;
    if (hit) return { category: hit.category, sure: text === key };
  }
  return { category: "", sure: false };
}

/** Every word of `a` starts a word of `b`: b is a, typed out further. */
function refines(b: string, a: string): boolean {
  const longer = b.split(" ");
  return a.split(" ").every((w) => longer.some((x) => x.startsWith(w)));
}

let prunedAt = 0;
/** Delete what was recorded at shows that ended more than ASKS_KEPT_DAYS ago. Returns how many rows went. */
export function pruneAsks(at: Date = new Date()): number {
  const before = todayIso(new Date(at.getTime() - ASKS_KEPT_DAYS * DAY_MS), "UTC");
  return getDb().prepare("DELETE FROM show_asks WHERE show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(before).changes;
}

/** The question with a slip of the thumb put right, as the search page did: "charzard" is a question about Charizard. */
function putRight(showId: number, ask: Ask): Ask | null {
  const meant = meantAtShow(showId, ask.words);
  return meant && parseAsk(meant.q);
}

/** One asker, one question: a second time changes only whether there is an answer now. `literal`: they said that no slip was made. */
function note(show: Show, ask: Ask, q: string, asker: string, at: Date, literal = false): boolean {
  const db = getDb();
  let found = isHere(show.id, ask.key) ? 1 : 0;
  const right = found ? null : putRight(show.id, ask);
  if (right && literal) db.prepare("DELETE FROM show_asks WHERE show_id = ? AND key = ? AND asker = ?").run(show.id, right.key, asker);
  else if (right) {
    ask = right;
    q = right.words;
    found = isHere(show.id, ask.key) ? 1 : 0;
  }
  const mine = db.prepare("SELECT key, found, asked_at FROM show_asks WHERE show_id = ? AND asker = ?").all(show.id, asker) as {
    key: string; found: number; asked_at: string;
  }[];
  const remove = db.prepare("DELETE FROM show_asks WHERE show_id = ? AND key = ? AND asker = ?");
  const recent = new Date(at.getTime() - REFINE_MS).toISOString();
  let kept = mine.length;
  for (const m of mine) {
    if (m.key !== ask.key && m.asked_at >= recent && refines(ask.key, m.key)) {
      remove.run(show.id, m.key, asker);
      kept--;
    }
  }
  const before = mine.find((m) => m.key === ask.key);
  if (before) {
    if (before.found !== found) db.prepare("UPDATE show_asks SET found = ? WHERE show_id = ? AND key = ? AND asker = ?").run(found, show.id, ask.key, asker);
    return true;
  }
  if (kept >= MAX_ASKS_PER_VISIT) return false;
  // Counting reads a row for every one of them, and with fewer rows than that in the whole table there is nothing to count.
  const { most } = db.prepare("SELECT MAX(rowid) AS most FROM show_asks").get() as { most: number | null };
  const { n } = (most ?? 0) < MAX_ASKS_PER_SHOW ? { n: 0 } : (db.prepare("SELECT COUNT(*) AS n FROM show_asks WHERE show_id = ?").get(show.id) as { n: number });
  if (n >= MAX_ASKS_PER_SHOW) {
    db.prepare("DELETE FROM show_asks WHERE rowid IN (SELECT rowid FROM show_asks WHERE show_id = ? ORDER BY asked_at, rowid LIMIT ?)").run(show.id, n - MAX_ASKS_PER_SHOW + EVICT);
  }
  const known = db.prepare("SELECT category FROM show_asks WHERE show_id = ? AND key = ? LIMIT 1").get(show.id, ask.key) as { category: string } | undefined;
  db.prepare("INSERT OR IGNORE INTO show_asks (show_id, key, asker, words, category, found, asked_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    show.id, ask.key, asker, ask.words, known?.category || guessCategory(q, ask.key), found, at.toISOString(),
  );
  if (at.getTime() - prunedAt > PRUNE_EVERY_MS) {
    prunedAt = at.getTime();
    pruneAsks(at);
  }
  return true;
}

export interface AskInput {
  showId: number;
  /** The random value of the visit cookie. Only its hash is stored. */
  visit: string;
  q: string;
  /** They turned down what was shown instead, and meant what they typed. */
  literal?: boolean;
  /** Who is signed in, if anyone. Used to leave the show's own organizer and vendors out; never stored. */
  userId?: number;
}

/**
 * Note that someone searched for a card at a show. Returns true when it counts as a question. Call it after the response
 * (it never throws). The same person asking the same thing again changes nothing except whether it has an answer now.
 */
export function recordAsk({ showId, visit, q, literal, userId }: AskInput, at: Date = new Date()): boolean {
  try {
    const ask = visit ? parseAsk(q) : null;
    const show = ask && getShow(showId);
    if (!ask || !show || showPhase(show, at) === "past") return false;
    // Vendors look up their own cards all day. That is not demand.
    // What a paused person types would be read by every vendor there.
    if (userId !== undefined && pauseOf(userId)) return false;
    if (userId !== undefined && (show.organizer_id === userId || getRegistration(userId, show.id))) return false;

    return note(show, ask, q, createHash("sha256").update(`${visit}:${show.id}`).digest("hex").slice(0, 24), at, literal);
  } catch (err) {
    console.error("ask log failed", err);
    return false;
  }
}

/** Hashes are hexadecimal, so the letter in front tells a question from a table from one somebody typed for themselves. */
const AT_TABLE = "t";
const tableAsker = (userId: number, showId: number) => AT_TABLE + createHmac("sha256", appSecret("table-asks")).update(`${userId}:${showId}`).digest("hex").slice(0, 23);

/**
 * Somebody without the app asked a vendor at the table, who typed it into their phone (./sent). A table is one asker, however often it
 * is asked there. And whoever is after a card asks at every table in the hall, so all tables together count as ONE person for a question
 * (loadRows): that is what is certain. MIN_ASKERS still needs two others. Returns false when it is no question.
 */
export function recordTableAsk(userId: number, showId: number, q: string, at: Date = new Date()): boolean {
  assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (!getRegistration(userId, showId)) throw new NotAllowedError("You are not a vendor at this show");
  const ask = parseAsk(q);
  return Boolean(ask) && showPhase(show, at) === "live" && note(show, ask!, q, tableAsker(userId, showId), at);
}
/** "That was me, not a customer." */
export function takeBackTableAsk(userId: number, showId: number, q: string): void {
  const ask = parseAsk(q);
  // It may have been counted under the proper name.
  for (const a of ask ? [ask, putRight(showId, ask)] : []) {
    if (a) getDb().prepare("DELETE FROM show_asks WHERE show_id = ? AND key = ? AND asker = ?").run(showId, a.key, tableAsker(userId, showId));
  }
}

// ---------------------------------------------------------------- reading

interface AskRow { key: string; asker: string; words: string; category: string; found: number; asked_at: string }
interface Question {
  key: string;
  tokens: string[];
  label: string;
  category: string;
  /** Who asked, and which of them today. Never leaves this file: only the counts do. */
  askers: Set<string>;
  today: Set<string>;
}

/** Copies: loadRows changes them. */
const readRows = (showId: number) => kept<AskRow>("SELECT key, asker, words, category, found, asked_at FROM show_asks WHERE show_id = ? ORDER BY asked_at", showId).map((r) => ({ ...r }));
/** `without`: the table that is looking. */
function loadRows(showId: number, without = "", rows = readRows(showId)): AskRow[] {
  const tables = new Map<string, AskRow>();
  return rows.filter((r) => {
    if (!r.asker.startsWith(AT_TABLE)) return true;
    if (r.asker === without) return false;
    const first = tables.get(r.key);
    if (first) { first.found ||= r.found; return false; }
    tables.set(r.key, r);
    r.asker = AT_TABLE;
    return true;
  });
}

/** The date at the show for an instant. Asked for every row, so answers are kept per ten minutes. */
function dayAt(show: Show): (iso: string) => string {
  const seen = new Map<string, string>();
  return (iso) => {
    const slot = iso.slice(0, 15);
    let day = seen.get(slot);
    if (!day) seen.set(slot, (day = showToday(show.timezone, iso)));
    return day;
  };
}

function questionsOf(show: Show, rows: AskRow[], at: Clock): Question[] {
  const today = showToday(show.timezone, at);
  const day = dayAt(show);
  const byKey = new Map<string, Question & { typed: Map<string, number> }>();
  for (const r of rows) {
    let g = byKey.get(r.key);
    if (!g) {
      g = { key: r.key, tokens: r.key.split(" "), label: "", category: r.category, askers: new Set(), today: new Set(), typed: new Map() };
      byKey.set(r.key, g);
    }
    g.askers.add(r.asker);
    if (day(r.asked_at) === today) g.today.add(r.asker);
    g.typed.set(r.words, (g.typed.get(r.words) ?? 0) + 1);
  }
  // The word order most people used.
  return [...byKey.values()].map(({ typed, ...g }) => ({ ...g, label: askLabel([...typed].sort((a, b) => b[1] - a[1])[0][0]) }));
}

/** Every question at a show with who asked it, as visit hashes. For the data layer only: nothing may be shown of fewer than MIN_ASKERS people. */
export function askersAt(showId: number): { key: string; category: string; askers: Set<string> }[] {
  const out = new Map<string, { key: string; category: string; askers: Set<string> }>();
  for (const r of loadRows(showId)) {
    const q = out.get(r.key) ?? { key: r.key, category: r.category, askers: new Set<string>() };
    out.set(r.key, q);
    q.askers.add(r.asker);
  }
  return [...out.values()];
}

type SharedQuestion = Question & { also: string[] };

/**
 * The questions at least MIN_ASKERS people share, most asked first. Someone who asked for "lugia aquapolis crystal" also
 * asked for "lugia aquapolis", so they count there too. Questions that are largely the same people putting it in other
 * words ("connor mcdavid" and "mcdavid young guns") become one, with the other wordings in `also`; "young guns", which
 * is asked about many players, stays its own.
 */
function shared(questions: readonly Question[]): SharedQuestion[] {
  const byToken = new Map<string, Question[]>();
  for (const g of questions) for (const t of g.tokens) byToken.set(t, [...(byToken.get(t) ?? []), g]);
  const union = (gs: readonly Question[], of: "askers" | "today") => new Set(gs.flatMap((g) => [...g[of]]));
  const rolled = questions
    .map((g) => {
      const rarest = g.tokens.map((t) => byToken.get(t)!).sort((a, b) => a.length - b.length)[0];
      const parts = rarest.filter((n) => n === g || (n.tokens.length > g.tokens.length && g.tokens.every((t) => n.tokens.includes(t))));
      return { g, parts, askers: union(parts, "askers") };
    })
    .filter((r) => r.askers.size >= MIN_ASKERS)
    .sort((a, b) => b.askers.size - a.askers.size || a.g.tokens.length - b.g.tokens.length || a.g.label.localeCompare(b.g.label));
  const leads: { g: Question; size: number; parts: Set<Question>; also: string[] }[] = [];
  for (const r of rolled) {
    // A wide question many people asked as it stands takes in its narrower ones; a set name nearly nobody typed alone does not.
    const lead = leads.find((l) => (2 * l.g.askers.size >= l.size && r.parts.every((p) => l.parts.has(p))) || 2 * union(r.parts.filter((p) => l.parts.has(p)), "askers").size >= l.size);
    if (lead) {
      r.parts.forEach((p) => lead.parts.add(p));
      lead.also.push(r.g.label);
    } else leads.push({ g: r.g, size: r.askers.size, parts: new Set(r.parts), also: [] });
  }
  return leads
    .map(({ g, parts, also }) => ({ ...g, askers: union([...parts], "askers"), today: union([...parts], "today"), also }))
    .sort((a, b) => b.askers.size - a.askers.size || a.label.localeCompare(b.label));
}

export interface AskCount {
  label: string;
  /** Different people, at least MIN_ASKERS. */
  people: number;
  /** How many of them today, or 0 when that is fewer than MIN_ASKERS. */
  today: number;
  /** Other ways of putting it, each shared by MIN_ASKERS people too. */
  also: string[];
}
const countOf = (label: string, askers: Set<string>, today: Set<string>, also: string[]): AskCount => ({
  label, people: askers.size, today: today.size >= MIN_ASKERS ? today.size : 0, also,
});

/** A question instead of a want, for wantMatcher and caseMatcher. */
const asking = <C>(find: (want: WantCriteria) => C[]) => (query: string): C[] => find({ user_id: 0, query, form: "any", min_grade: null, asked: true });

export interface HomeCard {
  card: Card;
  /** Set when the card is in this vendor's case, listed as not at the show. */
  show_card_id: number | null;
  /** People whose want list this matches: they get an alert when it goes in the case. */
  waiting: number;
}
export interface VendorAsks {
  phase: "upcoming" | "live" | "past";
  /** Different people who asked anything at the show. */
  people: number;
  /** Nobody has it at the show, and this vendor does, elsewhere. */
  canAnswer: (AskCount & { cards: HomeCard[] })[];
  /** Nobody has it at the show, this vendor included. `gone`: someone had one and it was sold or traded. */
  missing: (AskCount & { gone: boolean })[];
  /** In this vendor's case. `behind`: every one of theirs that answers it is behind the case. `only`: no other case has one. */
  have: (AskCount & { behind: boolean; only: boolean; cards: { card: Card; show_card_id: number; location: CardLocation }[] })[];
}

/** What the room asks for, next to what this vendor owns. Vendors at the show only. */
export function vendorAsks(userId: number, showId: number, at: Clock = new Date()): VendorAsks {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (!getRegistration(userId, showId)) throw new NotAllowedError("Join this show as a vendor to see what people ask for");
  const phase = showPhase(show, at);
  // Not what was asked at their own table: a vendor could ask twice in two ways and read off how many others did.
  const rows = loadRows(showId, tableAsker(userId, showId));
  const out: VendorAsks = { phase, people: new Set(rows.map((r) => r.asker)).size, canAnswer: [], missing: [], have: [] };
  if (out.people < MIN_ASKERS) return out;
  const questions = questionsOf(show, rows, at);

  const inCases = listedById(showId);
  const here = asking(caseMatcher(inCases.filter(isAtTable)));
  const sold = asking(caseMatcher(inCases.filter((c) => !isThere(c))));
  const mineInCase = new Map(inCases.filter((c) => c.owner_id === userId).map((c) => [c.card_id, c]));
  const own = ownCardsLeft(userId);
  const away = asking(wantMatcher(own.filter((c) => {
    const entry = mineInCase.get(c.card_id);
    return !entry || (isThere(entry) && entry.location === "off_site");
  })));

  const nobody: Question[] = [];
  const mine: Question[] = [];
  const byCard = new Map<number, Question[]>();
  const answers = new Map<string, Listed[]>();
  for (const g of questions) {
    const found = here(g.key);
    if (found.length) {
      if (found.some((c) => c.owner_id === userId)) {
        mine.push(g);
        answers.set(g.key, found);
      }
      continue;
    }
    const got = away(g.key);
    if (!got.length) nobody.push(g);
    for (const c of got) byCard.set(c.card_id, [...(byCard.get(c.card_id) ?? []), g]);
  }

  // Counted per card and not per wording: three people can each ask in their own words for the one card in your binder.
  const groups = new Map<string, { asks: Question[]; cards: number[] }>();
  for (const [id, asks] of byCard) {
    const same = asks.map((g) => g.key).join("|");
    const group = groups.get(same);
    if (group) group.cards.push(id);
    else groups.set(same, { asks, cards: [id] });
  }
  // Of all those cards, only the ones that answer something are printed.
  const mineLeft = new Set(own.map((c) => c.card_id));
  const print = [...byCard.keys(), ...[...answers.values()].flat().filter((c) => c.owner_id === userId && mineLeft.has(c.card_id)).map((c) => c.card_id)];
  const ownById = new Map((getDb().prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify([...new Set(print)])) as Card[]).map((c) => [c.id, c]));
  const waiting = phase === "past" ? {} : wantedCounts(userId, showId, [...byCard.keys()], at);
  for (const { asks, cards } of groups.values()) {
    const askers = new Set(asks.flatMap((g) => [...g.askers]));
    if (askers.size < MIN_ASKERS) continue;
    const card = ownById.get(cards[0])!;
    out.canAnswer.push({
      ...countOf([card.name, card.set_name].filter(Boolean).join(" "), askers, new Set(asks.flatMap((g) => [...g.today])),
        asks.filter((g) => g.askers.size >= MIN_ASKERS).sort((a, b) => b.askers.size - a.askers.size).map((g) => g.label)),
      cards: cards.map((id) => ({ card: ownById.get(id)!, show_card_id: mineInCase.get(id)?.id ?? null, waiting: waiting[id] ?? 0 })),
    });
  }
  out.canAnswer.sort((a, b) => b.people - a.people || a.label.localeCompare(b.label));
  out.missing = shared(nobody).map((g) => ({ ...countOf(g.label, g.askers, g.today, g.also), gone: sold(g.key).length > 0 }));
  out.have = shared(mine)
    .map((g) => {
      const found = answers.get(g.key)!;
      const cards = found.filter((c) => c.owner_id === userId);
      return {
        ...countOf(g.label, g.askers, g.today, g.also),
        behind: cards.every((c) => c.location === "behind_case"),
        only: cards.length === found.length,
        cards: cards.flatMap((c) => {
          const card = ownById.get(c.card_id);
          return card ? [{ card, show_card_id: c.id, location: c.location }] : [];
        }),
      };
    })
    .sort((a, b) => Number(b.behind) - Number(a.behind) || b.people - a.people);
  return out;
}

/**
 * Answer a question with one of your cards: into the case, or, when it is there as "not at the show", to where it is now.
 * Returns how many people had asked to be told, 0 when that is too few to say; they have an alert by then (alertWants).
 */
export function answerAsk(userId: number, showId: number, cardId: number, location: CardLocation): { told: number } {
  assertActive(userId);
  assertOneOf(location, LOCATIONS, "location");
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show) === "past") throw new ValidationError("This show is over");
  const entry = getDb()
    .prepare("SELECT sc.id, sc.location FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ? AND sc.card_id = ?")
    .get(showId, userId, cardId) as { id: number; location: CardLocation } | undefined;
  if (entry?.location === "off_site" && location !== "off_site") comesAlong(userId, showId, cardId, () => setLocation(userId, entry.id, location));
  else if (entry) setLocation(userId, entry.id, location);
  else if (addCardsToCase(userId, showId, [cardId], location).skippedSold) {
    throw new ValidationError("You already sold or traded that card at another show");
  }
  return { told: wantedCounts(userId, showId, [cardId])[cardId] ?? 0 };
}

// ---------------------------------------------------------------- what no table here can answer (./knock, ./quick)

/** A public page and a phone that sends card after card ask for this, so a long log is read again only after a while. */
const LONG_LOG = 300, LOG_MS = 10 * 60_000, MAX_LOGS = 4;
const logs = new WeakMap<object, Map<number, { at: number; rows: AskRow[] }>>();
function keptRows(showId: number): AskRow[] {
  const db = getDb();
  const mine = logs.get(db) ?? new Map<number, { at: number; rows: AskRow[] }>();
  logs.set(db, mine);
  let had = mine.get(showId);
  if (!had || Date.now() - had.at > LOG_MS) {
    const rows = readRows(showId);
    mine.delete(showId);
    had = { at: Date.now(), rows };
    if (rows.length >= LONG_LOG) mine.set(showId, had);
    if (mine.size > MAX_LOGS) mine.delete(mine.keys().next().value!);
  }
  // loadRows writes into them.
  return had.rows.map((r) => ({ ...r }));
}

function unanswered(show: Show, at: Clock, without = ""): Question[] {
  const here = asking(caseMatcher(listedById(show.id).filter(isAtTable)));
  return questionsOf(show, loadRows(show.id, without, keptRows(show.id)), at).filter((g) => !here(g.key).length);
}

/**
 * How many people asked for each kind of card that no table here has, most first. By kind only, never what anybody typed, and only from
 * MIN_ASKERS different people up. A wider kind ("Pokémon") stands there only when none of its narrower ones has enough people.
 */
export function unansweredKinds(show: Show, at: Clock = new Date()): Unanswered[] {
  const by = new Map<string, { all: Set<string>; today: Set<string> }>();
  for (const g of unanswered(show, at)) {
    const said = thingOfLine("", g.label).kinds;
    const kinds = new Set(said.length ? said : kindsOf({ name: g.label, category: g.category, set_name: "", year: null }).kinds);
    if ([...kinds].some((k) => k.startsWith("pokemon:"))) kinds.add("pokemon");
    for (const k of kinds) {
      const b = by.get(k) ?? { all: new Set<string>(), today: new Set<string>() };
      by.set(k, b);
      for (const a of g.askers) b.all.add(a);
      for (const a of g.today) b.today.add(a);
    }
  }
  const out = [...by].filter(([, b]) => b.all.size >= MIN_ASKERS).map(([kind, b]) => ({ kind, people: b.all.size, today: b.today.size >= MIN_ASKERS ? b.today.size : 0 }));
  return out.filter((u) => u.kind !== "pokemon" || !out.some((x) => x.kind.startsWith("pokemon:")))
    .sort((a, b) => (b.today || b.people) - (a.today || a.people) || b.people - a.people || a.kind.localeCompare(b.kind));
}

/**
 * What the most people looked for here and no table has, for the invitation the organizer sends (./knock). The kind of card, or else the card
 * itself, which the organizer reads under "What people ask for" as well and sees in the message before it goes out. Null below MIN_ASKERS people.
 */
export function mostUnanswered(show: Show, at: Clock = new Date()): (Unanswered & { card?: string }) | null {
  const [kind] = unansweredKinds(show, at), [card] = shared(unanswered(show, at));
  return card && card.askers.size > (kind?.people ?? 0) ? { kind: "", card: card.label, people: card.askers.size, today: card.today.size >= MIN_ASKERS ? card.today.size : 0 } : kind ?? null;
}

/**
 * The cards themselves that enough people looked for here and no table has, most first, for the big board (./board). It says only what is
 * a card in known words, and the number in steps.
 */
export const askedHere = (show: Show, at: Clock = new Date()): { label: string; category: string; people: number }[] =>
  shared(unanswered(show, at)).map((g) => ({ label: g.label, category: g.category, people: g.askers.size }));

/**
 * Each of those questions with who asked it, as visit hashes: for ./hall-gaps, which counts them by kind. For the data layer only. After the
 * show a card that was sold was there all the same, and whoever found it at the time did not miss it. `readerId`: what they noted at their own table is left out.
 */
export function unansweredAt(show: Show, readerId: number, at: Clock = new Date()): Pick<Question, "key" | "label" | "category" | "askers">[] {
  const past = showPhase(show, at) === "past";
  const here = asking(caseMatcher(listedById(show.id).filter((l) => (past ? l.location !== "off_site" : isAtTable(l)))));
  const rows = loadRows(show.id, tableAsker(readerId, show.id), keptRows(show.id));
  return questionsOf(show, past ? rows.filter((r) => !r.found) : rows, at).filter((g) => !here(g.key).length);
}

export interface Wished extends AskCount { /** Also a search. */ key: string; category: string }
/** The questions themselves, for a vendor at the show: "Do you have any of these?" */
export function wishedHere(userId: number, show: Show, at: Clock = new Date()): Wished[] {
  if (!getRegistration(userId, show.id)) throw new NotAllowedError("Join this show as a vendor to see what people ask for");
  return shared(unanswered(show, at, tableAsker(userId, show.id))).map((g) => ({ ...countOf(g.label, g.askers, g.today, g.also), key: g.key, category: g.category }));
}

/** Of these cards of the vendor in a case at the show: which ones MIN_ASKERS people or more looked for today, at any table but this one. */
export function lookedForToday(userId: number, show: Show, cardIds: readonly number[], at: Clock = new Date()): Set<number> {
  const mine = new Set(cardIds), out = new Map<number, Set<string>>();
  const cards = listedById(show.id).filter((c) => c.owner_id === userId && mine.has(c.card_id) && isAtTable(c));
  if (!cards.length) return new Set();
  const match = asking(caseMatcher(cards));
  for (const g of questionsOf(show, loadRows(show.id, tableAsker(userId, show.id), keptRows(show.id)), at)) {
    if (!g.today.size) continue;
    for (const c of match(g.key)) {
      const who = out.get(c.card_id) ?? new Set<string>();
      out.set(c.card_id, who);
      for (const a of g.today) who.add(a);
    }
  }
  return new Set([...out].filter(([, who]) => who.size >= MIN_ASKERS).map(([id]) => id));
}

// ---------------------------------------------------------------- "Tell me if one turns up"

/** What "Tell me" puts on the want list for this search. */
const wantText = (q: string) => withoutPoliteWords(q.replace(/\s+/g, " ").trim());

/** The active want that already covers this search here (or at any show, for showId null), if there is one. */
export function watchedAsk(userId: number, q: string, showId: number | null, paused = false): Want | null {
  const text = normalizeText(wantText(q));
  const wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ? AND form = 'any' AND paused = ? ORDER BY id").all(userId, paused ? 1 : 0) as Want[];
  return wants.find((w) => normalizeText(w.query) === text && (w.show_id === null || w.show_id === showId)) ?? null;
}

/** One tap on an empty result: a want list entry, which already alerts when a vendor adds a match. Tapping twice is fine. */
export function tellMe(userId: number, q: string, showId: number | null): Want {
  const have = watchedAsk(userId, q, showId);
  if (have) return have;
  const paused = watchedAsk(userId, q, showId, true);
  if (paused) return setWantPaused(userId, paused.id, false);
  return createWant(userId, { query: wantText(q), show_id: showId });
}

// ---------------------------------------------------------------- the organizer's view

/** Asked and found are questions: one person asking one thing. */
export interface AskTally { label: string; asked: number; found: number }
export interface OrganizerAsks {
  phase: "upcoming" | "live" | "past";
  people: number;
  asked: number;
  found: number;
  /** Most asked first; questions with no known category last, under "Other". */
  categories: AskTally[];
  /** `hour`: one bar per hour at the show; `day`: per day. `today`: only today's questions. No gaps between bars. */
  times: { unit: "hour" | "day"; today: boolean; bars: AskTally[] };
  missing: (AskCount & { category: string })[];
  /** Vendors not signed up here whose public cases at other shows hold what this room misses. */
  recruits: { vendor: string; show_vendor_id: number; show_slug: string; show_name: string; people: number; labels: string[] }[];
}

const MAX_BARS = 31;
/** Shows further back than this say little about what a vendor still has. */
const RECRUIT_DAYS = 365;

function tallyTimes(show: Show, rows: AskRow[], at: Clock): OrganizerAsks["times"] {
  const day = dayAt(show);
  const now = showToday(show.timezone, at);
  const todays = showPhase(show, at) === "live" ? rows.filter((r) => day(r.asked_at) === now) : [];
  const today = todays.length > 0;
  const use = today ? todays : rows;
  if (!use.length) return { unit: "hour", today, bars: [] };
  const HOUR = 3600_000;
  const first = Date.parse(use[0].asked_at);
  const last = Date.parse(use[use.length - 1].asked_at);
  const bars = new Map<string, AskTally>();
  if (last - first < 24 * HOUR) {
    const name = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: show.timezone });
    const slot = (ms: number) => String(Math.floor(ms / HOUR));
    for (let h = Math.floor(first / HOUR); h <= Math.floor(last / HOUR); h++) bars.set(String(h), { label: name.format(h * HOUR).replace(/\s/g, " "), asked: 0, found: 0 });
    for (const r of use) add(bars.get(slot(Date.parse(r.asked_at))), r);
    return { unit: "hour", today, bars: [...bars.values()] };
  }
  const name = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const end = Date.parse(day(use[use.length - 1].asked_at));
  for (let d = Math.max(Date.parse(day(use[0].asked_at)), end - (MAX_BARS - 1) * DAY_MS); d <= end; d += DAY_MS) {
    bars.set(new Date(d).toISOString().slice(0, 10), { label: name.format(d), asked: 0, found: 0 });
  }
  for (const r of use) add(bars.get(day(r.asked_at)), r);
  return { unit: "day", today, bars: [...bars.values()] };
}

function add(t: AskTally | undefined, r: AskRow): void {
  if (!t) return;
  t.asked++;
  t.found += r.found;
}

/** What the room asked for and how much of it was there. The show's organizer only. `withRecruits`: false where nobody reads them, for they take many rows. */
export function organizerAsks(userId: number, showId: number, at: Clock = new Date(), withRecruits = true): OrganizerAsks {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can see what the room asks for");
  const rows = loadRows(showId);

  const byCategory = new Map<string, AskTally>();
  for (const r of rows) {
    const k = normalizeText(r.category);
    if (!byCategory.has(k)) byCategory.set(k, { label: r.category || "Other", asked: 0, found: 0 });
    add(byCategory.get(k), r);
  }
  const here = asking(caseMatcher(listedById(showId).filter(isAtTable)));
  const missing = shared(questionsOf(show, rows, at).filter((g) => !here(g.key).length));
  return {
    phase: showPhase(show, at),
    people: new Set(rows.map((r) => r.asker)).size,
    asked: rows.length,
    found: rows.reduce((n, r) => n + r.found, 0),
    categories: [...byCategory].sort(([a, x], [b, y]) => Number(!a) - Number(!b) || y.asked - x.asked || x.label.localeCompare(y.label)).map(([, t]) => t),
    times: tallyTimes(show, rows, at),
    missing: missing.map((g) => ({ ...countOf(g.label, g.askers, g.today, g.also), category: g.category })),
    recruits: withRecruits && missing.length ? recruits(show, missing, at) : [],
  };
}

/** From so many cards elsewhere on, older shows are not looked at. */
const RECRUIT_CARDS = 20_000;
function recruits(show: Show, missing: Question[], at: Clock): OrganizerAsks["recruits"] {
  const since = new Date(Date.parse(showToday(show.timezone, at)) - RECRUIT_DAYS * DAY_MS).toISOString().slice(0, 10);
  const db = getDb();
  const others = db.prepare("SELECT id FROM shows WHERE id <> ? AND ends_on >= ? AND removed_at = '' ORDER BY starts_on DESC, id").all(show.id, since) as { id: number }[];
  const here = new Set((db.prepare("SELECT user_id FROM show_vendors WHERE show_id = ?").all(show.id) as { user_id: number }[]).map((r) => r.user_id));
  for (const id of closedTo(show.organizer_id)) here.add(id);
  const cards: Listed[] = [];
  for (const s of others) {
    if (cards.length >= RECRUIT_CARDS) break;
    cards.push(...listedById(s.id).filter((c) => isThere(c) && c.intent !== "pc" && !here.has(c.owner_id)));
  }
  const find = asking(caseMatcher(cards));
  const byVendor = new Map<number, { case: number; asks: Question[] }>();
  for (const g of missing) {
    const seen = new Set<number>();
    for (const c of find(g.key)) {
      if (seen.has(c.owner_id)) continue;
      seen.add(c.owner_id);
      const v = byVendor.get(c.owner_id) ?? { case: c.show_vendor_id, asks: [] };
      v.asks.push(g);
      byVendor.set(c.owner_id, v);
    }
  }
  const top = [...byVendor.values()]
    .map((v) => ({ ...v, people: new Set(v.asks.flatMap((g) => [...g.askers])).size }))
    .sort((a, b) => b.people - a.people || a.case - b.case)
    .slice(0, 5);
  const names = new Map<number, { vendor: string; show_slug: string; show_name: string }>();
  for (const part of chunks(top.map((v) => v.case))) {
    const found = db
      .prepare(
        `SELECT sv.id AS id, u.name AS vendor, s.slug AS show_slug, s.name AS show_name
         FROM show_vendors sv JOIN users u ON u.id = sv.user_id JOIN shows s ON s.id = sv.show_id WHERE sv.id IN (${placeholders(part.length)})`,
      )
      .all(...part) as { id: number; vendor: string; show_slug: string; show_name: string }[];
    for (const { id, ...n } of found) names.set(id, n);
  }
  return top.flatMap((v) => {
    const n = names.get(v.case);
    return n ? [{ ...n, show_vendor_id: v.case, people: v.people, labels: v.asks.map((g) => g.label) }] : [];
  });
}

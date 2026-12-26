// Matching wants against cards in memory, both ways round: one vendor's new cards against everyone's wants, and one
// person's wants against every card on show. Kept apart from wants.ts so case.ts can import it without a cycle.
import { getDb, kept } from "@/lib/db";
import { normalizeText } from "@/lib/db/text";
import { cardTitle, showPhase, type Clock } from "@/lib/format";
import type { Card, CardLocation, Intent, Show, Want } from "@/lib/types";
import { codeIn, deckSearches } from "@/lib/search/deck";
import { gradeIn, partsOfLine, saysRookie, saysWhich, withoutRookie } from "@/lib/search/line";
import { WHOLE, matchesNeedles, searchNeedles } from "@/lib/search/match";
import type { Way } from "@/lib/search/meaning";
import { SPORTS_SAID } from "@/lib/search/words";
import { sameNumber } from "@/lib/pricing/cardtext";
import { kindsOf } from "@/lib/sell/kinds";
import { saidSet } from "@/lib/sets/said";
import { DECK_GAMES, basicOf, isExport, isThatBasic, landOf } from "@/lib/wants/deck";
import { notify, rowKey } from "./notifications";
import { nameAt } from "./old-names";
import { areBack, backKey, cardsOfKey, thereNow } from "./still-true";
import { isOneOf, shownLookup, shownWith } from "./shown";
import { goneFor, knowsItIsThere } from "./told-gone";
import { chunks, placeholders, sameCardKey, tx } from "./util";
import { twinsOf } from "./want-twins";

/** What matching needs to know about a card. `text` is its card_search row. */
export interface MatchableCard { owner_id: number; text: string; grader: string; grade: string }
/** For "rookie". Most cards that are matched carry it. */
const yearOf = (c: object): number | null => ("year" in c && typeof c.year === "number" ? c.year : null);
export type WantCriteria = Pick<Want, "user_id" | "query" | "form" | "min_grade"> & Partial<Pick<Want, "game">> & { /** Typed into a search, and no want: "forest" is any card with that word. */ asked?: true };

/** "10" -> 10, "GEM MT 9.5" -> 9.5, "Authentic" -> null. */
export function gradeNumber(grade: string): number | null {
  const m = /\d+(\.\d+)?/.exec(grade);
  return m ? Number(m[0]) : null;
}

function rightKind(want: WantCriteria, card: Omit<MatchableCard, "text">): boolean {
  if (card.owner_id === want.user_id) return false;
  const graded = Boolean(card.grader.trim() || card.grade.trim());
  if (want.form !== "any" && graded !== (want.form === "graded")) return false;
  if (want.min_grade === null) return true;
  const grade = gradeNumber(card.grade);
  return graded && grade !== null && grade >= want.min_grade;
}

/** The searches that together find every card a want can mean. */
function wordings(query: string): string[] {
  const bare = withoutRookie(query);
  return bare && saysWhich(bare) ? [query, bare, partsOfLine(bare).card] : [query];
}
/** "1971 Topps baseball #5" is the number of the card, and not a grade 5: how a row of a notebook is kept (src/lib/sets/said.ts). */
const NUMBERED = /^(?:19|20)\d\d\b.*\s#([a-z]{0,3}\d{1,4}[a-z]?)$/i;
const isNumber = (query: string, c: object): boolean => { const n = NUMBERED.exec(query.trim())?.[1]; return !n || !("card_number" in c) || !c.card_number || sameNumber(String(c.card_number), n); };
/** "1976 Topps football" without the sport, for a card that does not say any. */
const withoutSport = (query: string): string => (SPORT.test(query) && saidSet(query).sports ? query.replace(SPORT, " ").trim() : "");
const SPORT = new RegExp(`\\b(?:football|baseball|basketball|hockey|${Object.keys(SPORTS_SAID).join("|")})\\b`, "i");
/** The years of the cards in any case with all words of a search. Some callers hold one new card, and that is always the first of its kind. */
const yearsShown = (query: string): number[] => {
  const ids = [...shownLookup()(query)];
  return ids.length ? (getDb().prepare("SELECT DISTINCT year FROM cards WHERE id IN (SELECT value FROM json_each(?)) AND year IS NOT NULL").pluck().all(JSON.stringify(ids)) as number[]) : [];
};
type Printed = Pick<Card, "name" | "category" | "set_name" | "year">;
/** The game of a card, "" when it does not say one that is known. */
const games = new Map<string, string>();
function gameOf(c: Printed): string {
  const key = JSON.stringify([c.category, c.set_name]);
  let is = games.get(key);
  if (is === undefined) {
    is = (kindsOf(c).kinds[0] ?? "").split(":")[0];
    if (!KNOWN.has(is)) is = "";
    if (games.size > 5000) games.clear();
    games.set(key, is);
  }
  return is;
}
const KNOWN = new Set([...DECK_GAMES, "lorcana", "flesh and blood", "star wars unlimited", "digimon", "football", "basketball", "baseball", "hockey", "soccer", "racing", "wrestling", "ufc", "non sport"]);
/** What is printed on a card in memory, or read for the few that a line of a deck could mean. */
function printedOn(): (c: object) => Printed | null {
  const had = new Map<number, Printed | null>();
  return (c) => {
    if ("name" in c && "category" in c && "set_name" in c) return c as Printed;
    const id = "card_id" in c ? Number(c.card_id) : 0;
    if (!had.has(id)) had.set(id, id ? (getDb().prepare("SELECT name, category, set_name, year FROM cards WHERE id = ?").get(id) as Printed | undefined) ?? null : null);
    return had.get(id)!;
  };
}
/**
 * This is the one place that decides which cards a want means, for everything that goes by wants. The words are read as a search reads them
 * (src/lib/search/match.ts), with two differences:
 *   - "PSA 10" is the grade. In a search the 10 may also be the number of the card.
 *   - "Rookie" need not be on the card, because few vendors write it, when the line says which card it is: "Luka Doncic Prizm rookie". A player's
 *     rookie cards are from one year: the one of the cards here that do say it, or else the first there is of that card here.
 *   - The code of a set, "(LTR) 103", need not be on the card (src/lib/search/deck.ts). At each show the cards that have it come alone; where none has, it is
 *     the card with that name, and whoever shows it says so (setUnsaid).
 *   - A line of a deck ("Swamp (ANA) 3", or any with a `game`) has its words written out, so "Swamp" does not begin "Swampert". A card of another game is never it,
 *     and a basic land or energy is only a card with that name. A want that is nothing but a basic land is one of Magic wherever it came from, also from
 *     before anybody asked for the game: "Forest" is no Forest Guardian. A question that was typed into a search (`asked`) is not.
 * `look`: the places in `cards` of those with all words of a search.
 */
function meaning<C extends Omit<MatchableCard, "text">>(cards: readonly C[], find: (query: string) => Iterable<number>, year = (i: number) => yearOf(cards[i])): (want: WantCriteria) => C[] {
  const printed = printedOn();
  const exact = (want: WantCriteria, line: string): Set<number> => {
    const whole = Boolean(want.game) || isExport(line), basic = whole && basicOf(line) !== null, look = (query: string) => find(whole ? WHOLE + query : query);
    const grade = gradeIn(want.query), ofGame = (i: number) => { const c = want.game || basic ? printed(cards[i]) : null, is = c && want.game ? gameOf(c) : ""; return !c || ((!is || is === want.game) && (!basic || isThatBasic(line, c.name))); }, fits = (i: number) => rightKind(want, cards[i]) && ofGame(i) && isNumber(want.query, cards[i]) && (grade === null || gradeNumber(cards[i].grade) === grade);
    const [q, bare, plain] = wordings(want.query), found = new Set([...look(q)].filter(fits)), unsaid = withoutSport(want.query);
    if (unsaid) for (const i of look(unsaid)) { const c = cards[i]; if ("category" in c && /^(?:sports?(?: cards?)?)?$/i.test(String(c.category).trim()) && fits(i)) found.add(i); }
    const more = bare ? [...look(bare)].filter(fits) : [];
    if (more.some((i) => !found.has(i))) {
      const yearsOf = (at: Iterable<number>, query: string) => new Set([...[...at].flatMap((i) => year(i) || []), ...yearsShown(query)]), said = yearsOf(look(q), q), labelled = found.size > 0 || said.size > 0;
      const rookie = said.size ? said : new Set([Math.min(...yearsOf(look(plain), plain))]);
      for (const i of more) { const y = year(i); if (y ? rookie.has(y) : !labelled) found.add(i); }
    }
    return found;
  };
  return (asks) => {
    const land = asks.asked ? null : landOf(asks.query), want: WantCriteria = land === null ? asks : { ...asks, query: land, game: "magic" };
    const [first, ...others] = deckSearches(want.query), found = exact({ ...want, query: first[0] }, want.query);
    if (others.length) {
      const had = new Set([...found].map((i) => standing(cards[i])));
      for (const queries of others) {
        const more = queries.flatMap((query) => [...exact({ ...want, query }, want.query)]).filter((i) => !had.has(standing(cards[i])));
        for (const i of more) { found.add(i); had.add(standing(cards[i])); }
      }
    }
    return [...found].sort((a, b) => a - b).map((i) => cards[i]);
  };
}
/** A card that is at the table, for sale and free is not passed over for a better one that stayed at home, is only shown or is gone. */
const standing = (c: object): string => {
  const { show_id, location, intent, status } = c as Partial<{ show_id: number; location: CardLocation; intent: Intent; status: string }>;
  return [show_id, location === "off_site", intent === "pc", status].join();
};
/** What of the set in a want is on none of these cards, for the words next to them: its code, or only the number. "" when one has it all. */
export function setUnsaid(query: string, cards: readonly string[]): "" | "set" | "number" {
  const c = codeIn(query);
  if (!c || !cards.length) return "";
  const texts = cards.map((t) => ` ${normalizeText(t)} `), has = (text: string, word: string) => matchesNeedles(text, searchNeedles(word));
  const inSet = texts.filter((t) => has(t, c.code));
  return !inSet.length ? "set" : c.number && !inSet.some((t) => has(t, c.number)) ? "number" : "";
}
/** The same in a sentence, next to these cards. */
export const setWords = (query: string, ...cards: readonly (string | Pick<Card, "name" | "set_name" | "variant" | "card_number">)[]): string => {
  const un = setUnsaid(query, cards.map((c) => (typeof c === "string" ? c : [c.name, c.set_name, c.variant, c.card_number].join(" ")))), c = un && codeIn(query);
  const [only] = cards, other = un === "number" && cards.length === 1 && typeof only !== "string" && only.card_number;
  if (c && other) return `This one is number ${other}, not ${c.number}.`;
  return c ? `The ${un} is not confirmed: ${cards.length === 1 ? "the card does" : "these cards do"} not say “${un === "set" ? c.code : c.number}”. Ask the vendor.` : "";
};
/** The cards say no "rookie", and the want does. For the words next to them. */
export const rookieUnsaid = (query: string, cards: readonly string[]): boolean => withoutRookie(query) !== "" && cards.length > 0 && !cards.some(saysRookie);

/**
 * Returns a function that finds the cards a want matches, in the order given. The text rule is tokenClauses' (util.ts):
 * every word must start a word of the card, and a number must be a whole word.
 * The cards' words are indexed once and each search word is looked up once, so 500 cards against thousands of wants
 * costs a few set intersections per want and not 500 text scans.
 */
export function wantMatcher<C extends MatchableCard>(cards: readonly C[]): (want: WantCriteria) => C[] {
  const byWord = new Map<string, number[]>();
  cards.forEach((c, i) => {
    for (const w of new Set(c.text.split(" "))) {
      if (!w) continue;
      const at = byWord.get(w);
      if (at) at.push(i);
      else byWord.set(w, [i]);
    }
  });
  const words = [...byWord.keys()].sort();
  const seen = new Map<string, Set<number>>();
  /** `needle`: a word with a space in front, and one behind when it has to be the whole word. */
  const lookup = (needle: string): Set<number> => {
    let hit = seen.get(needle);
    if (hit) return hit;
    const whole = needle.endsWith(" ");
    const token = needle.trim();
    hit = new Set();
    if (whole) {
      for (const i of byWord.get(token) ?? []) hit.add(i);
    } else {
      let lo = 0;
      for (let hi = words.length; lo < hi; ) {
        const mid = (lo + hi) >> 1;
        if (words[mid] < token) lo = mid + 1;
        else hi = mid;
      }
      for (; lo < words.length && words[lo].startsWith(token); lo++) for (const i of byWord.get(words[lo])!) hit.add(i);
    }
    seen.set(needle, hit);
    return hit;
  };
  /** Cards with every word of one of these ways to write it. */
  const anyWay = (ways: readonly Way[]): Set<number> => {
    const key = JSON.stringify(ways);
    let hit = seen.get(key);
    if (hit) return hit;
    hit = new Set();
    for (const way of ways) {
      const [least, ...rest] = way.map(lookup).sort((a, b) => a.size - b.size);
      for (const i of least) if (rest.every((s) => s.has(i))) hit.add(i);
    }
    seen.set(key, hit);
    return hit;
  };
  const find = (query: string): number[] => {
    const sets: Set<number>[] = [];
    for (const needle of searchNeedles(query) ?? []) {
      const hit = typeof needle === "string" ? lookup(needle) : anyWay(needle);
      if (!hit.size) return [];
      sets.push(hit);
    }
    if (!sets.length) return [];
    sets.sort((a, b) => a.size - b.size);
    return [...sets[0]].filter((i) => sets.every((s) => s.has(i)));
  };
  return meaning(cards, find, (i) => yearOf(cards[i]) ?? (Number(/ ((?:19|20)\d\d) /.exec(cards[i].text)?.[1]) || null));
}

/** wantMatcher for cards that are in a case somewhere: their words are known already (./shown), so their text is neither read nor taken apart. */
export function caseMatcher<C extends Omit<MatchableCard, "text"> & { card_id: number }>(cards: readonly C[]): (want: WantCriteria) => C[] {
  const at = new Map<number, number[]>();
  cards.forEach((c, i) => { const l = at.get(c.card_id); if (l) l.push(i); else at.set(c.card_id, [i]); });
  const look = shownLookup();
  return meaning(cards, (query) => {
    const hits: number[] = [];
    for (const id of look(query)) hits.push(...(at.get(id) ?? []));
    return hits;
  });
}

/** SQL, for cards `c` that are in a case: only those one of these wants means by its words. caseMatcher says which. */
export function meantBy(wants: readonly Pick<WantCriteria, "query">[]): { sql: string; params: string[] } {
  return isOneOf("c", shownWith(wants.flatMap((w) => deckSearches(landOf(w.query) ?? w.query).flat().flatMap((q) => [...wordings(q), ...[withoutSport(q)].filter(Boolean)]))));
}

/** Everyone else's active wants that count at this show. */
export function activeWantsFor(vendorId: number, showId: number): Want[] {
  return kept<Want>("SELECT * FROM wants WHERE paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id", showId).filter((w) => w.user_id !== vendorId);
}

/** One batch of cards gives a want this many alerts of its own; the rest are counted in one more. */
export const ALERTS_PER_BATCH = 5;
/** With a long want list one batch can meet dozens of them. After this many alerts of their own, the rest of somebody's wants are counted in one more. */
export const WANTS_PER_BATCH = 10;

const withSpace = (s: string) => s && ` ${s}`;
/** "is at Big Show with Vintage Vault, booth A1. At the table." */
function whereText(location: CardLocation, showName: string, live: boolean, place: string): string {
  if (location === "off_site") return `is listed for ${showName} by ${place}. The card itself stays home: ask the vendor to arrange a look.`;
  return `${live ? "is" : "will be"} at ${showName} with ${place}. ${location === "on_floor" ? "At the table." : "Behind the case, ask to see it."}`;
}

interface NewCard extends Card, MatchableCard { show_card_id: number; at_table: string; location: CardLocation; intent: Intent }
interface Booth { id: number; booth: string; user_id: number; vendor: string }

/** A vendor who leaves and comes back within minutes, once or five times, is one piece of news: for this long the alert about it is put right instead. */
export const FEW_HOURS_MS = 3 * 3600_000;
/** These cards are there again. One alert for all of them from one vendor. An older one goes, or, from the last few hours, takes the new cards in and is no news. */
function tellBack(userId: number, vendorId: number, show: Show, live: boolean, place: string, vendorHref: string, cards: readonly { key: string; title: string; text: string; href: string }[]): boolean {
  const db = getDb(), own = `:show:${show.id}:`;
  const old = (db.prepare("SELECT id, dedupe_key AS key, created_at AS at FROM notifications WHERE user_id = ? AND dedupe_key > 'back:' AND dedupe_key < 'back;' ORDER BY id DESC").all(userId) as { id: number; key: string; at: string }[]).filter((o) => o.key.includes(own));
  const now = old.find((o) => o.key.endsWith(`${own}by:${vendorId}`) && Date.now() - Date.parse(o.at) < FEW_HOURS_MS), here = new Set(cards.map((c) => c.key));
  const before = now ? cardsOfKey(now.key)!.cards.filter((k) => !here.has(k)) : [], still = new Set(thereNow(before.map((card) => ({ show: show.id, card }))).map((t) => t.card));
  const kept = before.filter((k) => still.has(k)), named = db.prepare("SELECT * FROM cards WHERE id = ?");
  const all = [...kept.map((key) => ({ key, title: cardTitle(named.get(Number(key.split("@")[0])) as Card), text: "", href: "" })), ...cards];
  const text = all.length === 1 ? `Back again: ${all[0].text}` : areBack(all.length, live, show.name, place, all.map((c) => c.title)), href = all.length === 1 ? all[0].href : vendorHref, key = backKey(all.map((c) => c.key), show.id, vendorId);
  // What an older one says of these cards is said here.
  const drop = db.prepare("DELETE FROM notifications WHERE id = ?"), said = new Set(all.map((c) => c.key));
  for (const o of old) if (o !== now && cardsOfKey(o.key)!.cards.every((k) => said.has(k))) drop.run(o.id);
  if (now) db.prepare("UPDATE notifications SET dedupe_key = ? WHERE id = ?").run(key, now.id);
  return notify(userId, { kind: "want", text, href, dedupeKey: key });
}

/**
 * Tell people that cards they want have just gone into a case. Call it with the card ids that are new in it.
 * Nothing is sent for a show that has ended. A person hears about a card at a show once per want, even if the vendor
 * takes it out and puts it back. Only when they were told in between that it is gone (./told-gone) they hear that it is there again: once for all of them
 * and at most every few hours, however many of their wants mean it. A want that stands on their list twice (./want-twins) is one. Never throws: adding cards must work whatever happens here.
 * `arrived`: the cards were listed as not at the show and are at the booth now. That is news of its own, once per want.
 * `only`: tell nobody but these people (the demo data uses it).
 * `oneByOne`: cards that a vendor buys over the table come in one at a time, a stack of forty within minutes. A want that has had its
 * alerts of one batch from this show in the last hour then gets no more of its own, only one that says there are more, each hour.
 * `backOnly`: the cards were here all the time, as sold, and are for sale again: only news to whoever was told that they are gone.
 */
export function alertWants(showVendorId: number, cardIds: readonly number[], at: Clock = new Date(), arrived = false, only?: ReadonlySet<number>, oneByOne = false, backOnly = false): number {
  if (!cardIds.length) return 0;
  try {
    const db = getDb();
    const reg = db
      .prepare("SELECT sv.id, sv.booth, sv.user_id, sv.show_id, sv.partial, u.name AS vendor FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ? AND sv.removed_at = ''")
      .get(showVendorId) as (Booth & { show_id: number; partial: number }) | undefined;
    if (reg) reg.vendor = nameAt(reg.show_id, reg.user_id, reg.vendor);
    const show = reg && (db.prepare("SELECT * FROM shows WHERE id = ?").get(reg.show_id) as Show);
    if (!reg || !show || showPhase(show, at) === "past") return 0;
    const wants = activeWantsFor(reg.user_id, show.id).filter((w) => !only || only.has(w.user_id));
    if (!wants.length) return 0;

    const cards: NewCard[] = [];
    for (const part of chunks(cardIds)) {
      cards.push(
        ...(db
          .prepare(
            `SELECT c.*, t.text AS text, sc.id AS show_card_id, sc.location AS location, sc.at_table AS at_table
             FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id
             WHERE sc.show_vendor_id = ? AND sc.status IN ('available','reserved') AND sc.card_id IN (${placeholders(part.length)})`,
          )
          .all(reg.id, ...part) as NewCard[]),
      );
    }
    // Someone who asked for this very card to be brought gets that answer (settleBring), so not this as well.
    const asked = new Set<string>();
    if (arrived) {
      for (const part of chunks(cards.map((c) => c.show_card_id))) {
        const rows = db
          .prepare(`SELECT user_id, show_card_id FROM bring_requests WHERE status IN ('waiting','coming','staying') AND show_card_id IN (${placeholders(part.length)})`)
          .all(...part) as { user_id: number; show_card_id: number }[];
        for (const r of rows) asked.add(`${r.user_id}:${r.show_card_id}`);
      }
    }
    const believed = goneFor(show.id), cardKeys = new Map(cards.map((c) => [c, sameCardKey(c)])), isBack = (want: Want, c: NewCard) => believed.has(`${want.user_id}:${cardKeys.get(c)}`);
    if (backOnly && !believed.size) return 0;
    const matches = wantMatcher(cards);
    const live = showPhase(show, at) === "live";
    const whereAt = (booth: string) => [reg.vendor, booth && `booth ${booth}`].filter(Boolean).join(", "), place = whereAt(reg.booth);
    const hrefOf = (c: NewCard) => `/shows/${show.slug}/cards/${c.show_card_id}`;
    const say = (want: Want, c: NewCard) =>
      `${cardTitle(c)} ${whereText(c.location, show.name, live, c.at_table ? whereAt(c.at_table) : place)}` +
      `${c.intent === "pc" ? " Personal collection, not for sale." : ""}${reg.partial ? " They list only some of what is on their table." : ""} You want “${want.query}”${rookieUnsaid(want.query, [c.text]) ? ", and the card does not say rookie" : ""}.${withSpace(setWords(want.query, c))}`;
    return tx(() => {
      let sent = 0;
      const all = wants.map((want) => ({ want, found: matches(want).filter((c) => !asked.has(`${want.user_id}:${c.show_card_id}`) && (!backOnly || isBack(want, c))) })).filter((m) => m.found.length);
      const several = Map.groupBy(all, (m) => m.want.user_id), twins = new Map([...several].flatMap(([user, l]) => (l.length > 1 ? [...twinsOf(wants.filter((w) => w.user_id === user))] : [])));
      const met = [...Map.groupBy(all, (m) => twins.get(m.want.id) ?? m.want.id).values()].map((l) => (l.length > 1 ? { want: l[0].want, found: [...new Set(l.flatMap((m) => m.found))] } : l[0]));
      const full = new Map([...Map.groupBy(met, (m) => m.want.user_id)].filter(([, l]) => l.length > WANTS_PER_BATCH + 1));
      const rest = new Set([...full.values()].flatMap((l) => l.slice(WANTS_PER_BATCH).map((m) => m.want)));
      // The one that stands for the rest goes in first, and shows under what it adds to.
      for (const [user, l] of full) {
        sent += Number(notify(user, {
          kind: "want", text: `Cards for ${l.length - WANTS_PER_BATCH} more of your wants are in the case of ${place}, for ${show.name}.`, href: "/wants",
          dedupeKey: `wants:${user}:show:${show.id}:${arrived ? "more-here" : "more"}:${rowKey(l[0].found[0])}`,
        }));
      }
      const had = db.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND dedupe_key = ?"), told = new Set<string>(), backs = new Map<number, { key: string; title: string; text: string; href: string }[]>();
      for (const { want, found } of met) {
        if (rest.has(want)) continue;
        const key = `want:${rowKey(want)}:show:${show.id}`, keyOf = (c: NewCard) => `${key}:${arrived ? "here" : "card"}:${rowKey(c)}`;
        // They had an alert about it, and then heard that it is gone.
        const again = found.filter((c) => isBack(want, c) && (backOnly || had.get(want.user_id, keyOf(c)) !== undefined));
        for (const c of again) {
          const known = `${want.user_id}:${cardKeys.get(c)}`;
          if (told.has(known)) continue;
          told.add(known);
          const l = backs.get(want.user_id), b = { key: rowKey(c), title: cardTitle(c), text: say(want, c), href: hrefOf(c) };
          if (l) l.push(b); else backs.set(want.user_id, [b]);
        }
        if (backOnly) continue;
        if (oneByOne) {
          const hour = new Date((at instanceof Date ? at.getTime() : Date.parse(at)) - 3600_000).toISOString();
          const had = db.prepare("SELECT COUNT(*) AS n FROM (SELECT created_at FROM notifications WHERE user_id = ? AND dedupe_key > ? AND dedupe_key < ?) WHERE created_at > ?").get(want.user_id, `${key}:card:`, `${key}:card;`, hour) as { n: number };
          if (had.n >= ALERTS_PER_BATCH) {
            sent += Number(notify(want.user_id, {
              kind: "want", text: `More cards that match “${want.query}” are going into the case of ${place}, for ${show.name}.`, href: `/wants#want-${want.id}`,
              dedupeKey: `${key}:stack:${hour.slice(0, 13)}`,
            }));
            continue;
          }
        }
        // One left over would be summed up as "1 more", so it gets its own alert.
        const own = found.length <= ALERTS_PER_BATCH + 1 ? found : found.slice(0, ALERTS_PER_BATCH);
        // Newest is listed first, so the summary goes in first and shows under the cards it adds to.
        if (own.length < found.length) {
          const more = found.length - own.length;
          sent += Number(notify(want.user_id, {
            kind: "want",
            text: `${more} more cards that match “${want.query}” are in the case of ${place}, for ${show.name}.`,
            href: `/wants#want-${want.id}`,
            dedupeKey: `${key}:${arrived ? "more-here" : "more"}:${rowKey(found[own.length])}`,
          }));
        }
        for (const c of [...own].reverse()) {
          sent += Number(notify(want.user_id, { kind: "want", text: say(want, c), href: hrefOf(c), dedupeKey: keyOf(c) }));
          told.add(`${want.user_id}:${cardKeys.get(c)}`);
        }
      }
      for (const [user, l] of backs) sent += Number(tellBack(user, reg.user_id, show, live, place, `/shows/${show.slug}/vendors/${reg.id}`, l));
      for (const known of told) { const at = known.indexOf(":"); if (believed.has(known)) knowsItIsThere(Number(known.slice(0, at)), show.id, known.slice(at + 1)); }
      return sent;
    });
  } catch (err) {
    console.error("want alerts failed", err);
    return 0;
  }
}

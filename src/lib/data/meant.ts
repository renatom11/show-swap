// "Nothing for charzard. Showing Charizard.": the cards a search is held against when it found nothing (src/lib/search/correct.ts).
// The words are read from the cards themselves, in the place that was searched, so a word is never corrected to a card that is not
// there, and nobody learns from a correction what somebody has at home.
import { getDb } from "@/lib/db";
import type { Clock } from "@/lib/format";
import { hasName, meantBy, nameNear, scopeOf, type Meant, type Scope } from "@/lib/search/correct";
import { askedOf, bothOf } from "@/lib/search/either";
import { HANDED } from "./handed";
import { isThere, openCases, type Listed } from "./sheets";
import { shownWith } from "./shown";
import { showTodaySql, tokenClauses } from "./util";

type Words = Pick<Scope, "names" | "words">;
type Printed = Pick<Listed, "name" | "set_name" | "variant" | "category">;
type Lists = readonly (readonly Listed[])[];

function wordsOn(lists: readonly (readonly Printed[])[]): Words {
  const names = new Set<string>(), sets = new Set<string>(), more = new Set<string>();
  for (const l of lists) for (const c of l) { names.add(c.name); sets.add(c.set_name); more.add(c.variant).add(c.category); }
  return scopeOf([...names, ...sets], more);
}

const MOST_KEPT = 6;
const kept = new WeakMap<object, Map<string, { of: Lists; words: Words }>>();
/** The list of a case is a new one when something in it has changed, so the words are read once for as long as the lists are the same. */
function wordsOf(place: string, lists: Lists): Words {
  const db = getDb();
  let mine = kept.get(db);
  if (!mine) kept.set(db, (mine = new Map()));
  let have = mine.get(place);
  if (!have || have.of.length !== lists.length || have.of.some((l, i) => l !== lists[i])) have = { of: lists, words: wordsOn(lists) };
  mine.delete(place);
  mine.set(place, have);
  if (mine.size > MOST_KEPT) mine.delete(mine.keys().next().value!);
  return have.words;
}
const meantInCases = (q: string, place: string, lists: Lists, counts: (l: Listed) => boolean): Meant | null => meantBy(q, { ...wordsOf(place, lists), finds: (text) => findsIn(lists, text, counts) });

/** Whether a search finds a card at a show that can still be had, or at any of several. */
const findsIn = (lists: Lists, text: string, counts: (l: Listed) => boolean): boolean => {
  const ids = new Set(shownWith([text]));
  return ids.size > 0 && lists.some((cards) => cards.some((l) => ids.has(l.card_id) && counts(l)));
};
export const listedSomewhere = (showIds: readonly number[], text: string): boolean => findsIn(showIds.flatMap((id) => openCases(id).map((c) => c.cards)), text, isThere);

/** What a search at a show that found nothing was probably after. Null when that cannot be said, or when the search does find something. */
export function meantAtShow(showId: number, q: string): Meant | null {
  return meantInCases(q, `show ${showId}`, openCases(showId).map((c) => c.cards), () => true);
}
/** Every name of a card and of a set at a show, in normal form. */
export const namesAtShow = (showId: number): readonly string[] => wordsOf(`show ${showId}`, openCases(showId).map((c) => c.cards)).names;
function listsAnywhere(today?: Clock): Lists {
  const t = showTodaySql(today);
  const shows = getDb().prepare(`SELECT s.id FROM shows s WHERE s.ends_on >= ${t.sql} ORDER BY s.id`).all(...t.params) as { id: number }[];
  return shows.flatMap((s) => openCases(s.id).map((c) => c.cards));
}
/** The same for the search across every show that has not ended. */
export const meantAnywhere = (q: string, today?: Clock): Meant | null => meantInCases(q, "shows", listsAnywhere(today), isThere);
export const namesAnywhere = (today?: Clock): readonly string[] => wordsOf("shows", listsAnywhere(today)).names;
/** Somebody on a card there with a name like that, for beside what was found: "Isiah Thomas" for "Isaiah Thomas". "" when there is nobody. */
export const nearAtShow = (showId: number, q: string): string => { const lists = openCases(showId).map((c) => c.cards); return nameNear(q, { ...wordsOf(`show ${showId}`, lists), finds: (text) => findsIn(lists, text, () => true) }); };
export const nearAnywhere = (q: string, today?: Clock): string => { const lists = listsAnywhere(today); return nameNear(q, { ...wordsOf("shows", lists), finds: (text) => findsIn(lists, text, isThere) }); };

/** And for a person's own collection. */
function mine(userId: number): Scope {
  const db = getDb(), from = `FROM cards c WHERE c.owner_id = ? AND NOT ${HANDED("c")}`;
  const cards = db.prepare(`SELECT DISTINCT c.name, c.set_name, c.variant, c.category ${from}`).all(userId) as Printed[];
  return { ...wordsOn([cards]), finds: (text) => {
    const t = tokenClauses(text, "c");
    return t.params.length > 0 && Boolean(db.prepare(`SELECT 1 ${from} AND ${t.sql.join(" AND ")} LIMIT 1`).get(userId, ...t.params));
  } };
}
/** `q` as somebody said it, also "Kobe or LeBron": then the search is both (EITHER). */
export function meantAmongMine(userId: number, q: string): Meant | null {
  const scope = mine(userId), any = bothOf(askedOf(q), { finds: scope.finds, meant: (p) => meantBy(p, scope) });
  return any ? { q: any, found: true } : meantBy(q, scope);
}
export const nearAmongMine = (userId: number, q: string): string => (hasName(q) ? nameNear(q, mine(userId)) : "");

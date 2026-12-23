// "Nothing for charzard. Showing Charizard.": the cards a search is held against when it found nothing (src/lib/search/correct.ts).
// The words are read from the cards themselves, in the place that was searched, so a word is never corrected to a card that is not
// there, and nobody learns from a correction what somebody has at home.
import { getDb, kept as keptRows } from "@/lib/db";
import type { Clock } from "@/lib/format";
import { meantBy, scopeOf, type Meant, type Scope } from "@/lib/search/correct";
import { HANDED } from "./handed";
import { showTodaySql, tokenClauses } from "./util";

interface Place { key: string; from: string; params: (string | number)[]; /** A query whose answer changes when a card comes in, and its values. */ stamp: [sql: string, ...params: number[]] }
type Words = Pick<Scope, "names" | "words">;

/** One place is searched again and again on a show day. A new card there, or a minute, and its words are read again. */
const KEPT_MS = 60_000;
const MOST_KEPT = 6;
const kept = new WeakMap<object, Map<string, { stamp: number; at: number; words: Words }>>();
/** Between fields put together in SQL: reading 20,000 rows of four fields, or having SQLite sort out the doubles, takes twice as long. */
const CUT = "\n";

function wordsAt({ key, from, params, stamp }: Place): Words {
  const db = getDb();
  let mine = kept.get(db);
  if (!mine) kept.set(db, (mine = new Map()));
  const [sql, ...of] = stamp;
  const [{ last }] = keptRows<{ last: number }>(sql, ...of);
  const have = mine.get(key);
  if (have && have.stamp === last && Date.now() - have.at < KEPT_MS) return have.words;
  const rows = db.prepare(`SELECT c.name AS name, c.set_name || char(10) || c.variant || char(10) || c.category AS rest ${from}`).all(...params) as { name: string; rest: string }[];
  const names = new Set<string>(), sets = new Set<string>(), others = new Set<string>();
  for (const r of rows) { names.add(r.name); others.add(r.rest); }
  const more = new Set<string>();
  for (const r of others) {
    const [set, ...rest] = r.split(CUT);
    sets.add(set);
    for (const x of rest) more.add(x);
  }
  const words = scopeOf([...names, ...sets], more);
  mine.delete(key);
  mine.set(key, { stamp: last, at: Date.now(), words });
  if (mine.size > MOST_KEPT) mine.delete(mine.keys().next().value!);
  return words;
}

function meantAt(q: string, place: Place): Meant | null {
  const finds = (text: string) => {
    const t = tokenClauses(text, "c");
    return t.params.length > 0 && Boolean(getDb().prepare(`SELECT 1 ${place.from} AND ${t.sql.join(" AND ")} LIMIT 1`).get(...place.params, ...t.params));
  };
  return meantBy(q, { ...wordsAt(place), finds });
}

/** What a search at a show that found nothing was probably after. Null when that cannot be said, or when the search does find something. */
export function meantAtShow(showId: number, q: string): Meant | null {
  return meantAt(q, {
    key: `show ${showId}`, params: [showId],
    stamp: ["SELECT MAX(sc.id) AS last FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ?", showId],
    from: "FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id WHERE sv.show_id = ? AND sv.removed_at = ''",
  });
}
/** The same for the search across every show that has not ended. */
export function meantAnywhere(q: string, today?: Clock): Meant | null {
  const t = showTodaySql(today);
  return meantAt(q, {
    key: "shows", params: t.params,
    stamp: ["SELECT MAX(id) AS last FROM show_cards"],
    from: `FROM shows s JOIN show_vendors sv ON sv.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
           WHERE sv.removed_at = '' AND s.ends_on >= ${t.sql} AND sc.status IN ('available', 'reserved')`,
  });
}
/** And for a person's own collection. */
export function meantAmongMine(userId: number, q: string): Meant | null {
  return meantAt(q, { key: `user ${userId}`, params: [userId], stamp: ["SELECT MAX(id) AS last FROM cards WHERE owner_id = ?", userId], from: `FROM cards c WHERE c.owner_id = ? AND NOT ${HANDED("c")}` });
}

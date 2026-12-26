// "1971 Topps #5" and "1971 Topps baseball #5" are one want: the same set of sports cards and the same number, once without the sport. Only where cards of
// that set are known in that one sport. A set there is in two sports, or that nobody has a card of here, is never guessed at: then both stay wants of their own.
import { getDb } from "@/lib/db";
import { withoutOne } from "@/lib/search/deck";
import { bareSet, saidSet } from "@/lib/sets/said";
import type { Want } from "@/lib/types";
import { sportsKnown } from "./sets";
import { normalizeText } from "./util";

/** "1 Orcish Bowmasters" was once saved with its count, and is the same want without. */
const sameLine = (query: string) => normalizeText(withoutOne(query));
interface Row { bare: string; year: number | null; sport: string; number: string }
/** A set and one number of it, and nothing else. */
function rowOf(query: string): Row | null {
  const m = /^(.*\S)\s+#?([a-z]{0,3}\d{1,4}[a-z]?)$/i.exec(withoutOne(query).trim()), said = m && saidSet(m[1]);
  return said?.sports && said.only ? { bare: bareSet(said), year: said.year, sport: said.sport, number: m![2].toLowerCase() } : null;
}
/** A want that says the sport of its set. */
export const saysSport = (query: string): boolean => Boolean(rowOf(query)?.sport);

/** What stands for each of these lines of one person: two that mean the same card have the same. */
export function sameCardLines(userId: number, queries: Iterable<string>): (query: string) => string {
  const rows = new Map<string, Row>();
  for (const q of queries) { const r = rows.has(q) ? null : rowOf(q); if (r) rows.set(q, r); }
  const sets = Map.groupBy(rows.values(), (r) => normalizeText(r.bare)), only = new Map<string, string>();
  for (const [bare, l] of sets) {
    const said = new Set(l.flatMap((r) => r.sport || []));
    if (said.size !== 1 || !l.some((r) => !r.sport)) continue;
    const [sport] = said, known = sportsKnown(userId, l[0].bare, l[0].year);
    if (known.length === 1 && known[0] === sport && !buildsOther(userId, l[0], sport)) only.set(bare, sport);
  }
  return (query) => {
    const r = rows.get(query) ?? rowOf(query);
    if (!r) return sameLine(query);
    const bare = normalizeText(r.bare);
    return `${bare} | ${r.sport || (only.get(bare) ?? "")} | ${r.number}`;
  };
}
/** They build the set of this name in another sport. */
const buildsOther = (userId: number, r: Row, sport: string): boolean =>
  (getDb().prepare("SELECT name FROM set_chases WHERE user_id = ? AND status = 'on'").pluck().all(userId) as string[]).map(saidSet).some((s) => s.sport !== "" && s.sport !== sport && normalizeText(bareSet(s)) === normalizeText(r.bare));

/** What a want is, in what is remembered of the cards a show had for somebody (./worth.ts): another card or condition is another want. */
export const wantKey = (w: Pick<Want, "id" | "query" | "form" | "min_grade" | "show_id">): string => `w${w.id}:${[w.query, w.form, w.min_grade ?? "", w.show_id ?? ""].join("|")}`;

/** The id that stands for each want of one person: its own, or for a want that is there twice the older one's. The same card for two customers is two wants. */
export function twinsOf(wants: readonly Want[]): Map<number, number> {
  const out = new Map(wants.map((w) => [w.id, w.id]));
  if (wants.length < 2) return out;
  const line = sameCardLines(wants[0].user_id, wants.map((w) => w.query)), first = new Map<string, number>();
  for (const w of [...wants].sort((a, b) => a.id - b.id)) {
    const key = JSON.stringify([line(w.query), w.form, w.min_grade, w.show_id, w.note.toLowerCase()]), had = first.get(key);
    if (had === undefined) first.set(key, w.id); else out.set(w.id, had);
  }
  return out;
}

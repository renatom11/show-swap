// Which cards in any show's cases have these words on them. Every page about a show asks that, for a search, a want list or a walk, and
// reading the text of 20,000 cards each time is what used to keep everybody waiting. So the words of all cards in cases are kept in
// memory: a sorted list of words, and for each the cards that have it (a few MB).
//
// Nothing here has to be kept in step by hand: a card whose text is written (cardIndexer in ./util) or that is put into a
// case is read again the next time somebody asks, and until the next rebuild it is looked at by itself. A card that has left every case
// may still be named; whoever asks joins the ids with the cases anyway.
import { getDb, keptWork } from "@/lib/db";
import { shortSet } from "@/lib/db/text";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";

/** With more cards than this read again one by one, the whole list is made afresh. */
const MAX_LATE = 1500;
/** Answers worked out before are kept until they name this many cards together (4 MB). */
const MAX_FOUND = 1_000_000;

interface Shown {
  /** Card ids, smallest first. The lists below name cards by their place in it. */
  ids: Int32Array;
  words: string[];
  /** Cards with words[i]: cards[from[i]] up to cards[from[i + 1]]. */
  from: Int32Array;
  cards: Int32Array;
  /** The newest entry of any case that has been looked at. */
  newest: number;
  /** Cards whose text here counts instead of the one in the lists. */
  late: Map<number, string>;
  /** Word -> places in `ids`, and search -> card ids. */
  found: Map<string, Int32Array>;
  answers: Map<string, Int32Array>;
  /** How many cards those two name. */
  held: number;
}
interface Kept { shown: Shown | null; /** To be read again. */ touched: Set<number>; /** Something was touched in the run of code that is still going. */ busy: boolean }

// One for the whole server, whichever bundle asks, and none left over from another database.
const all = globalThis as unknown as { __showswapShown?: WeakMap<object, Kept> };
function kept(): Kept {
  const byDb = (all.__showswapShown ??= new WeakMap());
  const db = getDb();
  let k = byDb.get(db);
  if (!k) byDb.set(db, (k = { shown: null, touched: new Set(), busy: false }));
  return k;
}

/** The text of this card was written, or it was put into a case. */
export function touchShown(cardId: number): void {
  const k = kept();
  if (!k.shown) return;
  k.touched.add(cardId);
  if (k.busy) return;
  // A transaction that is still open may be taken back, so what is read before it ends is read once more afterwards.
  k.busy = true;
  queueMicrotask(() => { k.busy = false; });
}

function newestEntry(): number {
  return (getDb().prepare("SELECT MAX(id) AS id FROM show_cards").get() as { id: number | null }).id ?? 0;
}

interface Lists { ids: number[]; words: string[]; from: number[]; cards: number[]; newest: number }
/**
 * The texts of one case, stored between two starts of the server until something is written on one of its cards or another card is put in
 * (src/lib/db/kept.ts). One list for each case: with a single one, one new card anywhere meant reading every card of every show again.
 */
const textsIn = (showVendorId: number) => keptWork(`texts ${showVendorId}`, [`print ${showVendorId}`], () => (getDb().prepare(
  "SELECT t.card_id AS id, t.text AS text FROM show_cards sc JOIN card_search t ON t.card_id = sc.card_id WHERE sc.show_vendor_id = ?",
).all(showVendorId) as { id: number; text: string }[]).map((r): [number, string] => [r.id, shortSet(r.text)]), { memory: false, worth: 30 });
function build(): Shown {
  const l = listWords();
  return { ids: Int32Array.from(l.ids), words: l.words, from: Int32Array.from(l.from), cards: Int32Array.from(l.cards), newest: l.newest, late: new Map(), found: new Map(), answers: new Map(), held: 0 };
}
function listWords(): Lists {
  const newest = newestEntry();
  const texts = new Map((getDb().prepare("SELECT id FROM show_vendors").all() as { id: number }[]).flatMap((v) => textsIn(v.id)));
  const rows = [...texts].map(([id, text]) => ({ id, text })).sort((a, b) => a.id - b.id);
  const byWord = new Map<string, number[]>();
  rows.forEach((r, i) => {
    for (const w of r.text.split(" ")) {
      if (!w) continue;
      const at = byWord.get(w);
      if (!at) byWord.set(w, [i]);
      else if (at[at.length - 1] !== i) at.push(i);
    }
  });
  const words = [...byWord.keys()].sort();
  const from = [0], cards: number[] = [];
  for (const w of words) {
    for (const i of byWord.get(w)!) cards.push(i);
    from.push(cards.length);
  }
  return { ids: rows.map((r) => r.id), words, from, cards, newest };
}

function fresh(): Shown {
  const k = kept();
  let s = k.shown ?? (k.shown = build());
  const newest = newestEntry();
  if (newest !== s.newest) {
    // Put there by somebody else with the same file (the demo seed), or known already.
    for (const r of getDb().prepare("SELECT card_id AS id FROM show_cards WHERE id > ?").all(s.newest) as { id: number }[]) k.touched.add(r.id);
    s.newest = newest;
  }
  if (!k.touched.size) return s;
  if (s.late.size + k.touched.size > MAX_LATE) s = k.shown = build();
  else {
    const rows = getDb().prepare("SELECT card_id AS id, text FROM card_search WHERE card_id IN (SELECT value FROM json_each(?))").all(JSON.stringify([...k.touched])) as { id: number; text: string }[];
    for (const r of rows) s.late.set(r.id, shortSet(r.text));
    s.answers.clear();
  }
  if (!k.busy) k.touched.clear();
  return s;
}

/** First place in a sorted list that is not before `x`. */
function place(list: { readonly length: number; readonly [i: number]: string | number }, x: string | number): number {
  let lo = 0;
  for (let hi = list.length; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** `needle`, from searchNeedles: a word with a space in front, and one behind when it has to be the whole word. */
function having(s: Shown, needle: string): Int32Array {
  let hit = s.found.get(needle);
  if (hit) return hit;
  const token = needle.trim();
  let lo = place(s.words, token), hi = lo;
  if (needle.endsWith(" ")) hi += Number(s.words[lo] === token);
  else while (hi < s.words.length && s.words[hi].startsWith(token)) hi++;
  if (hi - lo === 1) hit = s.cards.subarray(s.from[lo], s.from[hi]);
  else {
    const some = new Set<number>();
    for (; lo < hi; lo++) for (let i = s.from[lo]; i < s.from[lo + 1]; i++) some.add(s.cards[i]);
    hit = Int32Array.from(some).sort();
  }
  s.found.set(needle, hold(s, hit));
  return hit;
}
function hold(s: Shown, hit: Int32Array): Int32Array {
  s.held += hit.length + 10;
  if (s.held > MAX_FOUND) {
    s.found.clear(); s.answers.clear();
    s.held = hit.length;
  }
  return hit;
}

/** Places of the cards that have all of these. */
function inAll(lists: Int32Array[]): Int32Array {
  const [first, ...rest] = [...lists].sort((a, b) => a.length - b.length);
  return rest.length && first.length ? first.filter((i) => rest.every((l) => l[place(l, i)] === i)) : first;
}

function matching(s: Shown, query: string): Int32Array {
  const known = s.answers.get(query);
  if (known) return known;
  const out: number[] = [];
  const needles = searchNeedles(query);
  if (!needles?.length) return new Int32Array();
  const lists: Int32Array[] = [];
  for (const n of needles) {
    // Something that can be written several ways: the cards of any of them.
    const l = typeof n === "string" ? having(s, n) : Int32Array.from(new Set(n.flatMap((way) => [...inAll(way.map((w) => having(s, w)))]))).sort();
    if (!l.length) { lists.length = 0; break; }
    lists.push(l);
  }
  if (lists.length) for (const i of inAll(lists)) if (!s.late.has(s.ids[i])) out.push(s.ids[i]);
  if (s.late.size) {
    for (const [id, text] of s.late) if (matchesNeedles(text, needles)) out.push(id);
  }
  const answer = hold(s, Int32Array.from(out));
  s.answers.set(query, answer);
  return answer;
}

/** Ids of the cards in cases, at any show, that at least one of these searches finds. A search without words finds none. */
export function shownWith(queries: readonly string[]): number[] {
  const s = fresh();
  if (queries.length === 1) return [...matching(s, queries[0])];
  const out = new Set<number>();
  for (const q of new Set(queries)) for (const id of matching(s, q)) out.add(id);
  return [...out];
}
/** From this many cards on, going through the whole show is less work than looking up every case each of them is in. */
const FEW = 1000;
/** SQL: `alias`.id is one of these, for a query that joins show_cards. The plus makes SQLite go through the cases and not start with the list. */
export const isOneOf = (alias: string, ids: readonly number[]): { sql: string; params: string[] } =>
  ({ sql: `${ids.length > FEW ? "+" : ""}${alias}.id IN (SELECT value FROM json_each(?))`, params: [JSON.stringify(ids)] });
/** The same for many searches one by one, as of now: do not keep it. */
export function shownLookup(): (query: string) => Int32Array {
  const s = fresh();
  return (q) => matching(s, q);
}

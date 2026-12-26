// Why two people should talk: what each brought that the other wants, needs for a set or is close to wanting, and what they have in
// common when no trade is in sight. Used for the whole room when it is seated, and for one table when a phone shows it, so that what a
// phone says is what the seating was made for. No database here.
import { normalizeText } from "@/lib/db/text";
import { wantMatcher } from "@/lib/data/want-match";
import { baseName } from "@/lib/pricing/cardtext";
import { tokenize } from "@/lib/search/match";
import { properWords } from "@/lib/search/meaning";
import { fitsPrinting, type Printing } from "@/lib/sets/identify";

export interface BroughtCard {
  card_id: number; name: string; set_name: string; category: string; variant: string; grader: string; grade: string;
  /** Its card_search and card_slots rows. */
  text: string; set_key: string; slot: string; total: number | null;
}
export interface NightWant { id: number; query: string; form: "any" | "graded" | "raw"; min_grade: number | null; game?: string }
export interface NightSet { key: string; name: string; total: number | null; printing: Printing; missing: ReadonlySet<string> }
export interface Guest<C extends BroughtCard = BroughtCard> { id: number; cards: readonly C[]; wants: readonly NightWant[]; sets: readonly NightSet[]; /** Cards that others got from them at this show: no reason to talk to them. */ gave?: ReadonlySet<number> }

/** What one person gets from another. Each card once, under the best reason for it. */
export interface Gets<C extends BroughtCard = BroughtCard> {
  want: { card: C; want: NightWant }[];
  hole: { card: C; set: string; slot: string }[];
  /** Not what they asked for, but the same player or character. */
  near: { card: C; want: NightWant }[];
}
export type Common = { kind: "name" | "set" | "category"; label: string };

export interface Talk<C extends BroughtCard = BroughtCard> {
  gets(me: number, from: number): Gets<C> | undefined;
  common(a: number, b: number): Common | undefined;
  /** How good a reason `me` has to talk to `other`. 0: none. */
  value(me: number, other: number): number;
  level(me: number, other: number): Level;
}
/** 3: each brought something for the other. 2: one of them did. 1: something in common. 0: nothing we know of. */
export type Level = 0 | 1 | 2 | 3;

/** What a player or character is called on every card: "Umbreon VMAX" and "Umbreon V" are both Umbreon. */
const SUFFIX = /\s+(v|vmax|vstar|v union|ex|gx|lv x|break|prime|star|jr|sr|ii|iii)$/;
export function whoIsOn(name: string): string {
  let s = normalizeText(baseName(name)).trim();
  while (SUFFIX.test(s)) s = s.replace(SUFFIX, "");
  return s;
}
/** The same as people write it: "Umbreon VMAX" -> "Umbreon". */
export function shortName(name: string): string {
  const s = baseName(name).replace(/\s+(VMAX|VSTAR|V-UNION|V|ex|EX|GX|BREAK)$/, "");
  return s.length > 40 ? `${s.slice(0, 38).trimEnd()}…` : s;
}

const VALUE = { both: 10, want: 7, hole: 6.5, wanted: 6, needed: 5.5, near: 4, nearly: 3.5, name: 3, set: 2.5, category: 1 };
/** Under this somebody has nothing to trade about at the table. */
export const GOOD = VALUE.needed;

export function talkAmong<C extends BroughtCard>(guests: readonly Guest<C>[]): Talk<C> {
  const all = new Map<string, Gets<C>>();
  const at = (me: number, from: number): Gets<C> => {
    const key = `${me}>${from}`;
    let g = all.get(key);
    if (!g) all.set(key, (g = { want: [], hole: [], near: [] }));
    return g;
  };
  const pool = guests.flatMap((g) => g.cards.map((card) => ({ owner_id: g.id, text: card.text, grader: card.grader, grade: card.grade, card_id: card.card_id, name: card.name, category: card.category, set_name: card.set_name, year: null, card })));

  // ---- What they want, word for word
  const matches = wantMatcher(pool);
  const taken = new Set<string>();
  for (const g of guests) {
    for (const want of g.wants) {
      for (const hit of matches({ ...want, user_id: g.id })) {
        const key = `${g.id}:${hit.card.card_id}`;
        if (taken.has(key) || g.gave?.has(hit.card.card_id)) continue;
        taken.add(key);
        at(g.id, hit.owner_id).want.push({ card: hit.card, want });
      }
    }
  }
  // ---- Holes in their sets
  const bySet = new Map<string, typeof pool>();
  for (const p of pool) if (p.card.set_key) push(bySet, p.card.set_key, p);
  for (const g of guests) {
    for (const set of g.sets) {
      for (const p of bySet.get(set.key) ?? []) {
        const c = p.card, key = `${g.id}:${c.card_id}`;
        if (p.owner_id === g.id || taken.has(key) || g.gave?.has(c.card_id) || !set.missing.has(c.slot) || !fitsPrinting(c.variant, set.printing)) continue;
        if (c.total !== null && set.total !== null && c.total !== set.total) continue;
        const from = at(g.id, p.owner_id);
        if (from.hole.some((h) => h.slot === c.slot && h.set === set.name)) continue;
        taken.add(key);
        from.hole.push({ card: c, set: set.name, slot: c.slot });
      }
    }
  }
  // ---- The same name on another card
  const byName = new Map<string, typeof pool>();
  for (const p of pool) { const n = whoIsOn(p.card.name); if (n.length > 2) push(byName, n, p); }
  const byFirst = new Map<string, string[]>();
  for (const n of byName.keys()) push(byFirst, n.split(" ")[0], n);
  for (const g of guests) {
    for (const want of g.wants) {
      const typed = tokenize(want.query);
      const said = new Set([...typed, ...properWords(typed)]);
      for (const word of said) {
        for (const name of byFirst.get(word) ?? []) {
          // All of the name: "michael jordan fleer" is not about Michael Irvin.
          if (!name.split(" ").every((w) => said.has(w))) continue;
          for (const p of byName.get(name)!) {
            const key = `${g.id}:${p.card.card_id}`;
            if (p.owner_id === g.id || taken.has(key) || g.gave?.has(p.card.card_id)) continue;
            taken.add(key);
            at(g.id, p.owner_id).near.push({ card: p.card, want });
          }
        }
      }
    }
  }
  // ---- What both brought
  const shared = new Map<string, Common>();
  const pair = (a: number, b: number) => (a < b ? `${a}+${b}` : `${b}+${a}`);
  const together = (kind: Common["kind"], keyOf: (c: C) => string, label: (c: C) => string, least: number) => {
    const people = new Map<string, Map<number, number>>(), labels = new Map<string, string>();
    for (const p of pool) {
      const key = keyOf(p.card);
      if (!key) continue;
      const m = people.get(key) ?? new Map<number, number>();
      if (!people.has(key)) { people.set(key, m); labels.set(key, label(p.card)); }
      m.set(p.owner_id, (m.get(p.owner_id) ?? 0) + 1);
    }
    // What few people brought says more than what everybody did.
    for (const [key, m] of [...people].sort((a, b) => a[1].size - b[1].size || (a[0] < b[0] ? -1 : 1))) {
      const who = [...m].filter(([, n]) => n >= least).map(([id]) => id);
      for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) {
        const k = pair(who[i], who[j]);
        if (!shared.has(k)) shared.set(k, { kind, label: labels.get(key)! });
      }
    }
  };
  together("name", (c) => { const n = whoIsOn(c.name); return n.length > 2 ? n : ""; }, (c) => shortName(c.name), 1);
  together("set", (c) => normalizeText(c.set_name).trim(), (c) => c.set_name.trim(), 1);
  together("category", (c) => normalizeText(c.category).trim(), (c) => c.category.trim(), 1);

  const trade = (g?: Gets<C>) => g !== undefined && g.want.length + g.hole.length > 0;
  const level = (me: number, other: number): Level => {
    const mine = all.get(`${me}>${other}`), theirs = all.get(`${other}>${me}`);
    if (trade(mine) && trade(theirs)) return 3;
    if (trade(mine) || trade(theirs)) return 2;
    return mine || theirs || shared.has(pair(me, other)) ? 1 : 0;
  };
  return {
    gets: (me, from) => all.get(`${me}>${from}`),
    common: (a, b) => shared.get(pair(a, b)),
    level,
    value(me, other) {
      const mine = all.get(`${me}>${other}`), theirs = all.get(`${other}>${me}`);
      if (trade(mine) && trade(theirs)) return VALUE.both;
      if (mine?.want.length) return VALUE.want;
      if (mine?.hole.length) return VALUE.hole;
      if (theirs?.want.length) return VALUE.wanted;
      if (theirs?.hole.length) return VALUE.needed;
      if (mine?.near.length) return VALUE.near;
      if (theirs?.near.length) return VALUE.nearly;
      const c = shared.get(pair(me, other));
      return c ? VALUE[c.kind] : 0;
    },
  };
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const at = map.get(key);
  if (at) at.push(value);
  else map.set(key, [value]);
}

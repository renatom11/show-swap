// What the people going to one show are after and no case there offers yet. The one place where want lists, sets being built,
// searches and "bring it" requests are added up (./shopping uses it for what to buy and what to bring).
//
// Two rules keep it private and honest:
// - A person counts once per card, however many ways they want it. Searches carry no account, so somebody who searched and
//   somebody with a want may be the same person: the two crowds are never added up, the larger one counts.
// - Nothing may be shown of a card that fewer than MIN_PEOPLE different people with some history want (./small-groups), nor which way they want it unless that many do.
import { getDb, kept } from "@/lib/db";
import { fitsPrinting } from "@/lib/sets/identify";
import { askersAt } from "./asks";
import { comingTo } from "./set-room";
import { builtSetsOf, type SetChase } from "./sets";
import { FEWEST_PEOPLE, counted } from "./small-groups";
import { atShow, normalizeText } from "./util";
import { activeWantsFor, caseMatcher, wantMatcher, type MatchableCard, type WantCriteria } from "./want-match";
import { isAtTable, listedAt, type Listed } from "./sheets";

export const MIN_PEOPLE = FEWEST_PEOPLE;

/** bring: asked a vendor to bring one. want: on their want list. set: missing from a set they build. ask: searched for it. */
export type DemandWay = "bring" | "want" | "set" | "ask";
/** What one person adds to a card's place in the list, by the strongest thing they did. A promise to come and look beats a search. */
const WEIGHT: Record<DemandWay, number> = { bring: 4, want: 3, set: 2, ask: 1 };

/** `text` is left out for a card that is in a case: its words are known (./shown). */
export interface DemandCard extends Omit<MatchableCard, "text"> {
  text?: string;
  card_id: number;
  name: string; set_name: string; card_number: string; variant: string;
  set_key: string; slot: string; total: number | null;
}
/** The columns of a DemandCard, for `cards c JOIN card_search t ... LEFT JOIN card_slots k ...`. */
export const DEMAND_COLUMNS = `c.id AS card_id, c.owner_id AS owner_id, c.name AS name, c.set_name AS set_name, c.card_number AS card_number, c.variant AS variant,
  c.grader AS grader, c.grade AS grade, t.text AS text, COALESCE(k.set_key, '') AS set_key, COALESCE(k.slot, '') AS slot, k.total AS total`;
export const DEMAND_JOINS = "JOIN card_search t ON t.card_id = c.id LEFT JOIN card_slots k ON k.card_id = c.id";

/** One thing somebody (or, for a search, several people) is after. For the data layer only. */
export interface Wish { way: DemandWay; users: readonly number[]; askers: ReadonlySet<string> }
const NOBODY: ReadonlySet<string> = new Set();

/** The same card, whatever its grade. */
export const sameCardKey = (c: Pick<DemandCard, "name" | "set_name" | "card_number" | "variant">) =>
  [c.name, c.set_name, c.card_number, c.variant].map(normalizeText).join("|");
const slotKey = (c: { set_key: string; slot: string }) => `${c.set_key}#${c.slot}`;

function group<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const i of items) {
    const k = key(i);
    const at = out.get(k);
    if (at) at.push(i);
    else out.set(k, [i]);
  }
  return out;
}

/**
 * For each of these cards, what people going to the show want it for, leaving out whatever a case there answers already. A card
 * answers when it will be at the show and can be had: not personal collection, not listed as staying home.
 * `vendorId` is who will read the outcome: their own wants are not demand.
 * `metToo`: also what a case there has already, for choosing among cards that are in one (./post).
 */
export function unmetDemand<C extends DemandCard>(vendorId: number, showId: number, cards: readonly C[], metToo = false): Map<C, Wish[]> {
  const out = new Map<C, Wish[]>();
  if (!cards.length) return out;
  const db = getDb();
  const add = (wish: Wish, found: readonly C[]) => {
    for (const c of found) {
      const at = out.get(c);
      if (at) at.push(wish);
      else out.set(c, [wish]);
    }
  };
  // Of those coming, only whoever counts: ./small-groups.
  const coming = counted(vendorId, comingTo(showId));
  const there = metToo ? [] : listedAt(showId).filter((l) => isAtTable(l) && l.intent !== "pc");

  const worded = wantMatcher(cards.filter((c): c is C & { text: string } => c.text !== undefined)), cased = caseMatcher(cards.filter((c) => c.text === undefined));
  const find = (w: WantCriteria): C[] => [...worded(w), ...cased(w)];
  const answered = caseMatcher(there);
  for (const w of activeWantsFor(vendorId, showId)) {
    if (!coming.has(w.user_id)) continue;
    const found = find(w);
    if (found.length && !answered(w).length) add({ way: "want", users: [w.user_id], askers: NOBODY }, found);
  }
  for (const q of askersAt(showId)) {
    const ask = { user_id: 0, query: q.key, form: "any", min_grade: null } as const;
    const found = find(ask);
    if (found.length && !answered(ask).length) add({ way: "ask", users: [], askers: q.askers }, found);
  }

  const inSets = cards.filter((c) => c.set_key);
  const chases = inSets.length && coming.size
    ? (db
        .prepare("SELECT * FROM set_chases WHERE status = 'on' AND set_key IN (SELECT value FROM json_each(?)) AND +user_id IN (SELECT value FROM json_each(?)) ORDER BY id")
        .all(JSON.stringify([...new Set(inSets.map((c) => c.set_key))]), JSON.stringify([...coming])) as SetChase[])
    : [];
  if (chases.length) {
    const bySlot = group(inSets, slotKey), thereBySlot = group(there.filter((c) => c.set_key), slotKey);
    for (const set of builtSetsOf(chases)) {
      const fills = (c: Pick<Listed, "owner_id" | "variant" | "total">) =>
        c.owner_id !== set.user_id && fitsPrinting(c.variant, set.printing) && (c.total === null || set.total === null || c.total === set.total);
      for (const slot of set.missing) {
        const key = slotKey({ set_key: set.key, slot });
        const found = bySlot.get(key)?.filter(fills);
        if (found?.length && !thereBySlot.get(key)?.some(fills)) add({ way: "set", users: [set.user_id], askers: NOBODY }, found);
      }
    }
  }

  const requests = kept(
    `SELECT x.user_id AS user_id, c.name AS name, c.set_name AS set_name, c.card_number AS card_number, c.variant AS variant
     FROM ${atShow("bring_requests")} JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id = ? AND x.user_id <> ? AND x.status IN ('waiting','staying') ORDER BY x.id`,
    showId, vendorId,
  ) as (Pick<DemandCard, "name" | "set_name" | "card_number" | "variant"> & { user_id: number })[];
  const known = counted(vendorId, requests.map((r) => r.user_id));
  if (known.size) {
    const byCard = group(cards, sameCardKey), covered = new Set(there.map(sameCardKey));
    for (const r of requests) {
      if (!known.has(r.user_id)) continue;
      const key = sameCardKey(r);
      if (!covered.has(key)) add({ way: "bring", users: [r.user_id], askers: NOBODY }, (byCard.get(key) ?? []).filter((c) => c.owner_id !== r.user_id));
    }
  }
  return out;
}

export interface Pull {
  /** Different people, as far as can be known: never more than there are. */
  people: number;
  score: number;
  /** The ways at least MIN_PEOPLE of them want it, strongest first. No count per way: taking one from the other could leave one person. */
  ways: DemandWay[];
}
/** What some wishes add up to, or null while fewer than MIN_PEOPLE people are behind them. */
export function pullOf(wishes: readonly Wish[]): Pull | null {
  const best = new Map<number, number>();
  const askers = new Set<string>();
  const by = new Map<DemandWay, Set<number>>();
  for (const w of wishes) {
    for (const a of w.askers) askers.add(a);
    for (const u of w.users) {
      best.set(u, Math.max(best.get(u) ?? 0, WEIGHT[w.way]));
      by.set(w.way, (by.get(w.way) ?? new Set()).add(u));
    }
  }
  const people = Math.max(best.size, askers.size);
  if (people < MIN_PEOPLE) return null;
  const known = [...best.values()].reduce((n, x) => n + x, 0);
  return {
    people, score: Math.max(known, askers.size * WEIGHT.ask),
    ways: (Object.keys(WEIGHT) as DemandWay[]).filter((way) => (way === "ask" ? askers.size : by.get(way)?.size ?? 0) >= MIN_PEOPLE),
  };
}

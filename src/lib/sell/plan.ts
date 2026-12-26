// The round somebody walks with cards to sell, as the page and the phone draw it. Made on the server (src/lib/data/selling.ts); a phone
// without signal keeps the last one and crosses off on it.
import { backWords, isNotToday } from "@/lib/away";
import type { CrowdLevel } from "@/lib/crowd";
import type { FloorMap } from "@/lib/floormap";
import type { PriceSource } from "@/lib/pricing/types";
import type { Cell } from "@/lib/route";
import type { Card } from "@/lib/types";
import type { Why } from "./match";

export type SellFace = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url">;
export interface SellCard {
  key: string;
  /** null: a line they wrote, not a card in My cards. */
  face: SellFace | null;
  name: string;
  count: number;
  value: { cents: number; source: PriceSource } | null;
}
export type AskState = "" | "asked" | "yes" | "no";
export interface SellTable {
  id: number;
  vendor: string;
  booth: string;
  why: Why;
  /** What they say, or what their case shows. */
  reason: string;
  /** In their own words, when they wrote any. */
  quote: string;
  /** When they buy, and what that means now. */
  timing: string;
  away: { about: string; until: number } | null;
  cards: string[];
  also: string[];
  /** Those of both that their own words name (asksFor). Left out: a copy on the phone from before this was said. */
  named?: string[];
  ask: AskState;
  steps: string[];
  path: Cell[];
  onMap: boolean;
  /** They have cards in their case that they would trade. Left out: a copy on the phone from before this was said. */
  trades?: boolean;
  /** They were done with this table, and all it is here for came on the list after that. */
  again?: true;
}
export interface Sold { at: number; names: string[]; /** Copies. */ count: number }
export interface SellPlan {
  v: 1;
  showId: number;
  slug: string;
  showName: string;
  phase: "upcoming" | "live" | "past";
  cards: Record<string, SellCard>;
  tables: SellTable[];
  /** Not on the round, and they might want some of it too. `want`: as stopSays has it. Left out: none, or an old copy on the phone. */
  others?: { id: number; vendor: string; booth: string; want: string }[];
  /** Tables they are done with. `how`: they were there with all of it, or skipped it. Left out: nobody knows, or both. */
  done: { id: number; vendor: string; booth: string; how?: "been" | "skip" }[];
  /** Somebody would look, but not enough of them for a stop. */
  loose: { key: string; vendor: string; booth: string }[];
  /** Nobody here seems to buy these: they can stay in the bag. */
  bag: { key: string; why: string }[];
  /** Nothing says what these are. `years`: Pokémon, but not from when. `sport`: old, and not of which sport. */
  asks?: { key: string; years: boolean; sport?: boolean }[];
  /** On the list, and promised in an agreed trade: on no stop until it is called off. Left out: a copy on the phone from before this was said. */
  promised?: string[];
  sold: Sold[];
  map: FloorMap | null;
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
  crowd: { cells: [number, number][]; level: CrowdLevel }[];
}

/** How much of what goes there first is named by the vendor: nothing more is promised than they said. */
export function wantedAt(t: Pick<SellTable, "why" | "cards" | "also" | "named">): "all" | "some" | "none" {
  const shown = t.cards.length ? t.cards : t.also, n = shown.filter((k) => t.named?.includes(k)).length;
  return t.why === "deals" || !n ? "none" : n === shown.length ? "all" : "some";
}
/** The cards of one table by what the vendor said. `wanted`: asked for, and theirs to see first. `look`: the others that go there first.
 *  `wantedToo` and `rest`: the same two of what goes to another table before. Null: they said nothing, or an old copy does not know. */
export function pilesOf(t: Pick<SellTable, "why" | "cards" | "also" | "named">): { wanted: string[]; look: string[]; wantedToo: string[]; rest: string[] } | null {
  if (t.why === "deals" || !t.named) return null;
  const asked = (k: string) => t.named!.includes(k), not = (k: string) => !asked(k), shown = t.cards.length ? t.cards : t.also, later = t.cards.length ? t.also : [];
  return { wanted: shown.filter(asked), look: shown.filter(not), wantedToo: later.filter(asked), rest: later.filter(not) };
}
/** Every card of a table, what they asked for on top. */
export function wantedFirst(t: Pick<SellTable, "cards" | "also" | "named">): string[] {
  const all = [...t.cards, ...t.also], asked = (k: string) => Boolean(t.named?.includes(k));
  return [...all.filter(asked), ...all.filter((k) => !asked(k))];
}
/** What is ticked before anybody touches it, for "Ask them first" and on the screen for the table: only what they asked for in their own words. */
export function askedFor(t: Pick<SellTable, "why" | "cards" | "also" | "named">): string[] {
  const p = pilesOf(t);
  return p ? [...p.wanted, ...p.wantedToo] : [];
}
/** What somebody with cards to trade wants to know of a stop before they walk there. `later`: others come before it. */
export function stopSays(t: Pick<SellTable, "why" | "trades" | "away" | "cards" | "also" | "named">, later: boolean): { want: string; trade: string; back: string } {
  const wanted = wantedAt(t), many = (t.cards.length ? t.cards : t.also).length > 1, back = t.away && !isNotToday(t.away) ? backWords(t.away.about) : "";
  return {
    want: t.why === "deals" ? `Maybe: they have not said if they want ${many ? "these" : "this"}.` : wanted === "all" ? `They want ${many ? "these" : "this"}.` : wanted === "some" ? "They want some of these, and will have a look at the others." : "They will have a look.",
    trade: t.trades === undefined ? "" : t.trades ? "They take trades." : "No card in their case is marked for trade.",
    back: back && later ? `${back}, so later.` : "",
  };
}

/** What a tap on the round says. Each can arrive twice, late, or out of turn, and does its work once. */
export type SellOp =
  /** `keys`: all that was on the list then. A card that came later was not shown. `skip`: nothing was. */
  | { op: "been"; table: number; keys?: string[]; skip?: true }
  | { op: "back"; table: number }
  /** `at` is the sale's own name, in ms: "undo" says it again. `n`: how many of the copies. */
  | { op: "sold"; at: number; things: { key: string; n: number }[] }
  | { op: "undo"; at: number }
  /** They cleared the money of the day: what was sold until then can no longer be undone. */
  | { op: "forget"; at: number };
export const MAX_OPS = 40;
const MAX_KEYS = 500, KEY = /^[cl]\d{1,12}$/;
/** On top at the table. The rest is there when they ask for more. */
export const ON_TOP = 6;
/** Of one person's cards, in a question sent ahead to a table. */
export const MAX_AHEAD = 12;

export function cleanOps(v: unknown): SellOp[] {
  if (!Array.isArray(v)) return [];
  const num = (x: unknown) => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
  return (v as Record<string, unknown>[]).slice(0, MAX_OPS).flatMap((o): SellOp[] => {
    if (!o || typeof o !== "object") return [];
    if (o.op === "back" && num(o.table)) return [{ op: "back", table: o.table as number }];
    if (o.op === "been" && num(o.table)) return [{ op: "been", table: o.table as number, ...(Array.isArray(o.keys) && { keys: (o.keys as unknown[]).filter((k): k is string => typeof k === "string" && KEY.test(k)).slice(0, MAX_KEYS) }), ...(o.skip === true && { skip: true as const }) }];
    if ((o.op === "undo" || o.op === "forget") && num(o.at)) return [{ op: o.op, at: o.at as number }];
    if (o.op !== "sold" || !num(o.at) || !Array.isArray(o.things)) return [];
    const things = (o.things as Record<string, unknown>[]).slice(0, 400).filter((t) => t && typeof t.key === "string" && KEY.test(t.key) && num(t.n)).map((t) => ({ key: t.key as string, n: t.n as number }));
    return things.length ? [{ op: "sold", at: o.at as number, things }] : [];
  });
}

/** The round after these taps, as far as a phone can tell without asking. Nothing is matched again: that waits for the server. */
export function applyOps(plan: SellPlan, ops: readonly SellOp[]): SellPlan {
  let p = plan;
  for (const o of ops) {
    if (o.op === "been") {
      const t = p.tables.find((x) => x.id === o.table);
      if (t) p = { ...p, tables: p.tables.filter((x) => x !== t), done: [...p.done, { id: t.id, vendor: t.vendor, booth: t.booth, ...(o.skip ? !t.again && { how: "skip" as const } : !t.again && o.keys && { how: "been" as const }) }] };
    } else if (o.op === "back") {
      const t = plan.tables.find((x) => x.id === o.table);
      p = { ...p, done: p.done.filter((d) => d.id !== o.table), tables: t && !p.tables.some((x) => x.id === t.id) ? [t, ...p.tables] : p.tables };
    } else if (o.op === "forget") p = { ...p, sold: p.sold.filter((s) => s.at > o.at) };
    else if (o.op === "sold") {
      if (p.sold.some((s) => s.at === o.at)) continue;
      const some = o.things.filter((t) => p.cards[t.key]).map((t) => ({ ...t, n: Math.min(t.n, p.cards[t.key].count) }));
      if (!some.length) continue;
      const cards = { ...p.cards };
      for (const t of some) {
        const left = cards[t.key].count - t.n;
        if (left > 0) cards[t.key] = { ...cards[t.key], count: left };
        else delete cards[t.key];
      }
      p = { ...p, cards, sold: [{ at: o.at, names: some.map((t) => p.cards[t.key].name), count: some.reduce((n, t) => n + t.n, 0) }, ...p.sold] };
    }
  }
  // Undone sales are left out before, not turned back.
  const has = (k: string) => k in p.cards;
  return {
    ...p, ...(p.others && !Object.keys(p.cards).length && { others: [] }), tables: p.tables.map((t) => ({ ...t, cards: t.cards.filter(has), also: t.also.filter(has) })).filter((t) => t.cards.length + t.also.length > 0),
    loose: p.loose.filter((x) => has(x.key)), bag: p.bag.filter((x) => has(x.key)), ...(p.asks && { asks: p.asks.filter((x) => has(x.key)) }),
  };
}
/** A sale and its undo that are both still waiting cancel out: nothing has to be sent. */
export function addOp(waiting: readonly SellOp[], op: SellOp): SellOp[] {
  if (op.op === "undo" && waiting.some((o) => o.op === "sold" && o.at === op.at)) return waiting.filter((o) => !(o.op === "sold" && o.at === op.at));
  if (op.op === "been" || op.op === "back") return [...waiting.filter((o) => !((o.op === "been" || o.op === "back") && o.table === op.table)), op];
  if (op.op === "sold" && waiting.some((o) => o.op === "sold" && o.at === op.at)) return [...waiting];
  return [...waiting, op];
}

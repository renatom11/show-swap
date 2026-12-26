// Who at a show would want which of somebody's cards, and the few tables worth walking to with them. Pure.
//
// Two things are never mixed: what a vendor says they buy, and what their case shows they deal in. A vendor who has said it is taken at
// their word: nothing else is sent to their table. For the others their case is the only thing to go by, and the page says so.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { whoOf } from "@/lib/taste/traits";
import { asksForKind } from "./asked";
import { clausesOf } from "./clauses";
import { kindFits, kindLabel, nameFor, thingOfLine, type Buying, type Thing } from "./kinds";
import { kindsIn, leavesOut, limitsOf } from "./limits";

export interface Dealer {
  /** Their place at this show (show_vendors). */
  id: number;
  name: string;
  booth: string;
  /** null: they have not said. */
  says: Buying | null;
  /** They said "not today" for this day. */
  full: boolean;
  /** Everything in their case, today's sales included. */
  total: number;
  slabs: number;
  /** Cards in their case that they would trade. */
  trades?: number;
  /** Per kind, per `${kind}/${era}`, per set. */
  kinds: ReadonlyMap<string, number>;
  eras: ReadonlyMap<string, number>;
  sets: ReadonlyMap<string, number>;
  /** Things that are on their own want list, which visitors may know about. */
  wants?: ReadonlySet<string>;
}
export type Why = "says" | "wants" | "deals";
export interface Fit { f: number; why: Why; /** Only when no other table would look at it: they are there for piles, and this is a card. */ last?: true }

/** Fewer cards of a kind than this in a case say nothing about what somebody deals in. */
const LEAST_OF_KIND = 4;
/** How likely this table wants this thing, from 0 (no reason to think so) to about 1.4. */
export function fitOf(d: Dealer, t: Thing): Fit | null {
  if (d.wants?.has(t.key)) return { f: 1.4, why: "wants" };
  if (!t.kinds.length || !d.total) return d.says ? said(d.says, t, 0) : null;
  // The kind they have most of: a football card from 1957 is football and vintage.
  const n = Math.max(...t.kinds.map((k) => (k === "pokemon" ? [...d.kinds].reduce((sum, [x, m]) => (x.startsWith("pokemon") && x !== "pokemon:jp" ? sum + m : sum), 0) : d.kinds.get(k) ?? 0)));
  const share = n / d.total;
  if (d.says) return said(d.says, t, share);
  if (n < LEAST_OF_KIND || (share < 0.1 && n < 25)) return null;
  const era = t.era ? Math.max(...t.kinds.map((k) => d.eras.get(`${k}/${t.era}`) ?? 0)) : n;
  // Their Pokemon is all from other years.
  if (t.era && era === 0) return null;
  let f = 0.2 + 0.32 * Math.min(1, share) + 0.1 * Math.min(1, era / 25) + 0.13 * Math.min(1, (t.set ? d.sets.get(t.set) ?? 0 : 0) / 5);
  const slabs = d.slabs / d.total;
  if (t.sealed) f *= 0.7;
  else if (!t.slab && slabs > 0.95) return null;
  else if (t.slab && d.slabs === 0) f *= 0.6;
  // A pile of commons is for whoever has long boxes, not for a case of forty cards.
  if (t.bulk) { if (d.total < 80 || slabs > 0.4) return null; f *= 0.8; }
  return { f, why: "deals" };
}
/** `share`: how much of their case is of this kind. Of two who say the same, it goes to the one who deals in little else. */
function said(b: Buying, t: Thing, share: number): Fit | null {
  if (t.sealed ? !b.sealed : t.slab ? b.form === "raw" : b.form === "slab") return null;
  if (t.bulk && !b.bulk) return null;
  const kind = kindFits(b.kinds, t), named = nameFor(b, t) !== undefined;
  // Bulk or sealed and nothing more said: any of it.
  const anything = !b.kinds.length && !b.names.length && (t.bulk || t.sealed);
  if (!(kind || named || anything)) return null;
  const words = limitsOf(b.line), last = words.pile && b.bulk && !t.bulk && !t.sealed;
  if (leavesOut(words, t, named, b.kinds.includes("sport:old"))) return null;
  const near = !named && leavesOut(words, t);
  return { f: (named ? 1.15 : near ? 0.5 : 0.95) + 0.2 * Math.min(1, share), why: "says", ...(last && { last }) };
}

/** "WOTC holos", "Evolving Skies": the years or the set they name. "e-Reader" and "Neo" are part of an era, and not the whole of it. */
function inTheirYears(part: string, of: Thing, t: Thing): boolean {
  if (!of.era || of.era !== t.era || !of.kinds.some((k) => k.startsWith("pokemon") && t.kinds.includes(k))) return false;
  if (of.set) return of.set === t.set;
  const some = /\b(base set|neo|e card|e reader)\b/.exec(norm(part))?.[1];
  return !some || new RegExp(some.startsWith("e ") ? "\\b(expedition|aquapolis|skyridge)\\b" : `\\b${some}\\b`).test(norm(t.setName));
}
/**
 * Whether their words name this very thing: the card, the player or the kind. "Football" was tapped, and the sentence is "Lions and Tigers
 * first. Anybody else, I will look": a Lion is named, a Bengal is not. Without a sentence, what they tapped is all they said.
 */
export function asksFor(d: Pick<Dealer, "says" | "wants">, t: Thing): boolean {
  if (d.wants?.has(t.key)) return true;
  const b = d.says;
  if (!b) return false;
  // Umbreon of 2001 at a table for new Pokemon: worth showing, but not what they asked for.
  if (nameFor(b, t) !== undefined && (!b.kinds.length || !t.kinds.length || kindFits(b.kinds, t) || (isSport(t.kinds[0]) && b.kinds.some((k) => k !== "sport:old")))) return true;
  // Another ten years than the ones they wrote: they will have a look.
  const words = limitsOf(b.line);
  // "Detroit baseball", and nobody knows where this one played.
  if (leavesOut(words, t) || (words.town && !t.towns.length)) return false;
  if (!norm(b.line)) return kindFits(b.kinds, t) || (!b.kinds.length && !b.names.length);
  if (asksForKind(b, t)) return true;
  const who = t.key.startsWith("c") ? (whoOf(t.name, isSport(t.kinds[0] ?? ""))?.key ?? "").split(" ").filter((w) => w.length > 3) : [];
  return clausesOf(b.line).wants.some((part) => {
    const words = new Set(norm(part).split(" ")), of = thingOfLine("", part);
    return who.some((w) => words.has(w)) || of.towns.some((x) => t.towns.includes(x) && t.kinds.some((k) => of.kinds.includes(k))) || inTheirYears(part, of, t)
      || (of.kinds.some((k) => k.startsWith("pokemon")) && of.era ? [] : kindsIn(part)).some((k) => t.kinds.includes(k) || (k === "pokemon" && t.kinds.some((x) => x.startsWith("pokemon")))) || (t.bulk && b.bulk && words.has("bulk")) || (t.sealed && b.sealed && words.has("sealed"));
  });
}

export interface Stop {
  id: number;
  /** For this table first, best first. */
  cards: string[];
  /** Another table on the round has first call on these: worth showing here if they are still in the box. */
  also: string[];
  why: Why;
}
export interface Choice {
  stops: Stop[];
  /** Somebody would look at these, but not enough of them to send anyone across a hall. Key -> the best table for it. */
  loose: { key: string; id: number }[];
  /** Nobody here seems to buy these. `full`: this table would, on another day. */
  none: { key: string; full: number | null }[];
  /** With `keep`: every other table that might want some of these and is not named in `loose`, those who ask for it first. */
  others?: { id: number; keys: string[] }[];
}
/** What must not go when somebody writes one more line. */
export interface Keep {
  /** Their own words name this thing: "They want this" (asksFor). */
  wants: (d: Dealer, t: Thing) => boolean;
  /** Tables that were asked ahead. `no`: they said not today, so nothing counts on them. */
  asked: ReadonlySet<number>;
  no: ReadonlySet<number>;
}
export const MAX_STOPS = 6;
/** What a stop has to add before it is worth walking to: about one good card that somebody else would hardly look at. */
const WORTH = 0.85;
/** With few cards, two or three people who look are better than one. */
const FEW = 3, MANY = 20;

/** One valuable card is worth a stop of its own. Ten commons are not. */
export function weightOf(t: Thing): number {
  const value = t.cents === null ? 1.25 : 1 + 0.35 * Math.log10(1 + t.cents / 100);
  return (t.key.startsWith("l") ? 2.5 : 1) * (t.bulk ? (t.key.startsWith("l") ? 0.8 : 0.3) : value) * (1 + 0.2 * Math.log2(t.count));
}

/**
 * `fit`: how well a table and a thing go together, for a caller that counts in coarser steps (src/lib/found).
 * `keep`: the sum of all cards alone would change one table for another that is as good for the sum, though this one asked for a line, was
 * asked already, or is the only one for it. So the round is made line by line, in the order they were written: what such a table has, it keeps.
 */
export function chooseTables(things: readonly Thing[], dealers: readonly Dealer[], most = MAX_STOPS, fit: typeof fitOf = fitOf, keep?: Keep): Choice {
  const open = dealers.filter((d) => !d.full);
  const fits = new Map(open.map((d) => [d.id, things.map((t) => fit(d, t))]));
  // A table that is there for piles is not where a single card goes while somebody else would look at it.
  things.forEach((_, i) => { if (open.some((d) => fits.get(d.id)![i] && !fits.get(d.id)![i]!.last)) for (const d of open) if (fits.get(d.id)![i]?.last) fits.get(d.id)![i] = null; });
  const w = things.map(weightOf), f = (id: number, i: number) => fits.get(id)![i]?.f ?? 0;
  const dealer = new Map(open.map((d) => [d.id, d])), lines = things.flatMap((t, i) => (t.key.startsWith("l") ? [i] : [])), said = new Map<string, boolean>();
  const once = (key: string, of: () => boolean) => { const had = said.get(key) ?? of(); said.set(key, had); return had; };
  const wants = (id: number, i: number) => f(id, i) > 0 && once(`${id} ${i}`, () => keep!.wants(dealer.get(id)!, things[i]));
  /** The kinds a line names, one by one: "baseball and football" needs a table for each. */
  const parts = keep ? lines.flatMap((i) => { const k = things[i].kinds.filter((x) => x !== "sport:old"); return (k.length > 1 ? k : [""]).map((kind) => ({ i, kind })); }) : [];
  const takes = (id: number, { i, kind }: { i: number; kind: string }) => f(id, i) > 0 && (!kind || once(`${id} ${i} ${kind}`, () => fit(dealer.get(id)!, { ...things[i], kinds: things[i].kinds.filter((x) => x === kind || x === "sport:old") }) !== null));
  /** Of a round for the first `n`: the tables that stay when there is one more. */
  const staying = (ids: readonly number[], n: number) => {
    const only = new Set(parts.filter((p) => p.i < n).flatMap((p) => { const at = ids.filter((id) => takes(id, p)); return at.length === 1 ? at : []; }));
    return ids.filter((id) => only.has(id) || things.some((_, i) => i < n && wants(id, i)));
  };
  let chosen: number[] = [];
  if (keep) {
    const fitting = open.filter((d) => fits.get(d.id)!.some(Boolean)).map((d) => d.id), asked = fitting.filter((id) => keep.asked.has(id) && !keep.no.has(id)), cards = things.length - lines.length;
    // The cards at once, then each line. `things` has the lines last (thingsOn in src/lib/data/selling.ts).
    for (let n = cards || 1; n <= things.length; n++) chosen = round(things.slice(0, n), [...new Set([...asked, ...staying(chosen, n - 1)])]);
    chosen.push(...fitting.filter((id) => keep.no.has(id) && !chosen.includes(id)));
  } else chosen = round(things, []);

  function round(things: readonly Thing[], must: readonly number[]): number[] {
    const best = things.map(() => 0);
    const gain = (id: number) => things.reduce((sum, _, i) => sum + w[i] * Math.max(0, f(id, i) - best[i]), 0);
    // The table that adds the most, again and again, until the next one is not worth the walk.
    const chosen: number[] = [];
    const add = (id: number) => { chosen.push(id); things.forEach((_, i) => { best[i] = Math.max(best[i], f(id, i)); }); };
    must.forEach(add);
    const top = (score: (id: number) => number) => open.filter((d) => !chosen.includes(d.id) && !keep?.no.has(d.id)).map((d) => ({ id: d.id, s: score(d.id) })).sort((a, b) => b.s - a.s || a.id - b.id)[0];
    while (chosen.length < most) {
      const next = top(gain);
      if (!next || next.s <= (chosen.length ? WORTH : 0)) break;
      add(next.id);
    }
    // A table that does a bit of everything is found first, and may be worse than two that do one thing: one table goes, or is changed for
    // another, for as long as that makes the round better.
    const worth = (ids: readonly number[]) => things.reduce((sum, _, i) => sum + w[i] * Math.max(0, ...ids.map((id) => f(id, i))), 0) - WORTH * ids.length;
    const some = open.filter((d) => !keep?.no.has(d.id) && things.some((_, i) => f(d.id, i))).map((d) => d.id);
    for (let round = 0, now = worth(chosen); round < 12 && chosen.length > 1; round++) {
      let better: number[] | null = null;
      const others = some.filter((id) => !chosen.includes(id));
      const tries = [...chosen.filter((x) => !must.includes(x)).flatMap((out) => { const rest = chosen.filter((x) => x !== out); return [rest, ...others.map((id) => [...rest, id])]; }), ...(chosen.length < most ? others.map((id) => [...chosen, id]) : [])];
      for (const t of tries) { const s = worth(t); if (s > now + 0.01) { now = s; better = t; } }
      if (!better) break;
      chosen.splice(0, chosen.length, ...better);
    }
    // A second and a third opinion.
    const look = (id: number) => things.reduce((sum, _, i) => sum + w[i] * f(id, i), 0);
    const most1 = Math.max(0, ...chosen.map(look));
    while (chosen.length && chosen.length < Math.min(things.length >= MANY ? FEW + 1 : FEW, most)) {
      // First whoever asks for a line, or takes what nobody on the round takes yet.
      const bare = parts.filter((p) => p.i < things.length && !chosen.some((id) => takes(id, p)));
      const next = top((id) => { const s = look(id); return s < 0.3 || s < 0.3 * most1 ? 0 : s + (keep && (bare.some((p) => takes(id, p)) || lines.some((i) => i < things.length && wants(id, i))) ? 1e6 : 0); });
      if (!next?.s) break;
      chosen.push(next.id);
    }
    // Tables that stay leave no room for a line that came later: it has its own, also when that is one more than usual.
    if (keep) for (const i of lines) if (i < things.length && !chosen.some((id) => f(id, i) > 0)) { const next = top((id) => f(id, i) + (wants(id, i) ? 2 : 0)); if (next?.s) chosen.push(next.id); }
    return chosen;
  }
  const stops = new Map(chosen.map((id): [number, Stop & { own: Fit[] }] => [id, { id, cards: [], also: [], why: "deals", own: [] }]));
  const loose: Choice["loose"] = [], none: Choice["none"] = [];
  const order = things.map((_, i) => i).sort((a, b) => w[b] - w[a] || a - b);
  for (const i of order) {
    const { key } = things[i];
    const at = chosen.filter((id) => f(id, i) > 0).sort((a, b) => Number(keep?.no.has(a) ?? 0) - Number(keep?.no.has(b) ?? 0) || (keep && things[i].key.startsWith("l") ? Number(wants(b, i)) - Number(wants(a, i)) : 0) || f(b, i) - f(a, i) || chosen.indexOf(a) - chosen.indexOf(b));
    if (at.length) {
      stops.get(at[0])!.cards.push(key);
      stops.get(at[0])!.own.push(fits.get(at[0])![i]!);
      for (const id of at.slice(1)) stops.get(id)!.also.push(key);
      continue;
    }
    const other = open.map((d) => d.id).filter((id) => f(id, i) > 0).sort((a, b) => f(b, i) - f(a, i))[0];
    if (other !== undefined) loose.push({ key, id: other });
    else none.push({ key, full: dealers.find((d) => d.full && fit(d, things[i]))?.id ?? null });
  }
  return {
    stops: [...stops.values()].map(({ own, ...s }) => {
      const whys = own.length ? own.map((x) => x.why) : s.also.map((k) => fits.get(s.id)![things.findIndex((t) => t.key === k)]!.why);
      // Best fit first, then what it is worth looking at.
      const rank = new Map(things.map((t, i) => [t.key, f(s.id, i) * w[i]]));
      return { ...s, cards: s.cards.sort((a, b) => rank.get(b)! - rank.get(a)!), why: whys.includes("wants") ? "wants" as const : whys.includes("says") ? "says" as const : "deals" as const };
    }).filter((s) => s.cards.length + s.also.length > 0),
    loose, none, ...(keep && { others: others() }),
  };
  function others(): NonNullable<Choice["others"]> {
    const here = new Set([...chosen, ...loose.map((x) => x.id)]);
    return open.filter((d) => !here.has(d.id)).flatMap((d) => {
      const at = order.filter((i) => f(d.id, i) > 0);
      return at.length ? [{ id: d.id, keys: at.map((i) => things[i].key), s: at.reduce((sum, i) => sum + w[i] * f(d.id, i), 0) + (at.some((i) => wants(d.id, i)) ? 1e6 : 0) }] : [];
    }).sort((a, b) => b.s - a.s || a.id - b.id).map(({ id, keys }) => ({ id, keys }));
  }
}

/** What their case says about these things: "220 of the 251 cards in their case are Pokémon, 1999 to 2003". */
export function dealsLine(d: Dealer, things: readonly Thing[]): string {
  const tally = new Map<string, number>();
  for (const t of things) for (const k of t.kinds) tally.set(k, (tally.get(k) ?? 0) + 1);
  const kinds = [...tally].filter(([k]) => d.kinds.has(k)).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2);
  if (!kinds.length) return `They have ${d.total} cards in their case`;
  const n = (k: string) => d.kinds.get(k)!;
  const cards = `${d.total} card${d.total === 1 ? "" : "s"} in their case`;
  return n(kinds[0]) === d.total ? `All ${cards} are ${kindLabel(kinds[0])}` : `Of the ${cards}, ${kinds.map((k) => `${n(k)} are ${kindLabel(k)}`).join(" and ")}`;
}

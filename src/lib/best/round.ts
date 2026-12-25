// The short round past the copies of one card, for the live page and for the copy of the show on the phone. Pure: the same planner as the
// walk, given only these tables, so the answer is there without signal too.
import type { CrowdLevel } from "@/lib/crowd";
import { boothIndex, isNoBooth, matchBooths, type FloorMap } from "@/lib/floormap";
import type { PocketCard, PocketMine, PocketShow } from "@/lib/pocket/format";
import { planRoute, type Cell } from "@/lib/route";
import { stepsFrom } from "@/lib/route/steps";
import { waysFrom, type Way } from "@/lib/route/say";
import type { Card, CardLocation, Intent, ShowCardStatus } from "@/lib/types";
import { isDone, isLooked, type Look, type Looks } from "./look";
import { kindOf, printingOf, relation, type Kind } from "./printing";

export type CopyFace = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url">;
export interface BestCopy extends CopyFace {
  id: number;
  vendorId: number;
  vendor: string;
  booth: string;
  location: CardLocation;
  status: ShowCardStatus;
  intent: Intent;
  /** How many they have. Null: the copy on the phone does not know. */
  quantity: number | null;
  /** More than one, and the vendor does not say how many. `quantity` is 2 then. */
  more?: true;
  /** It goes together with others: it cannot be had alone. */
  lot: { size: number; href: string } | null;
  /** This person's own hold on it. */
  hold: "" | "asked" | "held";
  away: { about: string; until: number; minute: number } | null;
  /** No longer in the case: only their remark is left. */
  left?: true;
}
export interface OtherPrinting { id: number; what: string; vendor: string; booth: string }
export interface BestRound {
  showId: number;
  slug: string;
  /** The card the round was opened from. */
  id: number;
  kind: Kind;
  /** Of the card in this printing, raw or in a slab. Kept with every remark. */
  key: string;
  title: string;
  line: string;
  copies: BestCopy[];
  others: OtherPrinting[];
  /** The same card the other way: slabs when this is about raw ones. */
  otherKind: { id: number; count: number } | null;
  map: FloorMap | null;
  /** A booth on the map, or null for the entrance. */
  here: string | null;
  /** Minutes after midnight at the show. Null: not on right now. */
  now: number | null;
  crowd: { slot: number; costs: Record<number, number[]>; areas: { cells: [number, number][]; level: CrowdLevel }[] } | null;
  live: boolean;
  /** Booths on their walk, and which of these copies are on it already. Null: signed out, or without signal. */
  walk: { booths: number; on: number[] } | null;
}

export const keyOf = (c: Parameters<typeof printingOf>[0]) => { const p = printingOf(c); return p && `${p.key}#${kindOf(c)}`; };
export const isGone = (c: Pick<BestCopy, "status">) => c.status === "sold" || c.status === "traded";
/** Still to be had, at a table in this hall. */
export const isHere = (c: Pick<BestCopy, "status" | "location" | "left">) => !c.left && !isGone(c) && c.location !== "off_site";

/** The copies that matter to this person: the ones here, and the ones they have held, whatever became of those. */
export function copiesFor(round: BestRound, looks: Looks): BestCopy[] {
  const known = new Set(round.copies.map((c) => c.id));
  const left = Object.entries(looks).flatMap(([id, l]): BestCopy[] => {
    if (known.has(Number(id)) || l.key !== round.key || !isLooked(l) || !round.copies.length) return [];
    return [{ ...round.copies[0], image_url: "", condition: "", id: Number(id), vendorId: -Number(id), vendor: l.vendor, booth: l.booth, status: "available", location: "off_site", quantity: null, more: undefined, lot: null, hold: "", away: null, left: true }];
  });
  return [...round.copies.filter((c) => isHere(c) || isLooked(looks[c.id])), ...left];
}

/** "B07", or "B07, copy 2" when one table has several: what a copy is called. */
export function names(copies: readonly BestCopy[]): Map<number, string> {
  const at = (c: BestCopy) => (isNoBooth(c.booth) ? c.vendor : c.booth.trim());
  const seen = new Map<string, number>();
  const many = new Set(copies.map(at).filter((b, i, all) => all.indexOf(b) !== i));
  return new Map([...copies].sort((a, b) => a.id - b.id).map((c) => {
    const n = (seen.get(at(c)) ?? 0) + 1;
    seen.set(at(c), n);
    return [c.id, many.has(at(c)) ? `${at(c)}, copy ${n}` : at(c)];
  }));
}

/** A look this old says little about where somebody stands now. */
const STANDING_MS = 45 * 60_000;
/** The booth they last held a copy at, when that was not long ago. */
export function standing(round: BestRound, looks: Looks, now: number): string | null {
  const last = Object.values(looks).filter((l: Look) => isDone(l) && l.booth && now - l.at < STANDING_MS).sort((a, b) => b.at - a.at)[0];
  return (last && round.map && labels(round.map, last.booth)[0]) || round.here;
}
const indexes = new WeakMap<FloorMap, ReturnType<typeof boothIndex>>();
export function labels(map: FloorMap, booth: string): string[] {
  let index = indexes.get(map);
  if (!index) indexes.set(map, (index = boothIndex(map.booths.map((b) => b.label))));
  return matchBooths(booth, index);
}

export interface Stop { vendorId: number; copies: BestCopy[]; booth: string; path: Cell[]; steps: string[]; onMap: boolean }
export interface Plan { stops: Stop[]; start: ReturnType<typeof planRoute>["start"]; /** Another order than the shortest, because of a full aisle. */ round: boolean }
/** The tables still to go to, in walking order. `later`: put off, in that order. `first`: they are on their way there. */
export function planStops(round: BestRound, looks: Looks, from: string | null, later: readonly number[], first: number | null): Plan {
  const by = new Map<number, BestCopy[]>();
  for (const c of round.copies) if (isHere(c) && !isDone(looks[c.id])) by.set(c.vendorId, [...(by.get(c.vendorId) ?? []), c]);
  const tables = [...by].map(([vendorId, copies]) => ({ vendorId, copies, booths: round.map ? labels(round.map, copies[0].booth) : [] }));
  const plan = round.map && tables.length > 0 ? planRoute({
    map: round.map, here: from, now: round.now, last: later, first: first !== null && !later.includes(first) ? first : null,
    stops: tables.map((t) => ({ id: t.vendorId, booths: t.booths, back: t.copies[0].away?.minute ?? null })),
    crowd: round.crowd && { slot: round.crowd.slot, costs: new Map(Object.entries(round.crowd.costs).map(([id, c]) => [Number(id), c])) },
  }) : null;
  const legs = new Map(plan?.legs.map((l) => [l.id, l]));
  const order = plan ? [...plan.legs.map((l) => l.id), ...plan.unreachable] : tables.map((t) => t.vendorId);
  return {
    start: plan?.start ?? null, round: plan?.plain != null,
    stops: order.map((id) => {
      const t = tables.find((x) => x.vendorId === id)!, leg = legs.get(id);
      return { vendorId: id, copies: t.copies, booth: leg?.booth ?? t.copies[0].booth, path: leg?.path ?? [], steps: leg?.steps ?? [], onMap: Boolean(leg) };
    }),
  };
}

/** The way back to a copy: a sentence and how far. Null: the map does not say. "here": they are standing there. */
export function wayBack(map: FloorMap | null, from: string | null, booth: string): Way | "here" | null {
  if (!map) return null;
  const to = labels(map, booth);
  if (!to.length) return null;
  if (from && to.includes(from)) return "here";
  if (from) return waysFrom(map, from, [booth], `booth ${from}`)[0];
  const leg = planRoute({ map, here: null, stops: [{ id: 1, booths: to }] }).legs[0];
  return leg ? { say: leg.steps.join(" "), steps: leg.steps, paces: stepsFrom(map, null)(to) } : null;
}

/** "4 copies at this show, at 3 tables". Nothing under two. */
export function countLine(copies: readonly Pick<BestCopy, "vendorId" | "quantity" | "more">[]): string {
  const tables = new Set(copies.map((c) => c.vendorId)).size;
  const known = copies.every((c) => c.quantity !== null);
  const n = copies.reduce((sum, c) => sum + (c.quantity ?? 1), 0);
  if (!known) return tables > 1 ? `${tables} tables here have this card` : copies.length > 1 ? `${copies.length} copies of this card at one table` : "One table here has this card";
  if (n === 1) return "One copy at this show";
  return `${n}${copies.some((c) => c.more) ? " or more" : ""} copies at this show, ${tables > 1 ? `at ${tables} tables` : "all at one table"}`;
}

/** The entry that is most of what a search found, when there are two or more copies of it to compare. Raw before slabs. */
export function mostly<T extends CopyFace & Pick<BestCopy, "location" | "status" | "intent">>(found: readonly T[]): T | null {
  const here = found.filter((c) => isHere(c) && c.intent !== "pc");
  const groups = new Map<string, T[]>();
  for (const c of here) { const k = keyOf(c); if (k) groups.set(k, [...(groups.get(k) ?? []), c]); }
  const top = [...groups.values()].sort((a, b) => b.length - a.length || Number(kindOf(a[0]) === "slab") - Number(kindOf(b[0]) === "slab"))[0];
  return top && top.length > 1 && top.length * 2 >= here.length ? top[0] : null;
}

const face = (c: PocketCard): CopyFace => ({ ...c, image_url: "" });
/** The round from the copy of the show on this phone. Null: that card is not in it, or cannot be compared. */
export function pocketRound(show: PocketShow, mine: PocketMine | null, id: number, titles: { title: (c: CopyFace) => string; line: (c: CopyFace) => string }): BestRound | null {
  const card = show.cards.find((c) => c.show_card_id === id);
  const key = card && keyOf(card);
  if (!card || !key) return null;
  const kind = kindOf(card);
  // Reading every card at a show takes a moment: the same number or the same name first.
  const alike = show.cards.filter((c) => c.name[0]?.toLowerCase() === card.name[0]?.toLowerCase()).flatMap((c) => { const r = relation(card, c); return r ? [{ c, r }] : []; });
  const same = alike.filter((x) => x.r === "same" && x.c.intent !== "pc");
  const holds = new Map(mine?.holds.map((h) => [h.show_card_id, h.confirmed ? "held" as const : "asked" as const]));
  const copies = same.filter((x) => kindOf(x.c) === kind).map(({ c }): BestCopy => ({
    ...face(c), id: c.show_card_id, vendorId: c.show_vendor_id, vendor: c.vendor_name, booth: c.booth, location: c.location, status: c.status, intent: c.intent,
    quantity: null, lot: c.lot ? { size: c.lot, href: `/shows/${show.show.slug}/cards/${c.show_card_id}` } : null, hold: holds.get(c.show_card_id) ?? "", away: null,
  }));
  const otherKind = same.filter((x) => kindOf(x.c) !== kind && isHere(x.c));
  return {
    showId: 0, slug: show.show.slug, id, kind, key, title: titles.title(face(card)), line: titles.line(face(card)), copies,
    others: alike.filter((x) => x.r === "other" && isHere(x.c)).slice(0, MAX_OTHERS).map(({ c }) => ({ id: c.show_card_id, what: otherWords(face(c)), vendor: c.vendor_name, booth: c.booth })),
    otherKind: otherKind.length ? { id: otherKind[0].c.show_card_id, count: otherKind.length } : null,
    map: show.map, here: mine?.start?.kind === "booth" ? mine.start.label : null, now: null, crowd: null, live: true, walk: null,
  };
}
export const MAX_OTHERS = 12;
/** What tells it apart: "Holo 1st Edition, PSA 8". */
export const otherWords = (c: CopyFace) => [c.variant || "Printing not said", [c.grader, c.grade].filter(Boolean).join(" ") || c.condition].filter(Boolean).join(", ");

// The few cards a show page shows to somebody who has not looked for any yet: what the show is about, not what comes first in the alphabet.
import type { CaseEntry } from "@/lib/types";
import { getCaseEntries } from "./case";
import { valuesAt, type MarketValues } from "./market";
import { listedAt } from "./sheets";

/** The dearest cards of a room are no better an advertisement than good ones, and no list of what to steal. */
const ENOUGH_CENTS = 30_000;

/** 0 up to 1, another for each card and day. */
function chance(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

/**
 * Up to `n` cards that are out on a table and for sale, half of them of the kind the show has most of. Names that many tables have
 * and cards worth something come first, each name and each vendor once, and other ones every `day`, so that every table gets a turn.
 */
export function shopWindow(showId: number, day: string, n: number, absent?: ReadonlySet<number>): { entries: CaseEntry[]; values: MarketValues } {
  const cards = listedAt(showId).filter((c) => c.status === "available" && c.location === "on_floor" && c.intent !== "pc" && !absent?.has(c.show_vendor_id));
  const values = cards.length ? valuesAt(showId) : {};
  const tables = new Map<string, Set<number>>(), kinds = new Map<string, number>();
  for (const c of cards) {
    const at = tables.get(c.name);
    if (at) at.add(c.show_vendor_id);
    else tables.set(c.name, new Set([c.show_vendor_id]));
    kinds.set(c.category, (kinds.get(c.category) ?? 0) + 1);
  }
  const good = (c: (typeof cards)[number]) => {
    const cents = Math.min(values[c.card_id]?.cents ?? 0, ENOUGH_CENTS);
    return Math.min(tables.get(c.name)!.size, 6) + Math.log2(1 + cents / 100) + 4 * chance(`${day} ${c.id}`);
  };
  const ranked = cards.map((c) => ({ c, s: good(c) })).sort((a, b) => b.s - a.s || a.c.id - b.c.id).map((x) => x.c);
  const most = [...kinds].sort((a, b) => b[1] - a[1]).map(([kind]) => kind);
  const out: typeof ranked = [], names = new Set<string>(), vendors = new Set<number>();
  const take = (ok: (c: (typeof ranked)[number]) => boolean) => {
    const c = out.length < n ? ranked.find((x) => !names.has(x.name) && ok(x)) : undefined;
    if (!c) return;
    out.push(c);
    names.add(c.name);
    vendors.add(c.show_vendor_id);
  };
  // The kind there is most of, then another one, and so on.
  for (let i = 0; i < n; i++) take((c) => !vendors.has(c.show_vendor_id) && c.category === most[i % 2 ? (i + 1) / 2 : 0]);
  for (let i = 0; i < n; i++) take((c) => !vendors.has(c.show_vendor_id));
  for (let i = 0; i < n; i++) take(() => true);
  return { entries: getCaseEntries(out.map((c) => c.id)), values: Object.fromEntries(out.map((c) => [c.card_id, values[c.card_id] ?? null])) };
}

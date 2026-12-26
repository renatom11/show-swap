// "Dig here": boxes whose cards nobody will ever list, and the people who are missing numbers from the sets on their dividers. A vendor says
// what a box is (one row in dig_boxes, public like what they buy, never a price). Somebody building one of those sets gets the table as a
// stop on their walk (./walk) and a list to dig with. Found is a tick in their own set (./sets); the vendor learns nothing about anybody.
import { cleanDigBox, cleanDigBoxes, boxFits, publicBox, readSays, saysFor, saysPrice, NO_PRICE, MAX_DIG_BOXES, MAX_SAYS, MAX_SAY, type DigBox, type DigSet, type DigTable, type WalkDig } from "@/lib/dig/boxes";
import { layOut } from "@/lib/boxes/layout";
import { getDb, kept } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { compareSlots, slotLabel } from "@/lib/sets/checklist";
import { fitsPrinting, identify, splitKey, type Printing } from "@/lib/sets/identify";
import type { Show } from "@/lib/types";
import { unfitWords } from "./ask-text";
import { boxCards, myBoxes } from "./boxes";
import { createCard } from "./cards";
import { NotFoundError, ValidationError } from "./errors";
import { assertOwnWords } from "./own-line";
import { builtSetsOf, setNames, type BuiltSet, type SetChase } from "./sets";
import { openCases } from "./sheets";
import { assertActive } from "./standing";
import { getRegistration } from "./vendors";
import { nowIso, tx } from "./util";

// ---- What a vendor says ----

const read = (json: string | undefined): DigBox[] => { try { return cleanDigBoxes(JSON.parse(json ?? "[]")); } catch { return []; } };
/** Kept from show to show. */
export const myDigBoxes = (userId: number): DigBox[] => read((getDb().prepare("SELECT boxes FROM dig_boxes WHERE user_id = ?").get(userId) as { boxes: string } | undefined)?.boxes);

function write(userId: number, boxes: readonly DigBox[]): void {
  if (!boxes.length) getDb().prepare("DELETE FROM dig_boxes WHERE user_id = ?").run(userId);
  else getDb().prepare("INSERT INTO dig_boxes (user_id, boxes, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET boxes = excluded.boxes, updated_at = excluded.updated_at").run(userId, JSON.stringify(boxes), nowIso());
}

/** One box, new or changed. `says`: as they typed it, or, for one that is put back, the list as it was; `at`: where it stood then. */
export function saveDigBox(userId: number, input: { key: string; name?: string; kind?: string; says: string | string[]; sort: string; from?: string; lines?: string[]; at?: number }): DigBox {
  assertActive(userId);
  const says = typeof input.says === "string" ? readSays(input.says.slice(0, 2_000)) : input.says.filter(Boolean), long = says.find((s) => s.length > MAX_SAY);
  if (!says.length) throw new ValidationError("Write what stands on the dividers, for example: Evolving Skies, Neo Genesis, 90s basketball");
  if (long) throw new ValidationError(`“${long.slice(0, 30)}…” is long for a divider. Put a comma between two sets.`);
  if (says.length > MAX_SAYS) throw new ValidationError(`That is more than ${MAX_SAYS}. Name the biggest ones, or make a second box.`);
  if ([input.name ?? "", ...says].some(saysPrice)) throw new ValidationError(NO_PRICE);
  if ([input.name ?? "", ...says].some(unfitWords)) throw new ValidationError("Strangers read this. No links, addresses or phone numbers, and no rough words.");
  assertOwnWords(userId, { words: [input.name ?? "", ...says].join(". ") });
  const box = cleanDigBox({ ...input, says });
  if (!box) throw new ValidationError("That box could not be saved. Load the page again.");
  return put(userId, box, input.at);
}
function put(userId: number, box: DigBox, to?: number): DigBox {
  return tx(() => {
    const boxes = myDigBoxes(userId), at = boxes.findIndex((b) => b.key === box.key);
    if (at < 0 && boxes.length >= MAX_DIG_BOXES) throw new ValidationError(`${MAX_DIG_BOXES} boxes is as many as there is room for. Put two of them together.`);
    const next = at < 0 ? boxes.toSpliced(to ?? boxes.length, 0, box) : boxes.map((b, i) => (i === at ? { ...box, from: box.from || b.from, ...((box.lines ?? b.lines) && { lines: box.lines ?? b.lines }) } : b));
    if (JSON.stringify(next) !== JSON.stringify(boxes)) write(userId, next);
    return box;
  });
}
export function dropDigBox(userId: number, key: string): void {
  assertActive(userId);
  tx(() => { const boxes = myDigBoxes(userId); if (boxes.some((b) => b.key === key)) write(userId, boxes.filter((b) => b.key !== key)); });
}

/** Their own boxes from "Find it in the box" that nobody else knows of, as they would be said in public. `cards`: how many listed ones are in it. */
export function boxesToSay(userId: number, showId: number): { from: string; name: string; cards: number; box: Omit<DigBox, "key"> }[] {
  const { boxes } = myBoxes(userId), reg = boxes.length ? getRegistration(userId, showId) : null;
  if (!reg) return [];
  const said = new Set(myDigBoxes(userId).map((b) => b.from)), cards = boxCards(reg.id), of = layOut(boxes, cards);
  return boxes.filter((b) => !said.has(b.key)).flatMap((b) => {
    const inside = cards.filter((c) => of.where(c.show_card_id)?.box === b.key), box = publicBox(b, inside);
    const says = box?.says.filter((s) => !unfitWords(s)) ?? [];
    return box && says.length ? [{ from: b.key, name: b.name, cards: inside.length, box: { ...box, name: unfitWords(box.name) ? "" : box.name, says } }] : [];
  });
}
/** "Say it to everybody", in one tap. */
export function sayBox(userId: number, showId: number, from: string): DigBox {
  assertActive(userId);
  const found = boxesToSay(userId, showId).find((b) => b.from === from);
  if (!found) throw new ValidationError("That box is on your page already, or no card in it says which set it is from");
  return put(userId, { ...found.box, key: from.slice(0, 20) });
}

// ---- At a show ----

export interface DigHere { show_vendor_id: number; user_id: number; vendor: string; booth: string; boxes: DigBox[] }
/** Every table at a show that has said what is in a box. */
export function digBoxesAt(showId: number): DigHere[] {
  const rows = kept<{ user_id: number; boxes: string }>("SELECT d.user_id, d.boxes FROM show_vendors sv JOIN dig_boxes d ON d.user_id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = ''", showId);
  if (!rows.length) return [];
  const by = new Map(rows.map((r) => [r.user_id, read(r.boxes).map((b): DigBox => ({ ...b, lines: undefined }))]));
  return openCases(showId).flatMap((c) => { const boxes = by.get(c.user_id); return boxes?.length ? [{ show_vendor_id: c.id, user_id: c.user_id, vendor: c.name, booth: c.booth, boxes }] : []; });
}

/** For a search: the boxes with a divider the words name, "2 tables have a box with Evolving Skies". "Dollar box" is answered by src/lib/search/place.ts. */
export function boxesFor(showId: number, q: string): { table: DigHere; box: DigBox; says: string[] }[] {
  if (!q.trim()) return [];
  return digBoxesAt(showId).flatMap((table) => table.boxes.flatMap((box) => { const says = saysFor(box.says, q); return says.length ? [{ table, box, says }] : []; }));
}

type Set = Pick<BuiltSet, "id" | "key" | "name" | "missing">;
export interface DigFor { table: DigHere; boxes: { box: DigBox; sets: { set: BuiltSet; sure: boolean; at: number }[] }[] }
/** Somebody's sets that have something missing and stand on a divider here. Reads only those sets. `all`: also a box that only names the time a set is from. */
export function digsFor(userId: number, showId: number, all = false, built?: readonly BuiltSet[]): DigFor[] {
  const here = digBoxesAt(showId).filter((t) => t.user_id !== userId);
  if (!here.length) return [];
  const fits = (s: Pick<Set, "key" | "name">) => here.some((t) => t.boxes.some((b) => { const { fit } = boxFits(b, s); return fit === "set" || (all && fit === "kind"); }));
  const sets = built?.filter(fits) ?? builtSetsOf((getDb().prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' ORDER BY id").all(userId) as SetChase[]).filter((c) => fits({ key: c.set_key, name: c.name })));
  return here.flatMap((table) => {
    const boxes = table.boxes.flatMap((box) => {
      const hit = sets.flatMap((set) => { const f = boxFits(box, set); return f.fit === "set" || (all && f.fit) ? [{ set, sure: f.fit === "set", at: f.at }] : []; });
      return hit.length ? [{ box, sets: hit.sort((a, b) => Number(b.sure) - Number(a.sure) || a.at - b.at) }] : [];
    });
    return boxes.length ? [{ table, boxes }] : [];
  });
}

export interface DigStop { show_vendor_id: number; vendor: string; booth: string; boxes: WalkDig[] }
/** Tables with a box that names one of their sets, the most promising first: in order by number, then where most is missing. */
export function digStops(userId: number, showId: number): DigStop[] {
  const stops = digsFor(userId, showId).flatMap(({ table, boxes }): DigStop[] => {
    const open = boxes.map(({ box, sets }): WalkDig => ({ name: box.name, kind: box.kind, sort: box.sort, sets: sets.filter((s) => s.set.missing.length).map((s) => ({ name: s.set.name, missing: s.set.missing.length })) })).filter((b) => b.sets.length);
    return open.length ? [{ show_vendor_id: table.show_vendor_id, vendor: table.vendor, booth: table.booth, boxes: open }] : [];
  });
  const most = (s: DigStop) => Math.max(...s.boxes.flatMap((b) => b.sets.map((x) => x.missing))), order = (s: DigStop) => Number(!s.boxes.some((b) => b.sort === "set"));
  return stops.sort((a, b) => order(a) - order(b) || most(b) - most(a) || a.show_vendor_id - b.show_vendor_id);
}

// ---- The digging list ----

/** From when on a number ticked by hand counts as found at this show. */
const since = (show: Show, at: Clock) => (showPhase(show, at) === "upcoming" ? showToday(show.timezone, at) : show.starts_on);
function foundIn(sets: readonly BuiltSet[], show: Show, at: Clock): Map<number, string[]> {
  const from = since(show, at), out = new Map<number, string[]>();
  if (!sets.length) return out;
  const by = new Map(sets.map((s) => [s.id, s]));
  const rows = getDb().prepare("SELECT chase_id, slot, at FROM set_ticks WHERE chase_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(sets.map((s) => s.id))) as { chase_id: number; slot: string; at: string }[];
  for (const r of rows) if (by.get(r.chase_id)!.have.get(r.slot) === null && showToday(show.timezone, r.at) >= from) out.set(r.chase_id, [...(out.get(r.chase_id) ?? []), r.slot]);
  return out;
}
/** The tables somebody can dig at, each with its list, ready to be kept on their phone. */
export function digTables(userId: number, show: Show, at: Clock = new Date(), only?: number): DigTable[] {
  if (showPhase(show, at) === "past") return [];
  const digs = digsFor(userId, show.id, true).filter((d) => only === undefined || d.table.show_vendor_id === only);
  const sets = [...new Map(digs.flatMap((d) => d.boxes.flatMap((b) => b.sets.map((s) => [s.set.id, s.set] as const)))).values()];
  const found = foundIn(sets, show, at), names = setNames(sets);
  const list = ({ set, sure }: { set: BuiltSet; sure: boolean }): DigSet[] => {
    const got = found.get(set.id) ?? [], slots = [...set.missing, ...got].sort(compareSlots);
    return slots.length ? [{ id: set.id, key: set.key, name: set.name, sure, slots, found: got, names: Object.fromEntries(slots.flatMap((s) => (names[set.id]?.[s] ? [[s, names[set.id][s]]] : []))) }] : [];
  };
  return digs.flatMap(({ table, boxes }) => {
    const open = boxes.map(({ box, sets: of }) => ({ name: box.name, kind: box.kind, says: box.says, sort: box.sort, sets: of.flatMap(list) })).filter((b) => b.sets.length);
    return open.length ? [{ show_vendor_id: table.show_vendor_id, vendor: table.vendor, booth: table.booth, boxes: open }] : [];
  });
}
/** One table with boxes, for whoever opens its page. Null: no such table here, or it has said nothing. */
export const digTableAt = (showId: number, showVendorId: number): DigHere | null => digBoxesAt(showId).find((t) => t.show_vendor_id === showVendorId) ?? null;

const VARIANT: Record<Printing, string> = { any: "", first: "1st Edition", unlimited: "Unlimited", reverse: "Reverse holo" };
/**
 * "Add to my cards": what they found here, out of the box and into the collection. A card says by itself which pocket it fills, so the tick
 * goes; where it would not (a set ShowSwap cannot read off a card), the tick stays and the number is still off the list.
 */
export function addFound(userId: number, show: Show, setIds: readonly number[], at: Clock = new Date()): number {
  assertActive(userId);
  const chases = (getDb().prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' AND id IN (SELECT value FROM json_each(?)) ORDER BY id").all(userId, JSON.stringify(setIds.slice(0, 50))) as SetChase[]);
  if (!chases.length) throw new NotFoundError("Those sets are not on your list");
  const sets = builtSetsOf(chases), found = foundIn(sets, show, at), names = setNames(sets);
  return tx(() => {
    let n = 0;
    const untick = getDb().prepare("DELETE FROM set_ticks WHERE chase_id = ? AND slot = ?");
    for (const set of sets) {
      const [base, gallery] = splitKey(set.key), [game, year] = base.split(":"), sport = /^\d{4}$/.test(year ?? "");
      for (const slot of (found.get(set.id) ?? []).sort(compareSlots)) {
        const number = `${slotLabel(slot)}${set.total ? `/${gallery.toUpperCase()}${set.total}` : ""}`;
        const card = {
          name: names[set.id]?.[slot] || `${set.name} ${slotLabel(slot)}`, category: set.category || (game === "other" ? "" : game.replace(/-.*$/, "").replace(/\b[a-z]/g, (c) => c.toUpperCase())),
          set_name: set.name, card_number: number, year: sport ? Number(year) : null, variant: VARIANT[set.printing], intent: "pc" as const,
        };
        const is = identify({ ...card, condition: "", grader: "", grade: "", cert_number: "", notes: "" } as Parameters<typeof identify>[0]);
        createCard(userId, card);
        n++;
        if (is?.set_key === set.key && is.slot === slot && fitsPrinting(card.variant, set.printing)) untick.run(set.id, slot);
        // The tick stays, and is no longer something found that is still to be added.
        else getDb().prepare("UPDATE set_ticks SET at = '' WHERE chase_id = ? AND slot = ?").run(set.id, slot);
      }
    }
    return n;
  });
}

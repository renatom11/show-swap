// The hall on paper: who is at which booth, and the plan in as many sheets as it takes to read the numbers. Pure.
import type { FloorMap } from "@/lib/floormap";
import { shopOn, type PaperLine } from "./index";

/** `note`: what else stands on the organizer's line, a person or "Not paid". Printed only when they ask for it. */
export interface HallRow { booth: string; name: string; note: string }

const compare = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
/** The organizer's own lines, and every table on ShowSwap that is on none of them. */
export function hallRows(lines: readonly PaperLine[], others: readonly { name: string; booth: string }[]): HallRow[] {
  return [
    ...lines.map((l) => { const name = shopOn(l); return { booth: l.booth, name, note: l.name.slice(name.length).replace(/^[\s,;/–—:-]+/, "").trim() }; }),
    ...others.map((v) => ({ booth: v.booth, name: v.name, note: "" })),
  ].sort((a, b) => Number(!a.booth) - Number(!b.booth) || compare(a.booth, b.booth) || compare(a.name, b.name));
}
/** By name, those without one last. */
export const byName = (rows: readonly HallRow[]): HallRow[] => [...rows].sort((a, b) => Number(!a.name) - Number(!b.name) || compare(a.name, b.name) || compare(a.booth, b.booth));

export interface PlanSheet { x: number; y: number; cols: number; rows: number }
export interface Plan { landscape: boolean; /** Points on paper for one square of the hall. */ cell: number; sheets: PlanSheet[] }
/** A booth number is this part of its square, and nothing under seven points can be read at arm's length. */
export const NUMBER_PART = 0.46;
const LEAST = 7 / NUMBER_PART, MOST = 40;
/** The fewest sheets on which the numbers can be read, the way round that makes them biggest. `width` and `height`: what one sheet has room for, in points, held upright. */
export function planSheets(map: Pick<FloorMap, "cols" | "rows">, width: number, height: number): Plan {
  let best: Plan & { fits: boolean } | null = null;
  for (const landscape of [false, true]) for (let across = 1; across <= 6; across++) for (let down = 1; down <= 6; down++) {
    const [w, h] = landscape ? [height, width] : [width, height], cols = Math.ceil(map.cols / across), rows = Math.ceil(map.rows / down);
    const cell = Math.min(w / cols, h / rows, MOST), fits = cell >= LEAST, n = across * down;
    if (best && (best.fits ? !fits || n > best.sheets.length || (n === best.sheets.length && cell <= best.cell) : !fits && cell <= best.cell)) continue;
    const sheets = Array.from({ length: n }, (_, i) => { const x = (i % across) * cols, y = Math.floor(i / across) * rows; return { x, y, cols: Math.min(cols, map.cols - x), rows: Math.min(rows, map.rows - y) }; }).filter((s) => s.cols > 0 && s.rows > 0);
    best = { landscape, cell, sheets, fits };
  }
  return { landscape: best!.landscape, cell: best!.cell, sheets: best!.sheets };
}

// The editor's working copy of a map: every thing on it has an id, so it can be selected and moved. Pure functions.
import { LANDMARK_LABEL, boothKey, rowOf, type FloorMap, type LandmarkKind } from "@/lib/floormap";

interface Place { id: number; x: number; y: number; w: number; h: number }
export type Item = Place & ({ type: "booth"; label: string } | { type: "landmark"; kind: LandmarkKind });
export interface Doc { cols: number; rows: number; items: Item[] }

export function toDoc(map: FloorMap, firstId: number): Doc {
  let id = firstId;
  return {
    cols: map.cols, rows: map.rows,
    items: [
      ...map.booths.map((b): Item => ({ id: id++, type: "booth", label: b.label, x: b.x, y: b.y, w: 1, h: 1 })),
      ...map.landmarks.map((m): Item => ({ id: id++, type: "landmark", ...m })),
    ],
  };
}
export function toMap(doc: Doc): FloorMap {
  return {
    cols: doc.cols, rows: doc.rows,
    booths: doc.items.flatMap((i) => (i.type === "booth" ? [{ label: i.label, x: i.x, y: i.y }] : [])),
    landmarks: doc.items.flatMap((i) => (i.type === "landmark" ? [{ kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h }] : [])),
  };
}

export const nameOf = (i: Item) => (i.type === "booth" ? `Booth ${i.label}` : LANDMARK_LABEL[i.kind]);

export function itemAt(doc: Doc, x: number, y: number): Item | undefined {
  return doc.items.find((i) => x >= i.x && x < i.x + i.w && y >= i.y && y < i.y + i.h);
}

/** Why the changed items cannot be where they are, or null when they can. */
export function problem(doc: Doc, changed: ReadonlySet<number>): string | null {
  const taken = new Map<number, Item>();
  for (const i of doc.items) {
    if (changed.has(i.id)) continue;
    for (let y = i.y; y < i.y + i.h; y++) for (let x = i.x; x < i.x + i.w; x++) taken.set(y * 1000 + x, i);
  }
  for (const i of doc.items) {
    if (!changed.has(i.id)) continue;
    if (i.x < 0 || i.y < 0 || i.x + i.w > doc.cols || i.y + i.h > doc.rows) return "That is past the wall of the hall.";
    for (let y = i.y; y < i.y + i.h; y++) {
      for (let x = i.x; x < i.x + i.w; x++) {
        const other = taken.get(y * 1000 + x);
        if (other) return `No room there: ${nameOf(other)} is in the way.`;
      }
    }
  }
  return null;
}

export function moved(doc: Doc, ids: ReadonlySet<number>, dx: number, dy: number): Doc {
  return { ...doc, items: doc.items.map((i) => (ids.has(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)) };
}

/** Every booth in the same row as this one: same letters, or same hundreds. */
export function wholeRow(doc: Doc, item: Item): Set<number> {
  if (item.type !== "booth") return new Set([item.id]);
  const row = rowOf(item.label);
  return new Set(doc.items.filter((i) => i.id === item.id || (row && i.type === "booth" && rowOf(i.label) === row)).map((i) => i.id));
}

export function labelTaken(doc: Doc, label: string, except?: number): boolean {
  const key = boothKey(label);
  return doc.items.some((i) => i.type === "booth" && i.id !== except && boothKey(i.label) === key);
}

/** The furthest squares in use: the hall cannot be made smaller than this. */
export function extent(doc: Doc): { cols: number; rows: number } {
  return { cols: Math.max(0, ...doc.items.map((i) => i.x + i.w)), rows: Math.max(0, ...doc.items.map((i) => i.y + i.h)) };
}

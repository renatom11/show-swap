"use client";
// What the last question of a page behind the table (../table/TableWatch) said about the line in front of it, so that a number taken does not
// render the whole page again.
import { useSyncExternalStore } from "react";
import type { TableLine } from "@/lib/line/words";

let last: { line: TableLine | null; text: string } | null = null;
const listeners = new Set<() => void>();
export function hearLine(line: TableLine | null): void {
  const text = JSON.stringify(line);
  if (last?.text === text) return;
  last = { line, text };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); if (!listeners.size) last = null; }; };
/** `first`: what the page came with. */
export function useHeard(first: TableLine | null): TableLine | null {
  const heard = useSyncExternalStore(subscribe, () => last, () => null);
  return heard ? heard.line : first;
}

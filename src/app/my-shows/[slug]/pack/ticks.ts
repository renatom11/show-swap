// What a tick does to a row, and the order ticks are kept in. Pure: shared by the page, the outbox and the tests.
import type { SavedTick } from "./outbox";
import type { PackCard, PackDo, PackItem, PackResult } from "@/lib/data";

export const MAX_BATCH = 100;

export interface TicksAnswer { results?: PackResult[]; saved_at?: string; error?: string }

/** A tick waiting on this phone. `clock` is this phone's time at the tap and never repeats. */
/** `n`: of several copies, how many there were at the tap, and then each tap is about one of them. `held`: the one that was on hold (src/lib/data/pack.ts). */
export interface QueuedTick { cardId: number; do: PackDo; clock: number; n?: number; held?: boolean }

/** Ticks of one family replace each other: only the last answer to "does it come?" matters. Not of several copies: two sold is two sales. */
export function family(what: PackDo): "pack" | "back" | "sale" {
  if (what === "back" || what === "unback") return "back";
  return what === "sold" || what === "traded" || what === "unsold" ? "sale" : "pack";
}
export function enqueue<T extends QueuedTick>(queue: readonly T[], tick: T): T[] {
  return [...queue.filter((t) => t.cardId !== tick.cardId || family(t.do) !== family(tick.do) || (t.n && tick.n)), tick];
}

/** A row on the list: a card in the case, or one suggested for it. */
export type PackRow = PackCard &
  Pick<PackItem, "location" | "status" | "state" | "reasons" | "promised" | "askers" | "waiting" | "back" | "open_trade" | "last_call" | "copies" | "went"> & {
    group: PackItem["group"] | "suggest";
    show_card_id: number | null;
  };

/** The rows as the server read them at `readAt`, with every tick since then laid over them. */
export function rowsNow<T extends PackRow>(rows: readonly T[], box: { queue: readonly QueuedTick[]; saved: readonly SavedTick[] }, readAt: string): T[] {
  const over = new Map<number, PackDo[]>();
  const add = (cardId: number, what: PackDo) => over.set(cardId, [...(over.get(cardId) ?? []), what]);
  for (const t of box.saved) if (t.saved_at > readAt) add(t.cardId, t.do);
  for (const t of box.queue) add(t.cardId, t.do);
  return rows.map((r) => (over.get(r.card_id) ?? []).reduce<T>(applyDo, r));
}

/** What a tap on a row says about its copies. Nothing for a card there is only one of. */
export const copiesOf = (r: Pick<PackRow, "copies" | "went">): number | undefined => r.copies ?? (r.went ? 1 : undefined);

export function applyDo<T extends PackRow>(row: T, what: PackDo): T {
  switch (what) {
    case "floor": return { ...row, location: "on_floor", state: "packed", back: false };
    case "behind": return { ...row, location: "behind_case", state: "packed", back: false };
    case "home": return { ...row, location: "off_site", state: "home", back: false };
    case "undo": return { ...row, state: "todo", back: false };
    case "back": return { ...row, back: true };
    case "unback": return { ...row, back: false };
    case "sold":
    case "traded":
      // One of several. Which row it got (`last`) is known when the page is read again.
      if ((row.copies ?? 1) > 1) return { ...row, copies: row.copies! - 1, went: { n: (row.went?.n ?? 0) + 1, last: 0 } };
      return { ...row, status: what };
    case "unsold":
      if (row.went?.n && row.status !== "sold" && row.status !== "traded") return { ...row, copies: (row.copies ?? 1) + 1, went: row.went.n > 1 ? { n: row.went.n - 1, last: 0 } : undefined };
      return { ...row, status: "available" };
  }
}

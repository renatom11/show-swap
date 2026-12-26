// What a tick does to a row, and the order ticks are kept in. Pure: shared by the page, the outbox and the tests.
import type { SameAnswer } from "@/lib/same-day";
import type { SavedTick } from "./outbox";
import type { PackCard, PackDo, PackItem, PackResult, PackTick } from "@/lib/data";

export const MAX_BATCH = 100;

export interface TicksAnswer { results?: PackResult[]; saved_at?: string; error?: string }

/** A tick waiting on this phone. `clock` is this phone's time at the tap and never repeats. */
/** `n`: of several copies, how many there were at the tap, and then each tap is about one of them. `held`: it is the one that was on hold, or put aside, or somebody had a hold and somebody else took it (src/lib/data/pack.ts). */
export interface QueuedTick { cardId: number; do: PackDo; clock: number; n?: number; held?: Held; /** How many whoever had them on hold took. */ took?: number; /** To the question whether it is at this show or at another one on the same day. */ where?: SameAnswer }
export type Held = PackTick["held"];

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
  Pick<PackItem, "location" | "status" | "state" | "reasons" | "promised" | "put" | "askers" | "waiting" | "back" | "open_trade" | "last_call" | "copies" | "aside" | "kept" | "went"> & {
    group: PackItem["group"] | "suggest";
    show_card_id: number | null;
  };

/** The rows as the server read them at `readAt`, with every tick since then laid over them. */
export function rowsNow<T extends PackRow>(rows: readonly T[], box: { queue: readonly QueuedTick[]; saved: readonly SavedTick[] }, readAt: string): T[] {
  const over = new Map<number, QueuedTick[]>();
  const add = (t: QueuedTick) => over.set(t.cardId, [...(over.get(t.cardId) ?? []), t]);
  for (const t of box.saved) if (t.saved_at > readAt) add(t);
  for (const t of box.queue) add(t);
  return rows.map((r) => (over.get(r.card_id) ?? []).reduce<T>((row, t) => applyDo(row, t.do, t.held, t.took), r));
}

/** One of several copies goes, and some are held: the question before it is marked. `one`: just one person has a hold. */
export function whoTook(names: readonly string[], one: boolean, aside = 0, kept = 1): string {
  const put = aside ? `you put ${aside === 1 ? "one" : aside} aside` : "";
  if (!names.length) return `Y${put.slice(1)}. Which one went?`;
  return one ? `${names[0]} has ${kept > 1 ? kept : "one"} on hold${put && `, and ${put}`}. Who took ${kept > 1 ? "them" : "this one"}?` : `Promised to ${names.join(" and ")}${kept > 1 ? "" : ", one copy each"}${put && `, and ${put}`}. If it was one of them, say so in your case or in the trade.`;
}
/** The same when there is only this one. */
export const whoTookIt = (names: string): string => (names ? `${names} had it on hold. Who took it? If it was somebody else, they hear that it is gone.` : "You put it aside. Is it gone?");
/** Something has to be asked before it is marked sold. */
export const isHeld = (r: Pick<PackRow, "promised" | "aside">): boolean => r.promised.length > 0 || Boolean(r.aside);

/** What a tap on a row says about its copies. Nothing for a card there is only one of. */
export const copiesOf = (r: Pick<PackRow, "copies" | "went">): number | undefined => r.copies ?? (r.went ? 1 : undefined);

export function applyDo<T extends PackRow>(row: T, what: PackDo, held?: Held, took = 1): T {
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
      if ((row.copies ?? 1) > took) return { ...row, ...(held === true && { promised: [], kept: undefined, reasons: row.reasons.slice(row.promised.length) }), copies: row.copies! - took, aside: held === "aside" ? (row.aside ?? 1) - 1 : row.aside, put: held === "aside" && (row.aside ?? 1) <= 1 ? undefined : row.put, went: { n: (row.went?.n ?? 0) + took, last: 0 } };
      return { ...row, status: what };
    case "unsold":
      if (row.went?.n && row.status !== "sold" && row.status !== "traded") return { ...row, copies: (row.copies ?? 1) + 1, went: row.went.n > 1 ? { n: row.went.n - 1, last: 0 } : undefined };
      return { ...row, status: "available" };
  }
}

// What an import leaves for its owner to look at, and only them: the cards of theirs that were not in their last file, and those where a
// cell could not be read. A list is one row however many cards are on it. Being on one changes nothing about a card.
// missing: not in the last file. look: a cell nobody could read. fine: such a cell its owner has settled, so the same file does not ask again.
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardSource } from "@/lib/types";
import type { OwnedRow } from "./import-match";
import { assertActive } from "./standing";
import { tx } from "./util";

export const FILE_LISTS = ["missing", "look"] as const;
export type FileList = (typeof FILE_LISTS)[number];
type Kind = FileList | "fine";
/** Card id -> what the file said and what was saved. */
type Words = Record<string, string>;

const rowsOf = (userId: number) => (getDb().prepare("SELECT source, kind, cards FROM file_lists WHERE owner_id = ?").all(userId) as { source: string; kind: Kind; cards: string }[]).map((r) => ({ ...r, cards: JSON.parse(r.cards) as Words }));
function put(userId: number, source: string, kind: Kind, cards: Words): void {
  if (Object.keys(cards).length) getDb().prepare("INSERT OR REPLACE INTO file_lists (owner_id, source, kind, cards) VALUES (?, ?, ?, ?)").run(userId, source, kind, JSON.stringify(cards));
  else getDb().prepare("DELETE FROM file_lists WHERE owner_id = ? AND source = ? AND kind = ?").run(userId, source, kind);
}

/** What is on their lists, whatever became of the cards since: CardFilters.only (./cards.ts) knows which count. */
export function fileListsOf(userId: number): Record<FileList, Map<number, string>> {
  const out = { missing: new Map<number, string>(), look: new Map<number, string>() };
  for (const r of rowsOf(userId)) if (r.kind !== "fine") for (const [id, words] of Object.entries(r.cards)) out[r.kind].set(Number(id), words);
  return out;
}

/** The cells of this file that nobody can read, without those its owner has settled: key -> words. `cards` under the keys of `owned`. */
export function doubtsIn(userId: number, source: CardSource, owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[]): Map<string, string> {
  const unread = cards.filter((c) => c.doubt), fine = unread.length ? rowsOf(userId).find((r) => r.source === source && r.kind === "fine")?.cards ?? {} : {};
  return new Map(unread.flatMap((c) => (fine[owned.get(c.dedupe_key)?.id ?? 0] === c.doubt ? [] : [[c.dedupe_key, c.doubt!]])));
}

/**
 * After an import. `inFile`: the cards it is about, `missing`: those it does not have (notInFile in ./import-same.ts, nothing for a file that
 * is only a part), `doubts`: card -> words. What stood on a list and is not in this file stays there.
 * What its owner has settled is no doubt any more. Returns how many doubts there are.
 */
export function noteFile(userId: number, source: CardSource, inFile: Iterable<number>, missing: readonly number[], doubts: ReadonlyMap<number, string>): number {
  assertActive(userId);
  const rows = rowsOf(userId);
  const fine = rows.find((r) => r.source === source && r.kind === "fine")?.cards ?? {}, unread = [...doubts].filter(([id, words]) => fine[id] !== words);
  if (rows.length || missing.length || unread.length) tx(() => {
    const seen = new Set([...inFile].map(String));
    for (const kind of FILE_LISTS) {
      const had = rows.find((r) => r.source === source && r.kind === kind)?.cards ?? {}, stay = Object.entries(had).filter(([id]) => !seen.has(id));
      put(userId, source, kind, Object.fromEntries([...stay, ...(kind === "missing" ? missing.map((id) => [String(id), ""] as const) : unread.map(([id, w]) => [String(id), w] as const))]));
    }
  });
  return unread.length;
}

/** "Looks right", or the card was changed: it is off the list, also when the same file comes again. Returns how many were on it. */
export function looksRight(userId: number, cardIds: readonly number[]): number {
  assertActive(userId);
  return move(userId, cardIds, "look", "fine");
}
/** Not settled after all: back on the list. Returns how many. */
export function lookAgain(userId: number, cardIds: readonly number[]): number {
  assertActive(userId);
  return move(userId, cardIds, "fine", "look");
}
function move(userId: number, cardIds: readonly number[], from: Kind, to: Kind): number {
  const ids = new Set(cardIds.map(String)), rows = rowsOf(userId);
  return tx(() => {
    let n = 0;
    for (const r of rows) {
      if (r.kind !== from) continue;
      const [done, left] = [true, false].map((on) => Object.fromEntries(Object.entries(r.cards).filter(([id]) => ids.has(id) === on)));
      const many = Object.keys(done).length;
      if (!many) continue;
      put(userId, r.source, from, left);
      put(userId, r.source, to, { ...rows.find((f) => f.source === r.source && f.kind === to)?.cards, ...done });
      n += many;
    }
    return n;
  });
}

// Whose cards stand on the big board. Newest first, and yet a table that puts out two hundred at once has no more of it than one that puts
// out three: every table gets one line before any table gets its second.

/** At most so many of one table, when others have something too. */
export const MOST_OF_ONE = 3;
/** A table that is alone fills one page. */
export const MOST_ALONE = 6;

/** `list` in the order that counts, the first first. Returns what is chosen in that order, and how many of each table are left out. */
export function takeTurns<T>(list: readonly T[], tableOf: (t: T) => number, most: number): { chosen: T[]; left: Map<number, number> } {
  const by = new Map<number, T[]>();
  for (const t of list) { const k = tableOf(t); const mine = by.get(k); if (mine) mine.push(t); else by.set(k, [t]); }
  const each = by.size === 1 ? MOST_ALONE : MOST_OF_ONE, taken = new Set<T>();
  for (let round = 0; round < each; round++) for (const mine of by.values()) if (taken.size < most && mine.length > round) taken.add(mine[round]);
  const left = new Map([...by].map(([k, mine]) => [k, mine.filter((t) => !taken.has(t)).length] as const).filter(([, n]) => n > 0));
  return { chosen: list.filter((t) => taken.has(t)), left };
}
/** The same things, one of each table before the second of any. */
export function oneEach<T>(list: readonly T[], tableOf: (t: T) => number): T[] {
  const had = new Map<number, number>();
  return list.map((t) => { const k = tableOf(t), n = had.get(k) ?? 0; had.set(k, n + 1); return { t, n }; }).sort((a, b) => a.n - b.n).map((x) => x.t);
}

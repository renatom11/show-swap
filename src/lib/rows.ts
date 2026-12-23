// A long list on its way to the browser. A case of 5,000 cards says "image_url" 5,000 times and the same few set names over and over;
// written as columns, with every value that repeats written once, it is a fraction of the size. Used where a page needs the whole list,
// because it has to go on working without a signal or be searched as somebody types.

interface Column { key: string; /** The different values. */ of: unknown[]; /** For each row, which one, -1 for none. Left out: a different one each, in order. */ at?: number[] }
export interface PackedRows<T> { n: number; columns: Column[]; /** Only for the types. */ _row?: T }

export function packRows<T extends object>(rows: readonly T[]): PackedRows<T> {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return {
    n: rows.length,
    columns: keys.map((key) => {
      const seen = new Map<unknown, number>(), of: unknown[] = [];
      const at = rows.map((r) => {
        const value = (r as Record<string, unknown>)[key];
        if (value === undefined) return -1;
        const name = typeof value === "object" && value !== null ? JSON.stringify(value) + "\u0000" : value;
        let i = seen.get(name);
        if (i === undefined) { seen.set(name, (i = of.length)); of.push(value); }
        return i;
      });
      return of.length === rows.length && !at.includes(-1) ? { key, of } : { key, of, at };
    }),
  };
}

/** The same rows again. Values that were equal are now one and the same: do not change them in place. */
export function unpackRows<T extends object>({ n, columns }: PackedRows<T>): T[] {
  const rows = Array.from({ length: n }, () => ({}) as Record<string, unknown>);
  for (const { key, of, at } of columns) {
    for (let i = 0; i < n; i++) {
      const which = at ? at[i] : i;
      if (which >= 0) rows[i][key] = of[which];
    }
  }
  return rows as T[];
}

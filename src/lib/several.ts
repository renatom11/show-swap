// How many copies one hold or one sale can be about, for the server and for the forms. It imports nothing, so what is worked out from it is there
// whichever of the data files is read first.

/** The most that one hold can be for. */
export const MAX_COPIES = 20;
/** Cards in one request. */
export const MAX_TOGETHER = 10;
/** What a form or a phone says is a number of copies: 1 for anything that is none. */
export const cleanCopies = (n: unknown): number => { const v = Math.floor(Number(n)); return v >= 1 ? Math.min(v, MAX_COPIES) : 1; };
/** To whom asked: how many of them a table keeps. Empty for one. Never how many there are. */
export const keptOf = (r: { asks: number; copies: number }): string => (r.copies < r.asks ? `${r.copies} of the ${r.asks} you asked for ${r.copies === 1 ? "is" : "are"} kept for you` : r.copies > 1 ? `${r.copies} are kept for you` : "");

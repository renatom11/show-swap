// What the Worker has in place of ./told.ts (next.config.ts). Every notebook is on a phone, so on the server each one is empty: it needs
// the name a card goes by, and nothing for notes that are never there. told.test.ts holds the two against each other.
import type { Book, Note, Row, Sale } from "./told";

export const emptyBook = (show = "", tz = "", ends = ""): Book => ({ show, tz, ends, notes: [], picks: {}, done: [], bought: [], brought: 0, into: [], stacks: [] });
export const keyFor = (key: string | null, id: number, name: string): string => key ?? `=${id}:${name.trim().toLowerCase()}`;
export const forCard = (): { same: Note[]; other: Note[] } => ({ same: [], other: [] });
export const rowsOf = (): Row[] => [];
export const isFor = (): boolean => false;
export const isSold = (): boolean => false;
const words = (): string => "";
export { words as heard, words as saidWords, words as termsOf, words as boughtWords, words as pocketSays };
export const countBought = (): number => 0;
export const onlyHere = (): number => 0;
export const lastTold = (): number => 0;
const book = (): Book => emptyBook();
export { book as cleanBook, book as merge, book as tell, book as correct, book as remove, book as putBack, book as buy, book as unbuy, book as another, book as inMyCards, book as setSales, book as setInto, book as addStack, book as setStack };
export { words as stackName };
export const soldHere = (): { n: number; cents: number } => ({ n: 0, cents: 0 });
export const lessSold = (): Sale[] => [];

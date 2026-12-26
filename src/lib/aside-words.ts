// "For whom?", beside a card that the table keeps for somebody who stands there: the words that the case, Holds and a helper's phone share. Pure.
export const MAX_ASIDE_WORD = 40;
export const ASIDE_HINT = "A word you could say out loud to them. No phone number.";
/** `back`: minutes from now, or "close" for before closing. */
export const BACK_AT = [["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["close", "Before closing"]] as const;
export type AsideBack = "" | (typeof BACK_AT)[number][0];
export const isAsideBack = (v: string): v is AsideBack => v === "" || BACK_AT.some(([k]) => k === v);

/** One card, or one of several copies, that is aside for somebody. Read by whoever is behind that table, on that day. */
export interface AsideNote { id: number; word: string; /** "at 3:00 PM", "before closing", or "". */ back: string; /** The same as a minute of the day, 0 without a time. */ minute: number; /** That time is over. */ due: boolean; /** Who put it there, "You" for whoever reads it. */ who: string; time: string }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Red cap", on a button and at the start of a sentence. */
export const asideName = (n: Pick<AsideNote, "word">): string => cap(n.word) || "The one it is aside for";
/** "For: red cap, back at 3:00 PM. Dee, 2:05 PM" */
export const asideLine = (n: AsideNote): string => `${n.word ? `For: ${n.word}` : "Put aside"}${n.back && `, back ${n.back}`}. ${n.who}, ${n.time}`;
export const asideWho = (n: Pick<AsideNote, "word">): string => cap(n.word) || "Somebody";
/** "Green hoodie, 9:25 PM", for whoever thinks of leaving the table. "" when nobody said when they are back. */
export const asideDue = (n: AsideNote): string => n.back && `${asideWho(n)}, ${n.back.replace(/^at /, "")}`;
export const wasDue = (n: AsideNote): string => `${asideWho(n)} was due ${n.back}.`;

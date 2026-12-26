// The organizer's word to everybody at the show (src/lib/data/word.ts), as a page and the phone's copy of the show carry it. It is a
// line to read, never an alarm: it rings only where somebody asked for that (src/lib/data/word-ring.ts), nothing is red, and no page says that everybody has read it.
export const MAX_WORD = 140;
/** In one day, to everybody. */
export const MAX_WORDS = 4;
/** Corrections in one day. They do not count as one of the four: whoever wrote a wrong word can always say so. */
export const MAX_CORRECTIONS = 3;
/** So many stand together, newest first. Before a third, the organizer says which one goes. */
export const MOST_STANDING = 2;
/** So long after it was taken back a word can still be corrected. */
export const FIX_MINUTES = 10;
/** In `off` of a word that was taken down, before the time. Such a one is not corrected. */
export const TAKEN_DOWN = "down ";
/** How long it stands. "day": until the day of the show is over. */
export const WORD_FOR = [["1", "1 hour"], ["3", "3 hours"], ["day", "To the end of today"]] as const;
export interface Word { id: number; slug: string; show: string; /** When it was written, by the clock of the hall: "2:10 PM". */ time: string; text: string; /** Milliseconds. After that it is nowhere any more. */ until: number; /** It stands in the place of one that was wrong. */ corrected?: true;
  /** The older one that stands beside it: at most one. A page from before there could be two reads the newest. */ also?: Word;
  /** The newest one ever written at this show, when that is not this one: it was taken back, or its time is over. */ last?: number }
/** The lines, newest first. */
export const linesOf = (w: Word | null | undefined): Word[] => (w ? [w, ...(w.also ? [w.also] : [])] : []);
/** Those of the two that still pass, in the same shape, or null. */
export function onlyThose(w: Word | null | undefined, stands: (one: Word) => boolean): Word | null {
  const [first, second] = linesOf(w).filter(stands);
  if (!first || (first === w && second === w.also)) return first ?? null;
  // The older one alone, or the newer one alone.
  return { ...first, also: undefined, last: w!.last ?? w!.id };
}

/** Which were put away with "OK": kept on the phone alone, so that the next page is drawn without them. */
export const OK_COOKIE = "showswap-ok", OK_DAYS = 2, MOST_OK = 8;
export const readOk = (value: string | undefined): number[] => (value ?? "").split(".").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(-MOST_OK);

export const wordFrom = (w: Pick<Word, "show" | "time" | "corrected">, here: boolean, /** Under another one it needs only its time. */ under = false): string => `${under ? "" : `From the organizer${here ? "" : ` of ${w.show}`}, `}${w.time}${w.corrected ? ", corrected" : ""}:`;

export const NOT_AN_ALARM = "Not for emergencies. Many people will not see this, or see it late. Use the hall’s alarm and loudspeakers, and call 911.";
/** Over "Send", beside it. Nothing about how many. */
export const FEW_RING = "A few phones ring.";
export const ALARM_FIRST = "Have you raised the alarm in the hall? This reaches only a few phones.";
/** Fire, evacuation, a weapon, or leaving now: then the organizer is asked one question, and may send it all the same. */
export const isAlarm = (text: string): boolean =>
  /\b(?:fires?(?! (?:type|energy|red|pok[eé]mon|deck|sale|stone))|smoke|gas leak|evacuat\w*|guns?|gunman|gunshots?|weapons?|shooter|shooting|shots fired|knife|bomb|explosion|emergency|danger|run for)\b|\bleave (?:the (?:building|hall|venue) )?(?:now|at once|immediately|right away|calmly)\b|\b(?:get|everybody|everyone|all) out\b|\bleave the (?:building|hall|venue)\b|\bexit (?:now|the (?:building|hall)|immediately)\b/i.test(text);

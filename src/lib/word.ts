// The organizer's word to everybody at the show (src/lib/data/word.ts), as a page and the phone's copy of the show carry it. It is a
// line to read, never an alarm: nothing rings, nothing is red, and no page says that everybody has read it.
export const MAX_WORD = 140;
/** In one day, to everybody. */
export const MAX_WORDS = 4;
/** How long it stands. "day": until the day of the show is over. */
export const WORD_FOR = [["1", "1 hour"], ["3", "3 hours"], ["day", "To the end of today"]] as const;
export interface Word { id: number; slug: string; show: string; /** When it was written, by the clock of the hall: "2:10 PM". */ time: string; text: string; /** Milliseconds. After that it is nowhere any more. */ until: number }

/** Which were put away with "OK": kept on the phone alone, so that the next page is drawn without them. */
export const OK_COOKIE = "showswap-ok", OK_DAYS = 2, MOST_OK = 8;
export const readOk = (value: string | undefined): number[] => (value ?? "").split(".").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(-MOST_OK);

export const wordFrom = (w: Pick<Word, "show" | "time">, here: boolean): string => `From the organizer${here ? "" : ` of ${w.show}`}, ${w.time}:`;

export const NOT_AN_ALARM = "Not for emergencies. Many people will not see this, or see it late. Use the hall’s alarm and loudspeakers, and call 911.";
export const ALARM_FIRST = "Have you raised the alarm in the hall? This reaches only a few phones.";
/** Fire, evacuation, a weapon, or leaving now: then the organizer is asked one question, and may send it all the same. */
export const isAlarm = (text: string): boolean =>
  /\b(?:fires?(?! (?:type|energy|red|pok[eé]mon|deck|sale|stone))|smoke|gas leak|evacuat\w*|guns?|gunman|gunshots?|weapons?|shooter|shooting|shots fired|knife|bomb|explosion|emergency|danger|run for)\b|\bleave (?:the (?:building|hall|venue) )?(?:now|at once|immediately|right away|calmly)\b|\b(?:get|everybody|everyone|all) out\b|\bleave the (?:building|hall|venue)\b|\bexit (?:now|the (?:building|hall)|immediately)\b/i.test(text);

// "Who can write to me first?" (src/lib/data/strangers.ts): what somebody new reads in place of a field to write in. Pure. It gives no reason, and
// always one other way to go. Nothing here may say or hint that anybody was blocked.
import { cardTable } from "./booths";
import { isNoBooth } from "./floormap";

/** What can still be done about it. "gone": it is sold, or the show is over, and nothing is left to go for. */
export type OtherWay = "hold" | "any" | "bring" | "see" | "gone";
const ASK: Record<OtherWay, string> = { hold: "Ask them to hold it, or go to", any: "Ask them to hold a card, or go to", bring: "Ask for it to be brought, or go to", see: "Go to", gone: "" };
export const NO_NEW = "This table takes no messages from new people.";
export function noNewWords(booth: string, way: OtherWay, soon = false): string {
  const at = `${isNoBooth(booth) ? "their table" : `booth ${cardTable(booth)}`}${soon ? " at the show" : ""}`;
  return way === "gone" ? NO_NEW : `${NO_NEW} ${ASK[way]} ${at}${way === "see" ? " and ask there" : ""}.`;
}
export const NO_NEW_ORGANIZER = "The organizer takes no messages from new people. At the show, ask at the entrance.";
/** In place of the field for a note on a hold. */
export const NO_NOTE = "This table takes no notes from new people. They read the card, your name and your time.";

const TIME = new Set(("in at around about by after before from till until to between and or the a an i’m i’ll im will be there coming am pm o’clock noon midday midnight morning afternoon evening night "
  + "today tonight tomorrow now soon later right half quarter past minute minutes min mins hour hours hr hrs h doors open opening opens lunch early late first second third last day next this "
  + "mon tue tues wed thu thur thurs fri sat sun monday tuesday wednesday thursday friday saturday sunday").split(" "));
/** A coming time and nothing else: "In 20 minutes", "Saturday around 2". A hold from somebody new goes without any other word, or what may not be a note stands there. */
export function onlyTime(eta: string): boolean {
  const text = eta.toLowerCase().replace(/'/g, "’").trim();
  return text.length <= 40 && /^[\p{L}\d\s:.,’~–-]*$/u.test(text) && (text.match(/\d+/g) ?? []).every((n) => n.length <= 2 || /^([01]?\d|2[0-3])[0-5]\d$/.test(n)) && (text.match(/\d+/g) ?? []).length <= 4
    && (text.match(/[\p{L}’]+/gu) ?? []).every((w) => TIME.has(w));
}

// What the shared screen says to the staff of a show ("Show this to the staff" on the help page). In English only, the language of that page and
// of whoever works at the entrance. It comes in with the screen, like the phrases.
import type { Phrase } from "./phrases";

export const TO_STAFF = {
  child: "I am looking for my child.",
  lost: "I lost something.",
  hurt: "Somebody is sick or hurt.",
  bothered: "Somebody is bothering me. Please stay with me.",
} as const;
export type StaffSay = keyof typeof TO_STAFF;
export const STAFF_SAYS = Object.keys(TO_STAFF) as StaffSay[];
/** Over the four, and over the way back to them. */
export const FITS = "Tap what fits", ELSE = "Something else";
/** What the field asks for after "I am looking for my child." */
export const CHILD = "Name, age, clothes";
/** Under one of the four, and under words that were written. Staff can write as well, and that comes first. */
export const STAFF_ANSWERS: readonly Phrase[] = ["writeHere", "moment", "notClear"], STAFF_TO_WORDS: readonly Phrase[] = ["writeHere", "yes", "no", "moment"];

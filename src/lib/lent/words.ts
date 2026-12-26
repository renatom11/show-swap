// "Give my cards to a vendor for the day": what the two people read about a card. Pure. What both said and when, and never a word about whose fault anything is.
import { isNoBooth } from "@/lib/floormap";

export interface LentLine {
  id: number; title: string;
  /** Of the two people: the vendor for the owner, the owner for the vendor. "" when that account is gone. */
  other: string;
  /** Where the table is now, or was. */
  booth: string;
  state: "in" | "sold" | "traded" | "back";
  /** How it lies in the case, while it is in one. */
  status: "available" | "reserved" | "sold" | "traded" | null; away: boolean;
  /** The buyer has it in their cards. */
  given: boolean;
  /** Clock times, "" when it has not happened. */
  put: string; asked: string; owner: string; vendor: string; moved: string;
  /** The one of the two who has not said that it is back says that it is not. */
  no: string;
  /** Vendor: the whole cert number. "" when there is none, or it is over. */
  cert: string;
  /** Its page in the case. "" when it is in none. */
  href: string;
  /** Who can still end it: one alone, after the show or when the other account is gone. */
  alone: boolean;
  /** Whether they can write to each other. */
  reach: boolean;
}
export const atBooth = (booth: string) => (isNoBooth(booth) ? "" : ` at ${booth}`);

/** The owner's one line. */
export function ownerWords(l: LentLine): string {
  if (l.state === "back") return "Back with you";
  if (l.state !== "in") return l.given ? `${l.state === "sold" ? "Sold" : "Traded"}, and the buyer has it` : `${l.state === "sold" ? "Sold" : "Traded"}, see the vendor`;
  if (l.owner && l.status === "reserved" && !l.no) return "You have it, but somebody has it on hold there";
  if (l.owner) return l.no ? "You say you have it, they say you don’t" : "You have it again";
  if (l.vendor) return l.no ? "They say you have it, you say you don’t" : "They say you have it again";
  if (!l.other || !l.href) return `It was in the case${atBooth(l.booth)}`;
  if (l.status === "reserved") return `Someone has a hold. In the case${atBooth(l.booth)}`;
  return l.away ? `In the case${atBooth(l.booth)}, marked as not at the show` : `In the case${atBooth(l.booth)}`;
}
export function vendorWords(l: LentLine): string {
  if (l.state === "back") return l.vendor ? "Given back" : "Back with its owner";
  if (l.state !== "in") return `${l.state === "sold" ? "Sold" : "Traded"}${l.given ? ", and the buyer has it" : ""}`;
  if (l.vendor) return l.no ? "You say you gave it back, they say you didn’t" : "You gave it back";
  if (l.owner) return l.no ? "They say it is back, you say it isn’t" : "They say it is back";
  if (l.status === "reserved") return "In your case, on hold";
  return "In your case";
}
/** The owner has it in their hand, and their word is not enough: what they wait for, and what to do without an answer. "" when there is nothing to wait for. */
export function waitWords(l: LentLine): string {
  const who = l.other || "the vendor", ask = l.reach ? `write to ${who} or go to the table` : "go to the table";
  if (l.state === "in" && l.owner && l.status === "reserved") return `Somebody has it on hold. It leaves the case, and you can trade it, when ${who} ends the hold or says too that you have it. No answer? You can ${ask}. When the show is over, your word is enough.`;
  if ((l.state === "sold" || l.state === "traded") && !l.given) return `Do you still have it in your hand? Only ${who} can take “${l.state}” back: ${ask}. No answer? Write to the organizer of the show.`;
  return "";
}
/** What both said, and when. The oldest first. `mine`: the reader is the owner. */
export function lentStory(l: LentLine, mine: boolean): string[] {
  const other = l.other || "The other person";
  return [
    `You both said yes at ${l.put}.`,
    l.moved && (l.state === "sold" || l.state === "traded") ? `Marked ${l.state} at ${l.moved}.` : "",
    l.asked ? (mine ? `You asked for it back at ${l.asked}.` : `${other} asked for it back at ${l.asked}.`) : "",
    l.vendor ? (mine ? `${other} said at ${l.vendor} that they gave it back.` : `You said at ${l.vendor} that you gave it back.`) : "",
    l.owner ? (mine ? `You said at ${l.owner} that you have it.` : `${other} said at ${l.owner} that they have it.`) : "",
    l.state === "in" && l.vendor && !l.owner ? l.no ? (mine ? `You said at ${l.no} that you don’t have it.` : `${other} said at ${l.no} that they don’t have it.`) : (mine ? "You have not said so yet." : `${other} has not said so yet.`) : "",
    l.state === "in" && l.owner && !l.vendor ? l.no ? (mine ? `${other} said at ${l.no} that it is still in the case.` : `You said at ${l.no} that it is still in your case.`) : (mine ? `${other} has not said so yet.` : "You have not said so yet.") : "",
  ].filter(Boolean);
}
/** "2 cards here are not yours" */
export const notYours = (n: number) => (n === 1 ? "1 card here is not yours" : `${n} cards here are not yours`);

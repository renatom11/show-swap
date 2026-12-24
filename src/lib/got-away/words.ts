// The sentences of "The ones that got away". No database in sight, so every one can be tested. They say what is written down and no
// more: a sale at the table may never have been noted, so a card is "not marked sold", never "still there".
import { formatDateRange } from "@/lib/format";

/** What somebody did about a card, the surest sign that they wanted it first. */
export const CLOSE = ["held", "came", "unanswered", "refused", "off", "trade", "message", "eyes", "bring", "compared", "saved", "walk"] as const;
export type Close = (typeof CLOSE)[number];

const DID: Record<Close, string> = {
  held: "It was on hold for you.",
  came: "You came for your hold and left without it.",
  unanswered: "You asked for a hold and got no answer.",
  refused: "You asked for a hold and it did not work out.",
  off: "Your hold was called off.",
  trade: "You offered a trade for it.",
  message: "You asked about it in a message.",
  eyes: "You asked somebody to look at it for you.",
  bring: "You asked them to bring it.",
  compared: "You compared it with other copies.",
  saved: "You put it on your walk.",
  walk: "It was on your walk.",
};

export interface Where { name: string; city: string; starts_on: string; ends_on: string; live: boolean }
/** "Great Lakes Expo, Jan 9–10 in Lansing" */
export function whereText(s: Where): string {
  return `${s.name}, ${s.live ? "on now" : formatDateRange(s.starts_on, s.ends_on)}${s.city ? ` in ${s.city}` : ""}`;
}

export type Now =
  /** In the same vendor's case at a show that is on or to come. */
  | { is: "listed"; show: Where; home: boolean; held: boolean }
  /** Not marked sold, and the vendor is signed up for a show where the card is not on their list. */
  | { is: "coming"; show: Where }
  /** `on`: they are at a show right now, without it. `far`: the shows they are signed up for are all ones this person marked as too far. */
  | { is: "quiet"; on: Where | null; far: boolean }
  | { is: "gone"; how: "sold" | "traded" };

/** `other`: the same card, another copy, at a show to come. When the vendor has that one too, it says all there is to say about where they will be. */
export function awayText(did: Close, now: Now, vendor: string, other: (Where & { vendor: string }) | null): string {
  const out = [DID[did]];
  if (now.is === "listed") out.push(`${vendor} lists it for ${whereText(now.show)}${now.home ? ", but as staying home" : now.held ? ". It is on hold there right now" : ""}.`);
  else if (now.is === "coming") out.push(`It is not marked sold. ${vendor} is signed up for ${whereText(now.show)}, and it is not in their case there yet.`);
  else {
    const theirs = other?.vendor === vendor;
    if (theirs && now.is !== "gone") out.push("It is not marked sold.");
    else out.push(now.is === "gone" ? `It is gone: ${vendor} marked it ${now.how}.` : `It is not marked sold. ${now.on ? `${vendor} is at ${whereText(now.on)}, and it is not in their case there` : now.far ? `${vendor} is only signed up for shows you marked as too far` : `We know of no coming show for ${vendor}`}.`);
    if (other) out.push(theirs ? `${vendor} lists the same card for ${whereText(other)}.` : `The same card is listed at ${whereText(other)}.`);
    else if (now.is === "gone") out.push("We see no other one listed at a coming show.");
  }
  return out.join(" ");
}

/** For the vendor: how many people did more than walk past, and that the card is not marked sold. */
export function closeText(cards: readonly { name: string; people: number }[]): string {
  if (cards.length === 1) return `${cards[0].people} people had the ${cards[0].name} on hold, asked about it or put it on their walk, and it is not marked sold. Bring it next time if you still can.`;
  const each = cards.map((c, i) => `${c.name} (${c.people}${i ? "" : " people"})`);
  return `People had these on hold, asked about them or put them on their walk, and none is marked sold: ${each.slice(0, -1).join(", ")} and ${each.at(-1)}. Bring them next time if you still can.`;
}

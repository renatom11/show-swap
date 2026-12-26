// "Two behind the table": what a helper may do at somebody's table, and what the two phones say to each other. Pure: for the pages, the
// phone's queue and the server (src/lib/data/helping.ts).

/**
 * THE RULE. This is everything a helper may do, and whatever is not in it they may not: no other page, action or address of the site knows
 * that somebody helps, so there they are an ordinary visitor. Not here on purpose: what was paid, the collection beyond this case, messages,
 * the want list, trade offers, importing, the account, other shows, what the vendor buys, adding or removing a card, a card that is at home
 * or not for sale, lots and three-way trades, and taking a handover back. No price anywhere either: about money there is only "Call me".
 */
const HELPER_MAY = {
  look: "Find a card in the case, and where it lies. Read that a customer has a question about a card, not who asks or what",
  hold: "Say yes or no when somebody asks to hold a card",
  aside: "Put a card aside for somebody at the table, and read for whom one is, until the doors close",
  free: "Let one of those go",
  sold: "Mark a card sold",
  traded: "Mark a card traded",
  back: "Undo that, as long as nobody has touched the card since",
  floor: "Move a card to the floor",
  behind: "Move a card behind the case",
  offer: "See how many people look for a card that somebody wants to sell, and which tables have one. Buying it is the vendor's",
  give: "Show the buyer the handover code of a card they marked",
  away: "Say that the table is empty for a few minutes",
  here: "Say that somebody is there again",
  line: "Call the next number of the people who wait at the table, and give one to somebody without a phone",
  ask: "Ask the vendor one of a few ready questions about a card",
} as const;
export type HelpAct = keyof typeof HELPER_MAY;
export function helperMay(act: unknown): act is HelpAct {
  return typeof act === "string" && Object.hasOwn(HELPER_MAY, act);
}

export const ASKS = {
  trade: { ask: "Is this one for trade?", yes: "Yes, trade is fine", no: "No, not for trade" },
  promised: { ask: "Is it promised to somebody?", yes: "Yes, it is promised", no: "No, it is free" },
  out: { ask: "Can I take it out of the case?", yes: "Yes, take it out", no: "No, leave it in" },
  call: { ask: "Please call me", yes: "Calling you now", no: "I can’t call now" },
} as const;
export type HelpAsk = keyof typeof ASKS;
export type HelpReply = "yes" | "no" | "coming";
export const isAsk = (v: unknown): v is HelpAsk => typeof v === "string" && Object.hasOwn(ASKS, v);
export const COMING = "I’m coming";
export const replyWords = (ask: HelpAsk, reply: HelpReply) => (reply === "coming" ? COMING : ASKS[ask][reply]);
/** With words before it: "Dana: yes, trade is fine". */
export const low = (s: string) => (/^I\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** How long the table can be empty from here. For longer the vendor says so. */
export const EMPTY_FOR = [5, 15, 30] as const;
/** A question that did not get through for this long is not asked any more: whoever wanted to know has walked on. */
export const ASK_FOR_MS = 10 * 60_000;

/** Of a tap: "close red cap". No longer than a word for whom and when they are back. */
export const MAX_SAY = 50;
/** What a phone sends. `help`: the number of this helper at this table. `ref`: a card of the case, a hold, or 0. `say`: "yes", "no", a question, minutes. */
export interface HelpTap { help: number; act: HelpAct; ref: number; say: string; /** They were told that a hold ends with it. */ sure: boolean; /** Names the tap, so that sending it twice is the same as once. */ tap: string }

export type HelpDid = "sold" | "traded" | "back" | "yes" | "no" | "floor" | "behind" | "away" | "here" | "ask";
/** "marked Lugia sold", after a name. */
export function didWords(did: HelpDid, title: string): string {
  switch (did) {
    case "sold": return `marked ${title} sold`;
    case "traded": return `marked ${title} traded`;
    case "back": return `put ${title} back on sale`;
    case "yes": return `said yes to a hold on ${title}`;
    case "no": return `said no to a hold on ${title}`;
    case "floor": return `moved ${title} to the floor`;
    case "behind": return `moved ${title} behind the case`;
    case "away": return "said that the table is empty for a while";
    case "here": return "said that somebody is at the table again";
    case "ask": return `asked about ${title}`;
  }
}

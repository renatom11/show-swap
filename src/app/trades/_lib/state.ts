import type { BadgeTone } from "@/components/ui";
import type { TradeView } from "@/lib/data";

export interface TradeState { tone: BadgeTone; label: string; detail: string; /** Agreed, or refused: shown as a sign too. */ yes?: boolean; /** Instead of the label, where there is room for a few words. */ short?: string }

/** The answer to "We swapped the cards" and to "Trade done". Whoever said it first asks for this tap while the two stand together. */
export const YES_SWAPPED = "Yes, we swapped", NOT_SWAPPED = "No, we did not swap";
export const askThem = (...who: string[]): string => `Now ask ${who.join(" and ")} to tap “${YES_SWAPPED}” on their own ${who.length > 1 ? "phones" : "phone"}, while you stand together.`;

/** After an agreed trade was stopped by somebody else. */
export const THEY_HAVE = { ask: "Do they have your card already?", askMany: "Do they have your cards already?", one: "They have my card", many: "They have my cards" };
export const NOT_COUNTED = "ShowSwap counts no trade as long as you do not agree.";

/** They have said it, and the other one has not. */
export const waitsForYes = (t: TradeView): boolean => !t.left && !t.wrong.standing && (t.i_am_vendor ? t.status === "completed" && !t.says && !t.added : t.status === "accepted" && t.says === "yes");

/** What a trade means right now, in words, for the person looking at it. */
export function tradeState(t: TradeView): TradeState {
  const place = t.booth ? `booth ${t.booth}` : t.i_am_vendor ? "your table" : `${t.vendor_name}’s table`;
  const theirs = t.wrong.standing ? "" : t.left ? "This person has left ShowSwap and cannot answer any more." : `${t.other_name} has not answered yet.`;
  // They said it first, and the vendor said no.
  if (t.split && t.says !== "no") return { tone: "neutral", label: "Not counted", detail: `${t.i_am_vendor ? `${t.other_name} says you swapped the cards. You said you did not.` : `You said you swapped the cards. ${t.vendor_name} says you did not.`} ${NOT_COUNTED}` };
  switch (t.status) {
    case "pending":
      return t.i_proposed
        ? { tone: "reserved", label: "Waiting for an answer", detail: `${t.other_name} has your ${t.version > 1 ? "counter-offer" : "proposal"}.` }
        : { tone: "reserved", label: "Needs your answer", detail: `${t.other_name} ${t.version > 1 ? "sent back different cards" : "wants to trade"}.` };
    case "accepted":
      // They said it first. It stays agreed until the vendor has answered.
      if (t.says === "yes") return t.i_am_vendor ? { tone: "reserved", label: `${t.other_name} says you swapped the cards`, short: "Needs your answer", detail: "Is that right? You can answer below." } : { tone: "reserved", label: "You say you swapped", detail: theirs };
      return { tone: "sale", yes: true, label: `Agreed: meet at ${place}`, detail: t.i_am_vendor ? `You are holding your side for ${t.other_name}.` : `${t.vendor_name} is holding their side for you.` };
    case "declined":
      return { tone: "sold", yes: false, label: "Declined", detail: t.i_proposed ? `${t.other_name} said no to this one.` : "You said no to this one." };
    case "withdrawn":
      return { tone: "neutral", label: "Taken back", detail: t.i_proposed ? "You took this back." : `${t.other_name} took this back.` };
    case "countered":
      return { tone: "neutral", label: "Countered", detail: t.i_proposed ? `${t.other_name} sent back different cards.` : "You sent back different cards." };
    case "cancelled":
      if (t.undone) return { tone: "neutral", label: "Given back", detail: "You both have your own cards again. This trade does not count." };
      if (t.says === "no" && !t.back && t.wrong.agreed) return { tone: "neutral", label: "Not counted", detail: `You both say that it was another card, and ${t.i_am_vendor ? `${t.other_name} says` : "you say"} that you did not swap. ShowSwap does not count this trade.` };
      if (t.back) return { tone: "neutral", label: "Not swapped", detail: `${t.i_am_vendor ? "You have" : `${t.vendor_name} has`} taken back the answer that you swapped the cards. You both say now that you did not.` };
      if (t.says === "no") return { tone: "neutral", label: "Not counted", detail: `${t.i_am_vendor ? `You said you swapped the cards. ${t.other_name} says you did not.` : `${t.vendor_name} says you swapped the cards. You said you did not.`}${t.stands ? ` ${t.i_am_vendor ? "You answered" : `${t.vendor_name} answered`}: you did swap.` : ""} ${NOT_COUNTED}` };
      if (t.out.standing) return { tone: "neutral", label: "Stopped", detail: `${t.out.mine ? `You say that ${t.other_name} has your ${t.give.length > 1 ? "cards" : "card"}.` : `${t.other_name} says that you have their ${t.get.length > 1 ? "cards" : "card"}.`} The trade does not count.` };
      return { tone: "neutral", label: "Stopped", detail: "The cards are no longer held for this trade." };
    case "completed":
      if (t.gave.standing) return { tone: "reserved", label: "Traded, and given back?", ...(t.gave.asked && !t.gave.asked.no && { short: "Needs your answer" }), detail: t.gave.mine?.no || t.gave.asked?.no ? "You do not agree whether you have your own cards again. Until you do, the trade counts." : t.gave.asked ? `${t.other_name} says so. You can answer below.` : t.gave.mine ? (t.left ? "You say so, and nobody can answer any more." : `You say so. ${t.other_name} has not answered yet.`) : "Not everybody has their own card again." };
      if (t.says === "yes" || t.added) return { tone: "trade", label: "Traded", detail: "You both say you swapped the cards." };
      // Only one of the two has said so.
      return t.i_am_vendor ? { tone: "trade", label: "Traded", detail: `You said you swapped the cards. ${theirs}`.trim() } : { tone: "reserved", label: `${t.vendor_name} says you swapped the cards`, short: "Needs your answer", detail: "Is that right? You can answer below." };
  }
}

/** The line shown in the conversation for a step that is not a proposal. */
const EVENT_TEXT: Record<string, string> = {
  accepted: "agreed to the trade",
  declined: "declined the trade",
  withdrawn: "took the trade back",
  cancelled: "stopped the trade",
  completed: "marked the trade as done",
  did_not: "said that you did not swap",
  stands: "answered that you did swap",
  did: "said that you did swap after all",
  swapped: "said that you swapped the cards",
  not_yet: "said that you did not swap",
  unsay: "took back that you swapped",
  back: "took back that you swapped",
  has: "said that the other one has their card",
  has_it: "said that they have it",
  has_not: "said that they do not have it",
  got_back: "said that they have their card back",
  wrong: "said that they got another card than agreed",
  wrong_yes: "said that it was another card",
  wrong_no: "said that it was the right card",
  settled: "said that it is settled",
  gave_back: "gave a card back",
  gave_all: "gave back what they got",
  both_back: "said that you both have your own cards again",
  says_gave: "said that a card was given back",
  says_both: "said that you both have your own cards again",
  have_again: "said yes: they have it again",
  not_again: "said no to that",
  claim_off: "took back what they said about the cards",
  have_own: "said that they have their own card again",
};
export function tradeEventText(event: string, who: string): string {
  return `${who} ${EVENT_TEXT[event] ?? "changed the trade"}.`;
}

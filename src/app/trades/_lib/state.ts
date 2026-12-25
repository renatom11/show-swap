import type { BadgeTone } from "@/components/ui";
import type { TradeView } from "@/lib/data";

export interface TradeState { tone: BadgeTone; label: string; detail: string; /** Agreed, or refused: shown as a sign too. */ yes?: boolean; /** Instead of the label, where there is room for a few words. */ short?: string }

/** What a trade means right now, in words, for the person looking at it. */
export function tradeState(t: TradeView): TradeState {
  const place = t.booth ? `booth ${t.booth}` : t.i_am_vendor ? "your table" : `${t.vendor_name}’s table`;
  switch (t.status) {
    case "pending":
      return t.i_proposed
        ? { tone: "reserved", label: "Waiting for an answer", detail: `${t.other_name} has your ${t.version > 1 ? "counter-offer" : "proposal"}.` }
        : { tone: "reserved", label: "Needs your answer", detail: `${t.other_name} ${t.version > 1 ? "sent back different cards" : "wants to trade"}.` };
    case "accepted":
      // They said it first. It stays agreed until the vendor has answered.
      if (t.says === "yes") return t.i_am_vendor ? { tone: "reserved", label: `${t.other_name} says the cards changed hands`, short: "Needs your answer", detail: "Is that right? You can answer below." } : { tone: "reserved", label: "You say it is done", detail: `${t.vendor_name} has not answered yet.` };
      return { tone: "sale", yes: true, label: `Agreed: meet at ${place}`, detail: t.i_am_vendor ? `You are holding your side for ${t.other_name}.` : `${t.vendor_name} is holding their side for you.` };
    case "declined":
      return { tone: "sold", yes: false, label: "Declined", detail: t.i_proposed ? `${t.other_name} said no to this one.` : "You said no to this one." };
    case "withdrawn":
      return { tone: "neutral", label: "Taken back", detail: t.i_proposed ? "You took this back." : `${t.other_name} took this back.` };
    case "countered":
      return { tone: "neutral", label: "Countered", detail: t.i_proposed ? `${t.other_name} sent back different cards.` : "You sent back different cards." };
    case "cancelled":
      if (t.says === "no") return { tone: "neutral", label: "Not counted", detail: `${t.i_am_vendor ? `You said the cards changed hands. ${t.other_name} says that did not happen.` : `${t.vendor_name} says the cards changed hands. You said that did not happen.`}${t.stands ? ` ${t.i_am_vendor ? "You answered" : `${t.vendor_name} answered`}: it did happen.` : ""} This counts for nobody.` };
      return { tone: "neutral", label: "Called off", detail: "The cards are no longer held for this trade." };
    case "completed":
      if (t.says === "yes" || t.added) return { tone: "trade", label: "Traded", detail: "You both say the cards changed hands." };
      // Only one of the two has said so.
      return t.i_am_vendor ? { tone: "trade", label: "Traded", detail: `You said the cards changed hands. ${t.other_name} has not answered yet.` } : { tone: "reserved", label: `${t.vendor_name} says the cards changed hands`, short: "Needs your answer", detail: "Is that right? You can answer below." };
  }
}

/** The line shown in the conversation for a step that is not a proposal. */
const EVENT_TEXT: Record<string, string> = {
  accepted: "agreed to the trade",
  declined: "declined the trade",
  withdrawn: "took the trade back",
  cancelled: "called off the trade",
  completed: "marked the trade as done",
  did_not: "said that the trade did not happen",
  stands: "answered that the trade did happen",
  did: "said that the trade did happen after all",
  swapped: "said that you swapped the cards",
  not_yet: "said that you did not swap",
  unsay: "took back that you swapped",
};
export function tradeEventText(event: string, who: string): string {
  return `${who} ${EVENT_TEXT[event] ?? "changed the trade"}.`;
}

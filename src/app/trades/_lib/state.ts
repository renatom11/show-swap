import type { BadgeTone } from "@/components/ui";
import type { TradeView } from "@/lib/data";

export interface TradeState { tone: BadgeTone; label: string; detail: string; /** Agreed, or refused: shown as a sign too. */ yes?: boolean }

/** What a trade means right now, in words, for the person looking at it. */
export function tradeState(t: TradeView): TradeState {
  const place = t.booth ? `booth ${t.booth}` : t.i_am_vendor ? "your table" : `${t.vendor_name}’s table`;
  switch (t.status) {
    case "pending":
      return t.i_proposed
        ? { tone: "reserved", label: "Waiting for an answer", detail: `${t.other_name} has your ${t.version > 1 ? "counter-offer" : "proposal"}.` }
        : { tone: "reserved", label: "Needs your answer", detail: `${t.other_name} ${t.version > 1 ? "sent back different cards" : "wants to trade"}.` };
    case "accepted":
      return { tone: "sale", yes: true, label: `Agreed: meet at ${place}`, detail: t.i_am_vendor ? `You are holding your side for ${t.other_name}.` : `${t.vendor_name} is holding their side for you.` };
    case "declined":
      return { tone: "sold", yes: false, label: "Declined", detail: t.i_proposed ? `${t.other_name} said no to this one.` : "You said no to this one." };
    case "withdrawn":
      return { tone: "neutral", label: "Withdrawn", detail: t.i_proposed ? "You took this back." : `${t.other_name} took this back.` };
    case "countered":
      return { tone: "neutral", label: "Countered", detail: t.i_proposed ? `${t.other_name} sent back different cards.` : "You sent back different cards." };
    case "cancelled":
      return { tone: "neutral", label: "Called off", detail: "The cards are no longer held for this trade." };
    case "completed":
      return { tone: "trade", label: "Traded", detail: "The cards changed hands at the table." };
  }
}

/** The line shown in the conversation for a step that is not a proposal. */
const EVENT_TEXT: Record<string, string> = {
  accepted: "agreed to the trade",
  declined: "declined the trade",
  withdrawn: "withdrew the proposal",
  cancelled: "called off the trade",
  completed: "marked the trade as done",
};
export function tradeEventText(event: string, who: string): string {
  return `${who} ${EVENT_TEXT[event] ?? "changed the trade"}.`;
}

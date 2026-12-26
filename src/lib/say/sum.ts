// "If somebody names a sum": what somebody does who has never sold a card, on "Found a box of cards?" and above a search that asks for it. It
// judges nobody and has no figure in it: ShowSwap never says whether an offer is fair.
export const NAMES_A_SUM = "If somebody names a sum";
export const SUM = [
  "Ask: is that for everything? What would you give for the best ones alone?",
  "Write it down with the booth number, and go to the next table.",
  "Two different sums? Ask if both are for the same cards. One may be for everything, and the other only for the best ones.",
  "You can go back to the first table, but it need not still hold its offer. Ask again before you count on it.",
  "A dealer has to sell them again, so an offer is normally below recent sales. Ask how they got to the sum.",
  "Ask how you are paid before you say yes. Count on a sale being final.",
] as const;
/** Under a message that asked a table about a box, once it is sent. */
export const AFTER_ASKING = "The answer comes under Inbox here. No email is sent. No answer? Just go over.";

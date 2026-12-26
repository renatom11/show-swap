import { soldOnEbay } from "@/lib/pricing/types";

/** Under a search for one card that nobody here has: whoever typed it is perhaps holding it. The same link as on the page of a card. */
export const SoldLately = ({ q, className }: { q: string; className?: string }) => (
  <p className={className} data-sold-lately>
    <b>Is it your card?</b>{" "}
    <a href={soldOnEbay(q)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See what it sold for lately<span className="sr-only"> on eBay (opens in a new tab)</span></a>
    <span className="block">On eBay. Is it in a hard case? Compare the same number on the label.</span>
  </p>
);

/** Under "What is a card worth?", where no card was typed: the same place, and what to type there. */
export const SoldCards = ({ className }: { className?: string }) => (
  <p className={className} data-sold-cards>
    <a href={soldOnEbay("trading card")} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See what cards sold for lately<span className="sr-only"> on eBay (opens in a new tab)</span></a>
    <span className="block">On eBay. There, type what is on the card: the name, the year, the brand and the number. In a hard case, type what is on the label.</span>
  </p>
);

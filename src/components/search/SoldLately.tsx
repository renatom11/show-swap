import { soldOnEbay } from "@/lib/pricing/types";

/** Under a search for one card that nobody here has: whoever typed it is perhaps holding it. The same link as on the page of a card. */
export const SoldLately = ({ q, className }: { q: string; className?: string }) => (
  <p className={className} data-sold-lately>
    <b>Is it your card?</b>{" "}
    <a href={soldOnEbay(q)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See what it sold for lately<span className="sr-only"> on eBay (opens in a new tab)</span></a>
    <span className="block">On eBay. Is it in a hard case? Compare the same number on the label.</span>
  </p>
);

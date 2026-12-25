import { cx } from "./cx";

/** How to find a fair number where ShowSwap has none, and what to say to a low offer. No number and no percentage stands in it. */
export function FairNumber({ className }: { className?: string }) {
  return (
    <div className={cx("space-y-2", className)} data-fair>
      <p>Look at what the same card, in the same condition, <b>sold</b> for lately, not what people ask. Take the middle of a few. Somebody who buys to sell again normally offers less than that. How much less is up to the two of you.</p>
      <p>Offer too low? Say: “I would like to look at sold ones first”, or “I will ask a second table.” You can always say no.</p>
    </div>
  );
}

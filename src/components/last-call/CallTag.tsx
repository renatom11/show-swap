import { cx } from "@/components/cx";
import { LAST_CALL_PHRASE } from "@/lib/last-call";

/** The vendor says so about a card, today, until the doors close. The only wording there is for it. */
export function CallTag({ className }: { className?: string }) {
  return <span className={cx("inline-block w-fit rounded bg-both-bg px-1.5 py-0.5 text-xs leading-4 font-bold text-both-fg", className)}>{LAST_CALL_PHRASE}</span>;
}

import { cx } from "@/components/cx";

/** On a card that goes together with others. `booth`: where the card is shown without its vendor's case around it. */
export function LotTagLine({ size, booth, className }: { size: number; booth?: string; className?: string }) {
  return <span className={cx("inline-block w-fit rounded bg-both-bg px-1.5 py-0.5 text-xs leading-4 font-bold text-both-fg", className)}>In a lot of {size}{booth ? ` at ${booth}` : ""}</span>;
}

import { cx } from "@/components/cx";
import { cardTable } from "@/lib/booths";

export interface BoothTagProps {
  /** e.g. "B14". An empty string shows "TBA". */
  booth: string;
  /** sm: inline chip. lg: the stacked placard. */
  size?: "sm" | "lg";
  className?: string;
  /** It stands beside a card: of a vendor with several tables it says to ask, as long as they have not said which one it is on. */
  card?: boolean;
  /** "B10": where the table was earlier today. It stands behind the placard, in words. */
  was?: string;
}
/** The number placard on a vendor's table. */
export function BoothTag({ booth: given, size = "sm", className, card, was }: BoothTagProps) {
  const booth = card ? cardTable(given) : given, long = booth !== given;
  const number = booth.trim() || "TBA";
  if (size === "lg") {
    return (
      <span className={cx("inline-flex max-w-full min-w-16 shrink-0 flex-col items-center rounded-md text-center bg-ink px-2.5 py-2 text-bg", className)}>
        <span className="text-xs leading-none font-semibold">Booth</span>
        <span className="type-number mt-1 text-3xl leading-none">{number}</span>
      </span>
    );
  }
  const tag = (
    <span className={cx("inline-flex items-baseline gap-1 rounded bg-ink px-1.5 py-0.5 text-bg", !long && "shrink-0 max-[15rem]:shrink max-[15rem]:flex-wrap", className)}>
      <span className="text-xs leading-5 font-semibold">Booth</span>
      <span className="type-number text-base leading-5">{number}</span>
    </span>
  );
  return was ? <>{tag}<span className="text-sm font-bold wrap-anywhere">was {was}</span></> : tag;
}

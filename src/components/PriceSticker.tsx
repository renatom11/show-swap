import { cx } from "@/components/cx";
import { formatPrice } from "@/components/format";
import type { Intent } from "@/lib/types";

export interface PriceStickerProps {
  cents: number | null;
  /** A "pc" card never shows a price. */
  intent?: Intent;
  size?: "sm" | "md" | "lg";
  className?: string;
}
export function PriceSticker({ cents, intent, size = "md", className }: PriceStickerProps) {
  const pc = intent === "pc";
  return (
    <span
      className={cx(
        "type-number inline-block rounded-[3px] whitespace-nowrap",
        { sm: "px-1.5 text-base leading-6", md: "px-2 text-xl leading-7", lg: "px-3 text-4xl leading-12" }[size],
        pc ? "bg-pc-bg text-pc-fg" : cents === null ? "bg-white text-on-sticker ring-1 ring-black/25" : "bg-sticker text-on-sticker",
        className,
      )}
    >
      {pc ? "PC" : formatPrice(cents)}
    </span>
  );
}

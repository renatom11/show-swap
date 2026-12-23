import type { ReactNode } from "react";
import { cx } from "@/components/cx";

export type BadgeTone = "neutral" | "sale" | "trade" | "both" | "pc" | "reserved" | "sold";
const TONE: Record<BadgeTone, string> = {
  neutral: "bg-neutral-bg text-neutral-fg",
  sale: "bg-sale-bg text-sale-fg",
  trade: "bg-trade-bg text-trade-fg",
  both: "bg-both-bg text-both-fg",
  pc: "bg-pc-bg text-pc-fg",
  reserved: "bg-reserved-bg text-reserved-fg",
  sold: "bg-sold-bg text-sold-fg",
};

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}
export function Badge({ tone = "neutral", icon, children, className }: BadgeProps) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs leading-4 font-bold", TONE[tone], className)}>
      {icon}
      <span>{children}</span>
    </span>
  );
}

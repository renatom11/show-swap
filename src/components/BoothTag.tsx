import { cx } from "@/components/cx";

export interface BoothTagProps {
  /** e.g. "B14". An empty string shows "TBA". */
  booth: string;
  /** sm: inline chip. lg: the stacked placard. */
  size?: "sm" | "lg";
  className?: string;
}
/** The number placard on a vendor's table. */
export function BoothTag({ booth, size = "sm", className }: BoothTagProps) {
  const number = booth.trim() || "TBA";
  if (size === "lg") {
    return (
      <span className={cx("inline-flex min-w-16 shrink-0 flex-col items-center rounded-md bg-ink px-2.5 py-2 text-bg", className)}>
        <span className="text-xs leading-none font-semibold">Booth</span>
        <span className="type-number mt-1 text-3xl leading-none">{number}</span>
      </span>
    );
  }
  return (
    <span className={cx("inline-flex shrink-0 items-baseline gap-1 rounded bg-ink px-1.5 py-0.5 text-bg", className)}>
      <span className="text-xs leading-5 font-semibold">Booth</span>
      <span className="type-number text-base leading-5">{number}</span>
    </span>
  );
}

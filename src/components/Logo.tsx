import { cx } from "@/components/cx";

export interface LogoProps {
  className?: string;
}
/** Two cards changing places, and the wordmark. */
export function Logo({ className }: LogoProps) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 26 26" className="h-[1.3em] w-auto" aria-hidden="true">
        <rect x="2.5" y="1.5" width="13" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <rect x="10" y="6" width="14" height="19" rx="2.5" fill="#ffe23d" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <span className="font-extrabold tracking-tight [font-stretch:120%]">ShowSwap</span>
    </span>
  );
}

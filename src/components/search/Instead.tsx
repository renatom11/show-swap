import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { properLabel } from "@/lib/search/label";

export interface InsteadProps {
  /** What was typed. */
  q: string;
  /** What is shown for it (Meant.q). */
  meant: string;
  /** The way back: the same page searching for exactly what was typed, or what to do on a phone. */
  back: string | (() => void);
  /** Only the names in it were understood (src/lib/search/named.ts). */
  named?: boolean;
  /** The same card is here, only not in that grade: otherGrades in @/lib/search/worth. */
  grades?: string;
  className?: string;
}
export const ONLY_NAMED = " The other words were not used.";
/** A guess always says that it is one. */
export function Instead({ q, meant, back, named, grades, className }: InsteadProps) {
  const link = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
  const label = <>Only “{q}”</>;
  return (
    <p className={cx("flex flex-wrap items-center gap-x-3 leading-snug", className)} data-instead>
      {grades ? <b className="min-w-0 wrap-anywhere">{grades}</b> : <span className="min-w-0 wrap-anywhere">Nothing for “{q}”. Showing <b>{properLabel(meant)}</b>.{named && ONLY_NAMED}</span>}
      {typeof back === "string" ? <Link href={back} className={link}>{label}</Link> : <button type="button" onClick={back} className={link}>{label}</button>}
    </p>
  );
}

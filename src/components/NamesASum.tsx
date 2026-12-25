import { cx } from "./cx";
import { NAMES_A_SUM, SUM } from "@/lib/say/sum";

/** One line to open. `open`: it is what they asked for. */
export function NamesASum({ open, className }: { open?: boolean; className?: string }) {
  return (
    <details open={open} className={cx("max-w-2xl", className)} data-sum>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">{NAMES_A_SUM}</summary>
      <ul className="mt-1 mb-2 space-y-2 leading-snug">{SUM.map((t) => <li key={t}>{t}</li>)}</ul>
    </details>
  );
}

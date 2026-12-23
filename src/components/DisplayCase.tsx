import type { ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";

export interface DisplayCaseProps {
  /** Vendor or case name on the front rail. */
  title: ReactNode;
  booth?: string;
  /** Right side of the rail: a count, a button. */
  aside?: ReactNode;
  className?: string;
  /** Usually <div className="card-grid"> of CardTile. */
  children: ReactNode;
}
/** A vendor's case: metal rail with the booth placard, felt inside. */
export function DisplayCase({ title, booth, aside, className, children }: DisplayCaseProps) {
  return (
    <section className={cx("overflow-hidden rounded-xl border-4 border-line-strong bg-line-strong shadow-case", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-surface px-3 py-3 md:px-4">
        {booth !== undefined && <BoothTag booth={booth} />}
        <h2 className="type-title min-w-0 text-lg wrap-break-word">{title}</h2>
        {aside && <div className="ml-auto text-sm">{aside}</div>}
      </div>
      <div className="felt border-t-4 border-line-strong p-3 md:p-4">{children}</div>
    </section>
  );
}

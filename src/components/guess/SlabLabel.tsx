import type { ReactNode } from "react";
import { cx } from "@/components/cx";

/** The top of a slab, with the note over its label. `grade` is there only once it may be: under a note there is nothing in the page either. */
export function SlabLabel({ name, line, company, grade, fresh }: { name: ReactNode; line: string; company: string; grade?: number; /** It was guessed just now: the note comes off. */ fresh?: boolean }) {
  return (
    <div className="guess-slab relative mx-auto max-w-md rounded-xl border-2 p-3">
      <div className="relative min-h-24 rounded-md">
        <div className={cx("guess-label flex min-h-24 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border-2 px-3 py-2", grade === undefined && "invisible")}>
          <p className="min-w-0 flex-1 basis-36 leading-tight wrap-anywhere"><b className="block">{name}</b>{line && <span className="text-sm">{line}</span>}</p>
          {grade !== undefined && <p className="shrink-0 text-center leading-none"><span className="block text-sm font-bold">{company}</span><span className="type-number text-5xl leading-none">{grade}</span></p>}
        </div>
        {(grade === undefined || fresh) && (
          <div aria-hidden="true" className={cx("guess-note type-display absolute -inset-x-1 -inset-y-1 flex items-center justify-center text-5xl", grade !== undefined && "guess-off")}>?</div>
        )}
      </div>
    </div>
  );
}

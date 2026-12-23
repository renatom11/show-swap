import Link from "@/components/Link";
import { cx } from "@/components/cx";
import type { MissingNotice } from "@/lib/scan/missing";

export interface MissingNoteProps {
  notice: MissingNotice;
  /** The case it is about to go into: the page behind the link offers to go on. */
  forCase?: string;
  /** With several cards on the screen: which one. */
  named?: boolean;
  /** The code did not say which company the slab is from. */
  checkLabel?: boolean;
  /** Nobody is signed in, and the page behind the link is for people with an account. */
  noLink?: boolean;
  className?: string;
}
/** Shown when there is a notice about the very slab on the screen, and only then. No screen says that there is none. */
export function MissingNote({ notice: n, forCase, named, checkLabel, noLink, className }: MissingNoteProps) {
  return (
    <div role="note" aria-label="A notice about this slab" data-missing={n.id} className={cx("rounded-xl border-2 border-line-strong bg-surface px-4 py-3", className)}>
      {named && <p className="font-bold wrap-anywhere">{n.title}</p>}
      <p className="font-bold wrap-anywhere">{checkLabel ? `If the label says ${n.grader}: the owner of that slab says it went missing${n.words.slice(n.words.indexOf("missing") + 7)}` : n.words}</p>
      <p className="text-sm text-muted">It may be a mistake, and it says nothing about whoever has it now.</p>
      {!noLink && <Link href={`/missing/${n.id}${forCase ? `?case=${forCase}` : ""}`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">What you can do</Link>}
    </div>
  );
}

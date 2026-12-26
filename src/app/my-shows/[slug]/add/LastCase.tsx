import Link from "next/link";
import { plural } from "@/components/format";
import { cx } from "@/components/cx";
import { SubmitButton } from "@/components/ui";
import type { LastCase as Last } from "@/lib/data";
import type { CardLocation } from "@/lib/types";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { lastCaseAction } from "../../actions";

const WORDS: [CardLocation, string][] = [["on_floor", "on the floor"], ["behind_case", "behind the case"], ["off_site", "at home"]];
/** The same table at the next show, in one tap. Shown to a vendor with an earlier case while nothing is left in this one. */
export function LastCase({ showId, slug, last, className }: { showId: number; slug: string; last: Last; className?: string }) {
  const where = WORDS.map(([at, words]) => [last.cards.filter((c) => c.location === at).length, words] as const).filter(([n]) => n).map(([n, words]) => `${n} ${words}`);
  // That show is on the same day: its cards cannot come along just like that.
  if (last.pick) return <p className={cx("rounded-xl border-2 border-line-strong bg-surface px-4 py-2", className)} data-pick-from><Link href={`/my-shows/${slug}/add?from=${last.pick}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span className="min-w-0 wrap-anywhere">Pick cards from your {last.name} case</span></Link></p>;
  return (
    <section aria-labelledby="last-case" className={cx("rounded-xl border-2 border-line-strong bg-surface p-4", className)}>
      <h2 id="last-case" className="type-title text-lg">The same cards as last time?</h2>
      <p className="mt-1 mb-3 wrap-anywhere">{plural(last.cards.length, "card")} from {last.name}, each where it was: {where.join(", ")}. What you sold or traded stays out.</p>
      <ActionForm action={lastCaseAction.bind(null, showId)}><SubmitButton pendingLabel="Bringing them over…">Bring over my last case</SubmitButton></ActionForm>
    </section>
  );
}

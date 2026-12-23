import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { CardsIcon } from "@/components/icons";
import { countLine } from "@/lib/best/round";
import type { CopyCount } from "@/lib/data";

/** The one way in, where there are two or more copies of a card: "4 copies at this show, at 3 tables. Look at them all." */
export function CopiesLine({ count, slug, className }: { count: CopyCount | null; slug: string; className?: string }) {
  if (!count) return null;
  const all = count.total;
  return (
    <Link href={`/shows/${slug}/cards/${count.id}/copies`} prefetch={false} className={cx("flex min-h-14 items-center gap-3 rounded-xl border-2 border-line-strong bg-surface px-4 py-2 leading-snug hover:border-ink", className)} data-copies>
      <CardsIcon className="shrink-0" />
      <span className="min-w-0">
        {count.looked ? `You have looked at ${count.looked} of ${all}.` : `${countLine(count.copies)}.`}{" "}
        <b className="underline decoration-2 underline-offset-4">{count.looked > 1 ? "See how they compare" : count.looked ? "Go on" : "Look at them all"}</b>
      </span>
    </Link>
  );
}

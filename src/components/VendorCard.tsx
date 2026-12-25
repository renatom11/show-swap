import Link from "@/components/Link";
import type { ReactNode } from "react";
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { cardsShown } from "@/lib/tables/hall";
import { NO_CARDS } from "@/lib/tables/none";

export interface VendorCardProps {
  name: string;
  booth: string;
  blurb?: string;
  card_count?: number;
  /** The cards it had are all sold or traded. */
  all_gone?: boolean;
  /** There is more at the table than the case lists. */
  partial?: number;
  /** How many of those are at the table, in sight. */
  floor_count?: number;
  href?: string;
  actions?: ReactNode;
  /** Nobody is at the table right now. */
  away?: Away;
  className?: string;
}
export function VendorCard({ name, booth, blurb, card_count, all_gone, partial, floor_count, href, actions, away, className }: VendorCardProps) {
  return (
    <article
      className={cx(
        "relative flex min-w-0 flex-wrap items-start gap-4 rounded-xl border border-line bg-surface p-4",
        href && "hover:border-line-strong has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus",
        className,
      )}
    >
      <BoothTag booth={booth} size="lg" />
      <div className="words-beside">
        <h3 className="type-title text-lg wrap-break-word">
          {href ? <Link href={href} className="outline-none after:absolute after:inset-0">{name}</Link> : name}
        </h3>
        <AwayTag away={away} className="my-0.5" />
        {blurb && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{blurb}</p>}
        {card_count !== undefined && (
          <p className="mt-2 text-sm font-bold tabular-nums">
            {card_count === 0 && partial !== NO_CARDS ? all_gone ? "All sold or traded" : "No cards listed" : cardsShown(card_count, partial)}
            {card_count > 0 && floor_count !== undefined && !partial && `, ${floor_count === card_count && card_count > 1 ? "all" : floor_count.toLocaleString("en-US")} at the table`}
          </p>
        )}
        {actions && <div className="relative z-10 mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </article>
  );
}

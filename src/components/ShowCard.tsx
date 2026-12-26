import Link from "@/components/Link";
import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { standingLine } from "@/lib/tables/hall";
import { dateParts, formatDateRange, type ShowPhase } from "@/components/format";
import type { Show } from "@/lib/types";

export interface PhasePillProps {
  phase: ShowPhase;
  className?: string;
  /** Show.called_off: its organizer says that it does not take place. */
  off?: string;
}
export function PhasePill({ phase, className, off }: PhasePillProps) {
  if (off && phase !== "past") return <span className={cx("inline-flex shrink-0 items-center rounded-full bg-reserved-bg px-2.5 py-1 text-xs leading-none font-bold text-reserved-fg", className)}>Called off</span>;
  const style = {
    live: "bg-primary text-on-primary",
    upcoming: "bg-trade-bg text-trade-fg",
    past: "bg-neutral-bg text-neutral-fg",
  }[phase];
  return (
    <span className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-bold", style, className)}>
      {phase === "live" && <span className="size-2 rounded-full bg-current" />}
      {{ live: "Open now", upcoming: "Upcoming", past: "Past" }[phase]}
    </span>
  );
}

export interface ShowCardProps {
  show: Pick<Show, "name" | "venue" | "city" | "region" | "starts_on" | "ends_on"> & { called_off?: string; table_count?: number };
  /** Get it from showPhase() in @/components/format. */
  phase: ShowPhase;
  vendor_count?: number;
  card_count?: number;
  /** Tables with a card in their case, for a show that says how many tables it has (hallOf). */
  joined?: number;
  href?: string;
  /** Another organizer has a show with this name: which one this is not (listedApart). */
  apart?: string;
  /** Under the counts. Buttons in it work although the whole card is a link. */
  children?: ReactNode;
  className?: string;
}
export function ShowCard({ show, phase, vendor_count, card_count, joined = 0, href, apart, children, className }: ShowCardProps) {
  const start = dateParts(show.starts_on);
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const counts = vendor_count !== undefined && standingLine(joined, show.table_count ?? 0, vendor_count, card_count ?? 0, phase);
  return (
    <article
      className={cx(
        "relative flex min-w-0 overflow-hidden rounded-xl border border-line bg-surface",
        href && "hover:border-line-strong has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cx("flex w-[min(5rem,25vw)] shrink-0 flex-col items-center justify-center py-4 md:w-24", phase === "past" ? "bg-sunken text-muted" : "felt")}
      >
        <span className="text-sm leading-none font-bold">{start.month}</span>
        <span className="type-number mt-1 text-[min(3rem,15vw)] leading-none">{start.day}</span>
      </div>
      <div className="min-w-0 flex-1 p-[min(1rem,5vw)]">
        <div className="flex flex-wrap-reverse items-start justify-between gap-x-3 gap-y-2">
          <h3 className="type-title min-w-0 text-[min(1.125rem,6.6vw)] wrap-break-word md:text-lg">
            {href ? <Link href={href} className="outline-none after:absolute after:inset-0">{show.name}</Link> : show.name}
          </h3>
          <PhasePill phase={phase} off={show.called_off} />
        </div>
        <p className="mt-1 text-sm font-semibold">{formatDateRange(show.starts_on, show.ends_on)}</p>
        {place && <p className="text-sm text-muted">{place}</p>}
        {apart && <p className="mt-1 text-sm wrap-anywhere">{apart}</p>}
        {counts && <p className="mt-3 text-sm font-bold tabular-nums">{counts}</p>}
        {children}
      </div>
    </article>
  );
}

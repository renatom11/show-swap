import Link from "@/components/Link";
import type { ReactNode } from "react";
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { isNotToday } from "@/lib/away";
import { ASKED, IntentBadge, isHeldFor, LocationBadge, StatusBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { CallTag } from "@/components/last-call/CallTag";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { LotTagLine } from "@/components/lots/LotTagLine";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import { Badge } from "@/components/ui";
import type { Card, CardLocation, ShowCardStatus } from "@/lib/types";

/** Card and CaseEntry rows both fit this. */
export type CardTileData = Pick<
  Card,
  | "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "condition"
  | "image_url" | "category" | "intent"
>;
export interface CardTileProps {
  card: CardTileData;
  /** Headline market value for the card (see marketValues in @/lib/data). Null or left out: "No market value yet". */
  value?: MarketValueData | null;
  location?: CardLocation;
  /** "available" shows nothing; the others dim the card and show a badge. */
  status?: ShowCardStatus;
  /** What the person who reads this has asked for on it: held for them, it is not dimmed. */
  mine?: "held" | "asked";
  vendor_name?: string;
  booth?: string;
  /** Makes the whole tile a link. */
  href?: string;
  /** Buttons under the details. They stay tappable when href is set. */
  actions?: ReactNode;
  className?: string;
  /** On last call: the vendor would like to talk about it before the doors close. Only the tile shows it. */
  called?: boolean;
  /** Goes together with other cards. Give the booth where the tile stands outside its vendor's case. Only the tile shows it. */
  lot?: { size: number; booth?: string };
  /** Nobody is at the table right now. Only the tile shows it, next to the booth. */
  away?: Away;
  /** "More than one", or how many where the vendor says it (copiesSay). */
  copies?: string;
  /** Its vendor has it in a case at another show on the same day, and has not decided (alsoSays). */
  also?: string;
}

function Name({ name, href }: { name: string; href?: string }) {
  if (!href) return <>{name}</>;
  return <Link href={href} className="outline-none after:absolute after:inset-0">{name}</Link>;
}
const LINKED = "has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-surface";

export function CardTile({ card, value, location, status = "available", vendor_name, booth, href, actions, className, called, lot, away, mine, copies, also }: CardTileProps) {
  const gone = status !== "available";
  // Intent and location no longer mean anything once the card has changed hands.
  const closed = status === "sold" || status === "traded";
  const grade = cardGradeLine(card);
  const setLine = cardSetLine(card);
  return (
    <article className={cx("on-surface group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface", href && LINKED, className)}>
      <div className="felt relative px-3 py-3">
        <div className={cx("transition-transform duration-200", gone && !isHeldFor(status, mine) && "opacity-40 grayscale", href && "group-hover:-translate-y-1")}>
          <CardFace card={card} />
        </div>
        {gone && (
          <span className="absolute inset-x-0 top-[42%] flex justify-center">
            <StatusBadge status={status} mine={mine} className="px-3! py-1! text-base! leading-6!" />
          </span>
        )}
      </div>
      <MarketValue value={value} />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div>
          <h3 className="type-title line-clamp-2 text-base wrap-break-word"><Name name={card.name} href={href} /></h3>
          {setLine && <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">{setLine}</p>}
          {grade && <p className="mt-0.5 text-sm font-bold">{grade}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {!closed && <IntentBadge intent={card.intent} />}
          {!closed && location && !(isNotToday(away) && location !== "off_site") && <LocationBadge location={location} />}
          {!closed && mine === "asked" && <span className="text-sm font-bold">{ASKED}</span>}
          {!closed && copies && <span className="text-sm" data-several>{copies}</span>}
          {!gone && called && <CallTag />}
          {!closed && lot && <LotTagLine size={lot.size} booth={lot.booth} />}
        </div>
        {!closed && also && <p className="text-sm leading-snug wrap-anywhere" data-also-at>{also}</p>}
        {(vendor_name || booth !== undefined) && (
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-2 text-sm">
            {booth !== undefined && <BoothTag card booth={booth} />}
            {vendor_name && <span className="min-w-0 truncate">{vendor_name}</span>}
            {!closed && location !== "off_site" && <AwayTag away={away} />}
          </div>
        )}
        {actions && <div className="relative z-10 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </article>
  );
}

export interface CardRowProps extends CardTileProps {
  /** Before the thumbnail, e.g. a checkbox. */
  leading?: ReactNode;
  /** Theirs who reads this. */
  own?: boolean;
  /** Theirs, and in an agreed trade: "Promised", or how many of them. */
  promised?: string;
}
/** One line of a dense list. Use inside <Panel padded={false}><ul className="divide-y divide-line"><li>. */
export function CardRow({ card, value, location, status = "available", vendor_name, booth, href, actions, leading, className, mine, own, promised, copies }: CardRowProps) {
  const gone = status !== "available";
  // Intent and location no longer mean anything once the card has changed hands.
  const closed = status === "sold" || status === "traded";
  const details = [cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ");
  return (
    <div className={cx("relative flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 md:px-4", href && `${LINKED} hover:bg-sunken has-[a:focus-visible]:-outline-offset-3`, className)}>
      {leading && <div className="relative z-10 shrink-0">{leading}</div>}
      <div className={cx("w-12 shrink-0", gone && !isHeldFor(status, mine) && "opacity-40 grayscale")}><CardFace card={card} compact /></div>
      <div className="min-w-0 flex-1 basis-28">
        {/* The value goes under the name when large text leaves no room beside it. */}
        <div className="flex flex-wrap items-start justify-between gap-x-3">
          <h3 className="type-title line-clamp-2 min-w-0 flex-1 basis-20 text-base wrap-break-word"><Name name={card.name} href={href} /></h3>
          <MarketValue value={value} layout="stack" whose={own ? "your" : undefined} className="shrink-0" />
        </div>
        {details && <p className="line-clamp-2 text-sm leading-snug text-muted">{details}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {gone && <StatusBadge status={status} mine={mine} />}
          {!closed && mine === "asked" && <span className="text-sm font-bold">{ASKED}</span>}
          {!closed && promised && <Badge tone="reserved">{promised}</Badge>}
          {!closed && promised !== "Promised" && promised !== "Not with you" && <IntentBadge intent={card.intent} />}
          {!closed && location && <LocationBadge location={location} />}
          {!closed && copies && <span className="text-sm" data-several>{copies}</span>}
          {booth !== undefined && <BoothTag card booth={booth} />}
          {vendor_name && <span className="min-w-0 truncate text-sm">{vendor_name}</span>}
        </div>
      </div>
      {actions && <div className="relative z-10 flex w-full flex-wrap gap-2 md:w-auto">{actions}</div>}
    </div>
  );
}

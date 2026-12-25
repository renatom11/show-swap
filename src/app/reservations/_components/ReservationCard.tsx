import Link from "@/components/Link";
import { LocationBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { PlaceText } from "@/components/boxes/PlaceText";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { senderTag } from "@/components/sender";
import { NotWho } from "@/components/NotWho";
import { aboutFees, notOrganizer, notWho } from "@/lib/look-alike";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import type { BadgeTone } from "@/components/ui";
import { AddDealCard } from "@/components/passport/AddDealCard";
import { tablesOf } from "@/lib/booths";
import type { Place } from "@/lib/boxes/types";
import type { DealCard, ReservationView } from "@/lib/data";
import { isGone, isOpen, reservationState, type Side } from "../_lib/state";
import { MessageButton, ReservationActions, type ReservationOp } from "./ReservationActions";

const BAND: Record<BadgeTone, string> = {
  neutral: "bg-neutral-bg text-neutral-fg",
  sale: "bg-sale-bg text-sale-fg",
  trade: "bg-trade-bg text-trade-fg",
  both: "bg-both-bg text-both-fg",
  pc: "bg-pc-bg text-pc-fg",
  reserved: "bg-reserved-bg text-reserved-fg",
  sold: "bg-sold-bg text-sold-fg",
};

function opsFor(r: ReservationView, side: Side, /** The card is in their cards, so it was them. */ added = false): { ops: ReservationOp[]; legend?: string } {
  if (side === "requester" && r.not_me) return { ops: [{ op: "was_me", label: "It was me after all", variant: "ghost" }] };
  if (side === "requester" && r.status === "completed" && r.outcome && !added) return { ops: [{ op: "not_me", label: "That wasn’t me", variant: "ghost" }] };
  if (!isOpen(r)) return { ops: [] };
  if (side === "requester") return { ops: [{ op: "cancel", label: "Cancel hold" }] };
  if (r.status === "pending") {
    const decline: ReservationOp = { op: "decline", label: "Decline" };
    return { ops: isGone(r) ? [decline] : [{ op: "confirm", label: "Hold it for them", variant: "primary" }, decline] };
  }
  if (isGone(r)) return { ops: [{ op: "available", label: "Close as completed" }, { op: "decline", label: "Decline" }] };
  return {
    legend: `Did ${r.requester_name} come? Say what happened to the card:`,
    ops: [
      { op: "sold", label: "Sold", variant: "primary" },
      { op: "traded", label: "Traded", variant: "primary" },
      { op: "other", label: "Somebody else took it" },
      { op: "available", label: "Still available" },
      { op: "decline", label: "Let it go", variant: "ghost" },
    ],
  };
}

export interface ReservationCardProps {
  reservation: ReservationView;
  /** Headline market value of the card. Not needed with hideCard. */
  value?: MarketValueData | null;
  /** Which party is looking. */
  side: Side;
  /** Someone else's confirmed hold on the same card, so the vendor does not promise it twice unknowingly. */
  heldFor?: string;
  /** Leave the card details out when the page is already about that card. */
  hideCard?: boolean;
  /** Vendor only: their own number for the card. */
  sku?: string;
  /** Vendor only: "Binder 1", from their file. Said when they have several tables. */
  kept?: string;
  /** Vendor only: where it lies in their boxes. */
  place?: Place;
  /** The card itself, for the person who took it home. */
  deals?: readonly DealCard[];
}
/** Who asks for this hold, where the name or the note sounds like the organizer's. */
export const holdNot = (r: ReservationView): string => notWho(r.requester_name, r.requester_booth, r.show_name) || (!r.vendor_runs && aboutFees(`${r.note} ${r.eta}`) ? notOrganizer(r.show_name) : "");
/** One reservation: a colored band with its state, what it is about, and what you can do next. */
export function ReservationCard({ reservation: r, value, side, heldFor, hideCard, sku, kept, place, deals = [] }: ReservationCardProps) {
  const state = reservationState(r, side);
  const open = isOpen(r), not = side === "vendor" && !r.requester_runs && holdNot(r);
  const other = side === "vendor" ? r.requester_name : r.vendor_name;
  // Which of a dozen lines of this card it is: what the vendor reads on the card itself, and where to reach for it.
  const own = side === "vendor" ? [sku, r.at_table ? `Table ${r.at_table}` : tablesOf(r.booth).length > 0 && "Table not said", (r.at_table || tablesOf(r.booth).length > 0) && kept].filter(Boolean).join(" · ") : "";
  const details = [cardGradeLine(r), cardSetLine(r)].filter(Boolean).join(" · ");
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <p className={cx("px-4 py-2.5", BAND[state.tone])}>
        <span className="type-title mr-2 text-lg">{state.label}</span>{" "}
        <span className="text-sm font-semibold wrap-break-word">{state.detail}</span>
      </p>
      <div className="flex flex-1 flex-col gap-4 p-4">
        {!hideCard && (
          <div className="flex items-start gap-3">
            <div className={cx("w-14 shrink-0", !open && "opacity-50 grayscale")}><CardFace card={r} compact /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-3">
                <h3 className="type-title min-w-0 flex-1 basis-[4.5rem] text-base wrap-break-word">
                  <Link href={`/shows/${r.show_slug}/cards/${r.show_card_id}`} className="underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                    {r.name}
                  </Link>
                </h3>
                <MarketValue value={value} layout="stack" className="max-w-full shrink-0" />
              </div>
              {details && <p className="text-sm leading-snug text-muted">{details}</p>}
              {own && <p className="text-sm font-semibold wrap-anywhere">{own}</p>}
              <p className="mt-1 text-sm">{r.show_name}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
                {side === "requester" && <><BoothTag card booth={r.booth} /><span className="min-w-0 wrap-break-word">{r.vendor_name}</span></>}
                {open && <LocationBadge location={r.location} />}
              </div>
            </div>
          </div>
        )}
        {(side === "vendor" || r.eta || r.note) && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            {side === "vendor" && <><dt className="text-muted">Who</dt><dd className="wrap-anywhere"><b>{r.requester_name}</b>, {senderTag(r.requester_booth)}</dd>{not && <dd className="col-span-full"><NotWho text={not} /></dd>}</>}
            {r.eta && <><dt className="text-muted">Coming</dt><dd className="font-bold wrap-anywhere">{r.eta}</dd></>}
            {r.note && <><dt className="text-muted">Note</dt><dd className="whitespace-pre-line wrap-anywhere">{r.note}</dd></>}
          </dl>
        )}
        {heldFor && open && !isGone(r) && (
          <p className="text-sm font-bold wrap-anywhere">You are also holding this card for {heldFor}.</p>
        )}
        {side === "vendor" && place && <PlaceText place={place} className="rounded-lg bg-sunken p-3 text-sm" />}
        <AddDealCard cards={deals} />
        <div className="mt-auto flex flex-wrap items-end gap-2">
          <ReservationActions reservationId={r.id} {...opsFor(r, side, deals.some((d) => d.card_id !== null))} />
          <MessageButton reservationId={r.id} label={`Message ${other}`} />
        </div>
      </div>
    </article>
  );
}

/** For a vendor's list: who else already has a confirmed hold on each reservation's card. */
export function otherHolder(all: ReservationView[], r: ReservationView): string | undefined {
  const o = all.find((x) => x.show_card_id === r.show_card_id && x.id !== r.id && x.status === "confirmed");
  return o && (o.eta ? `${o.requester_name} (${o.eta})` : o.requester_name);
}

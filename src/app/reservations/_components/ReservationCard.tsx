import Link from "@/components/Link";
import { LocationBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { YesNo } from "@/components/icons";
import { cx } from "@/components/cx";
import { PlaceText } from "@/components/boxes/PlaceText";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { BlockPerson, Report } from "@/components/Report";
import { senderTag } from "@/components/sender";
import { NotWho } from "@/components/NotWho";
import { aboutFees, notOrganizer, notWho } from "@/lib/look-alike";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import type { BadgeTone } from "@/components/ui";
import { AddDealCard } from "@/components/passport/AddDealCard";
import { whichOfMine } from "@/lib/booths";
import { showPhase } from "@/lib/format";
import type { Place } from "@/lib/boxes/types";
import { canUndoSale, stockFor, type DealCard, type ReservationView, type Stock } from "@/lib/data";
import { isGone, isOpen, reservationState, type Held, type Side } from "../_lib/state";
import { KeptForYou } from "./KeptForYou";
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

/** For the vendor: "Judy asks for 4. Your list says 6, 2 on hold." */
export const askSays = (r: Pick<ReservationView, "requester_name" | "asks">, s: Stock): string => `${r.requester_name} asks for ${r.asks}. Your list says ${s.list}${s.free < s.list ? `, ${s.list - s.free} on hold` : ""}.`;
function opsFor(r: ReservationView, side: Side, /** The card is in their cards, so it was them. */ added = false, /** They ask for several. */ offer?: number): { ops: ReservationOp[]; legend?: string } {
  if (side === "requester" && r.not_me) return r.not_me === "trade" ? { ops: [] } : { ops: [{ op: "was_me", label: "It was me after all", variant: "ghost" }] };
  if (side === "requester" && r.status === "completed" && r.outcome && !added) return { ops: [{ op: "not_me", label: "That wasn’t me", variant: "ghost" }] };
  if (side === "vendor" && canUndoSale(r)) return { ops: [{ op: "undo", label: "Undo" }] };
  if (!isOpen(r)) return { ops: [] };
  if (side === "requester") return { ops: [{ op: "cancel", label: "Cancel hold" }] };
  if (r.status === "pending") {
    const decline: ReservationOp = { op: "decline", label: "Decline" };
    return { ops: isGone(r) ? [decline] : [{ op: "confirm", label: offer ? `Hold ${offer} for them` : "Hold it for them", variant: "primary" }, decline] };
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
  reservation: Held;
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
  /** Vendor only: to report what they wrote and to block them. */
  person?: { reported: boolean; /** Said on one card of theirs. */ blocked: boolean; /** Several of one person have it once, below them all. */ above?: boolean };
}
/** Who asks for this hold, where the name or the note sounds like the organizer's. */
export const holdNot = (r: ReservationView): string => notWho(r.requester_name, r.requester_booth, r.show_name) || (!r.vendor_runs && aboutFees(`${r.note} ${r.eta}`) ? notOrganizer(r.show_name) : "");
/** One reservation: a colored band with its state, what it is about, and what you can do next. */
export function ReservationCard({ reservation: r, value, side, heldFor, hideCard, sku, kept, place, deals = [], person }: ReservationCardProps) {
  const state = reservationState(r, side);
  const open = isOpen(r), not = side === "vendor" && !r.requester_runs && holdNot(r);
  const other = side === "vendor" ? r.requester_name : r.vendor_name;
  const own = side === "vendor" ? whichOfMine(r.booth, r.at_table, { sku, place: kept }) : "";
  const stock = side === "vendor" && r.status === "pending" && !isGone(r) && r.asks > 1 ? stockFor(r) : null, asks = stock && !stock.one ? stock : null;
  /** Theirs to come for, or to let go. */
  const coming = side === "requester" && r.status === "confirmed" && !isGone(r) && showPhase(r) !== "past";
  const details = [cardGradeLine(r), cardSetLine(r)].filter(Boolean).join(" · ");
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <p className={cx("px-4 py-2.5", BAND[state.tone])}>
        <YesNo yes={state.yes} className="mr-2 inline-block align-text-bottom" />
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
                {side === "requester" && <><BoothTag card booth={r.booth} was={r.was_at} /><span className="min-w-0 wrap-break-word">{r.vendor_name}</span></>}
                {open && !r.empty && <LocationBadge location={r.location} />}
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
        {asks && <p className="font-bold wrap-anywhere" data-asks>{askSays(r, asks)}</p>}
        <AddDealCard cards={deals} />
        {coming && <KeptForYou hold={r} />}
        {side === "vendor" && r.status === "confirmed" && !isGone(r) && showPhase(r) !== "past" && <p className="text-sm font-bold" data-you-decide>You decide how long you keep it. Let it go whenever you need to.</p>}
        <div className="mt-auto flex flex-wrap items-end gap-2">
          {!coming && <ReservationActions key={r.status} reservationId={r.id} {...opsFor(r, side, deals.some((d) => d.card_id !== null), asks?.offer)} offer={asks ? { copies: asks.offer, less: asks.offer < r.asks } : undefined} kept={side === "vendor" && r.status === "confirmed" && !isGone(r) ? r.copies : undefined} />}
          <MessageButton reservationId={r.id} label={`Message ${other}`} />
        </div>
        {side === "vendor" && person && <Person r={r} {...person} />}
      </div>
    </article>
  );
}

function Person({ r, reported, blocked, above }: { r: ReservationView } & NonNullable<ReservationCardProps["person"]>) {
  const words = isOpen(r) || r.status === "declined" && Boolean(r.note || r.eta) || reported, block = blocked || isOpen(r) && !above, hall = hallHelp({ ...r, slug: r.show_slug });
  return (words || block) && (
    <div className="-my-2 flex flex-wrap items-start gap-x-6">
      {words && <Report kind="hold_note" id={r.id} label={r.note ? "Report the note" : r.eta ? "Report what they wrote" : "Report this hold"} reported={reported} hall={hall} />}
      {block && <BlockPerson id={r.requester_id} name={r.requester_name} blocked={blocked} hall={hall} className="wrap-anywhere" />}
    </div>
  );
}

/** For a vendor's list: who else already has a confirmed hold on each reservation's card. */
export function otherHolder(all: ReservationView[], r: ReservationView): string | undefined {
  const o = all.find((x) => x.show_card_id === r.show_card_id && x.id !== r.id && x.status === "confirmed");
  return o && `${o.requester_name}${o.copies > 1 ? `, ${o.copies} of them` : ""}${o.eta ? ` (${o.eta})` : ""}`;
}

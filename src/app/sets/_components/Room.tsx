import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { bringAction } from "@/app/shows/[slug]/cards/[showCardId]/bring-actions";
import { ChipRow } from "@/app/shows/_components/Chips";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, formatPrice, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { PhasePill } from "@/components/ShowCard";
import { Panel, SubmitButton } from "@/components/ui";
import { hallOf, type HoleOffer, type Room, type RoomBooth, type ShowHoles } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { sumSays } from "@/app/trades/_components/TradeSide";
import { addUp } from "@/lib/pricing/types";
import { slotLabel } from "@/lib/sets/checklist";
import { hallLine, isPartial } from "@/lib/tables/hall";
import { INTENT_LABEL, type Show } from "@/lib/types";
import { tickAction, walkHolesAction } from "../actions";

const LISTED = 6;
/** Booths, and cards vendors have at home, shown before the link to the rest. They come best first. */
const BOOTHS = 12;
const AWAY = 24;
const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

/** The show asked for, else the first one that is on with something for them, else the next that has. */
export function chooseShow(shows: readonly ShowHoles[], slug: string): ShowHoles | undefined {
  return shows.find((s) => s.show.slug === slug) ?? shows.find((s) => s.here > 0) ?? shows.find((s) => s.away > 0) ?? shows[0];
}

export function ShowChips({ shows, current, href }: { shows: readonly ShowHoles[]; current: Show; href: (slug: string) => string }) {
  if (shows.length < 2) return null;
  return <ChipRow label="Show" current={current.slug} chips={shows.slice(0, 12).map((s) => ({ key: s.show.slug, label: s.show.name, count: s.here, href: href(s.show.slug) }))} />;
}

export interface RoomSummaryProps {
  room: Room;
  show: Show;
  /** Empty pockets in all the sets this is about. */
  missing: number;
  /** Show card ids on the walk. */
  onWalk: ReadonlySet<number>;
  className?: string;
}
/** The answer in one breath: how many holes, how many booths, and one tap to walk them. */
export function RoomSummary({ room, show, missing, onWalk, className }: RoomSummaryProps) {
  const live = showPhase(show) === "live", hall = hallOf(show), part = isPartial(hall);
  const left = room.picks.filter((p) => !onWalk.has(p.entry.show_card_id));
  const known = room.picks.flatMap((p) => p.value ?? []);
  const none = room.picks.length - known.length, sum = addUp(known), says = sumSays(sum);
  return (
    <section className={cx("felt rounded-xl p-5 md:p-6", className)}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <PhasePill phase={showPhase(show)} className={live ? "" : "ring-1 ring-white/30"} />
        <Link href={`/shows/${show.slug}`} className={link}>{show.name}</Link>
      </p>
      {room.holes > 0 ? (
        <>
          <h2 className="type-display mt-2 text-2xl md:text-3xl">
            {room.holes} of your {plural(missing, "missing card")} {live ? (room.holes === 1 ? "is in this room" : "are in this room") : "will be there"}
          </h2>
          <p className="mt-2 text-lg">
            {room.enough === 1 ? `One booth has ${room.holes === 1 ? "it" : "all of them"}.` : `${room.enough} booths have all of them between them.`}
            {part && room.holes < missing && <> {hallLine(hall, live ? "live" : "upcoming")}</>}
            {known.length > 0 && <span className="text-on-felt-muted"> {says ? "Value" : "Market value"} for one of each: {formatPrice(sum.cents)}{none > 0 && `, and ${none} without a value yet`}.{says && ` ${says}`}</span>}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {left.length > 0 && (
              <ActionForm action={walkHolesAction.bind(null, show.id, left.map((p) => p.entry.show_card_id))}>
                <SubmitButton size="lg" pendingLabel="Adding…">
                  {left.length < room.picks.length ? `Add the other ${left.length} to my walk` : room.enough === 1 ? "Put it on my walk" : `Put those ${room.enough} booths on my walk`}
                </SubmitButton>
              </ActionForm>
            )}
            {left.length < room.picks.length && <Link href={`/shows/${show.slug}/walk`} className={link}>{left.length ? "See my walk" : "All on my walk: see it"}</Link>}
          </div>
        </>
      ) : (
        <>
          <h2 className="type-display mt-2 text-2xl md:text-3xl">{missing === 0 ? "No cards missing" : live ? part ? "None of your missing cards is listed here so far" : "None of your missing cards is in this room" : "None of your missing cards yet"}</h2>
          {missing > 0 && (
            <p className="mt-2 text-lg">
              {room.away.length ? `But vendors at the show have ${room.away.length} of them at home.` : part && (live || hall.joined > 0) ? hallLine(hall, live ? "live" : "upcoming") : live ? "Not every vendor lists every card, so take your missing list to the tables." : "Vendors are still filling their cases. Look again closer to the day."}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export interface RoomBoothsProps { room: Room; show: Show; onWalk: ReadonlySet<number>; asked: ReadonlySet<number>; /** Name the set on each line. */ named: boolean; /** Every booth, however many. */ all: boolean; /** The same page with every booth. */ allHref: string }
export function RoomBooths({ room, show, onWalk, asked, named, all, allHref }: RoomBoothsProps) {
  if (!room.booths.length && !room.away.length) return null;
  const copies = new Map<string, RoomBooth[]>();
  for (const b of room.booths) for (const o of b.offers) copies.set(o.hole, [...(copies.get(o.hole) ?? []), b]);
  const line = (o: HoleOffer, b: RoomBooth) => {
    const also = (copies.get(o.hole) ?? []).filter((x) => x.show_vendor_id !== b.show_vendor_id).map((x) => x.booth || x.vendor_name);
    return <Line key={o.hole} offer={o} show={show} named={named} also={also} got />;
  };
  return (
    <div className="space-y-4">
      {(all ? room.booths : room.booths.slice(0, BOOTHS)).map((b, i) => {
        const ids = b.offers.map((o) => o.entry.show_card_id);
        const left = ids.filter((id) => !onWalk.has(id));
        return (
          <Panel key={b.show_vendor_id} padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <BoothTag booth={b.booth} size="lg" />
              <div className="min-w-0 flex-1 basis-48">
                <h3 className="type-title text-lg wrap-anywhere">{b.vendor_name} has {b.offers.length.toLocaleString("en-US")} you are missing</h3>
                {i > 0 && <p className="text-sm text-muted">{b.fresh === 0 ? "The booths above have all of these too." : b.fresh === b.offers.length ? "None of them at the booths above." : `${b.fresh} of them not at the booths above.`}</p>}
              </div>
              {left.length > 0 ? (
                <ActionForm action={walkHolesAction.bind(null, show.id, left)}>
                  <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">Add {left.length === 1 ? "it" : left.length === ids.length ? `all ${ids.length}` : `the other ${left.length}`} to my walk<span className="sr-only">, from {b.vendor_name}</span></SubmitButton>
                </ActionForm>
              ) : <Link href={`/shows/${show.slug}/walk`} className={cx(link, "text-sm")}>On my walk</Link>}
            </div>
            <ul className="divide-y divide-line border-t border-line">{b.offers.slice(0, LISTED).map((o) => line(o, b))}</ul>
            {b.offers.length > LISTED && (
              <details className="border-t border-line">
                <summary className="min-h-11 px-4 py-2.5 font-bold">Show {b.offers.length - LISTED} more</summary>
                <ul className="divide-y divide-line border-t border-line">{b.offers.slice(LISTED).map((o) => line(o, b))}</ul>
              </details>
            )}
          </Panel>
        );
      })}
      {!all && room.booths.length > BOOTHS && (
        <p>
          {room.enough <= BOOTHS && "The other booths only have cards that one of these has too. "}
          <Link href={allHref} scroll={false} className={link}>Show all {room.booths.length} booths</Link>
        </p>
      )}
      {room.away.length > 0 && (
        <Panel padded={false} className="overflow-hidden">
          <div className="p-4">
            <h3 className="type-title text-lg">Not at the show, but a vendor has {room.away.length === 1 ? "it" : "them"}</h3>
            <p className="text-sm text-muted">Ask, and it goes on their packing list with your name. You hear what they decide.</p>
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {(all ? room.away : room.away.slice(0, AWAY)).map((o) => <Line key={o.hole} offer={o} show={show} named={named} also={[]} vendor asked={asked.has(o.entry.show_card_id)} />)}
          </ul>
          {!all && room.away.length > AWAY && <p className="border-t border-line px-4 py-1.5"><Link href={allHref} scroll={false} className={link}>Show all {room.away.length}</Link></p>}
        </Panel>
      )}
    </div>
  );
}

function Line({ offer, show, named, also, got, vendor, asked }: { offer: HoleOffer; show: Show; named: boolean; also: string[]; got?: boolean; vendor?: boolean; asked?: boolean }) {
  const { entry: e, slot, value } = offer;
  const detail = [
    named && offer.set_name, cardGradeLine(e), e.variant, e.intent !== "for_sale" && INTENT_LABEL[e.intent], e.location === "behind_case" && "Behind the case, ask",
  ].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:items-center">
      <span className="type-number w-9 shrink-0 text-xl leading-6">{slotLabel(slot)}</span>
      <div className="w-9 shrink-0"><CardFace card={e} compact /></div>
      <div className="min-w-0 flex-1">
        <Link href={`/shows/${show.slug}/cards/${e.show_card_id}`} className="font-bold underline-offset-4 wrap-anywhere hover:underline">{e.name}</Link>
        <p className="text-sm leading-snug text-muted">{detail}</p>
        {vendor && <p className="text-sm">{e.vendor_name}{e.booth && `, booth ${e.booth}`}</p>}
        {also.length > 0 && <p className="text-sm text-muted">Also at {also.slice(0, 3).join(", ")}{also.length > 3 && ` and ${also.length - 3} more`}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-4">
        <MarketValue value={value} layout="stack" />
        {got && (
          <ActionForm action={tickAction.bind(null, offer.set_id, slot, true, e.show_card_id)}>
            <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">Got it<span className="sr-only">: {e.name}</span></SubmitButton>
          </ActionForm>
        )}
      </div>
      {vendor && (asked ? <p className="w-full text-sm font-bold">You asked them to bring it.</p> : (
        <ActionForm action={bringAction} className="w-full">
          <input type="hidden" name="showCardId" value={e.show_card_id} />
          <SubmitButton variant="secondary" size="sm" pendingLabel="Asking…">Ask them to bring it<span className="sr-only">: {e.name}</span></SubmitButton>
        </ActionForm>
      ))}
    </li>
  );
}

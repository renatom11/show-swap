"use client";

import { useState } from "react";
import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { showTableAction } from "@/app/shows/[slug]/vendors/[showVendorId]/table/actions";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { SubmitButton } from "@/components/ui";
import type { TalkCard } from "@/lib/data";

const keyOf = (c: TalkCard) => (c.show_card_id === null ? `bag:${c.card_id}` : `booth:${c.show_card_id}`);

const NO_VALUE = 1e12;
/** One side in the order it stands in. The cheapest first: those they can ask for, and a card without a value after the ones that have one. */
const inOrder = (cards: readonly TalkCard[], cheap: boolean) =>
  cheap ? [...cards].sort((a, b) => Number(b.hold) - Number(a.hold) || (a.value?.cents ?? NO_VALUE) - (b.value?.cents ?? NO_VALUE)) : [...cards];
const LINK = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";

/**
 * Before anything is shown: every card with the very words the vendor will read, each with its own tick. The same ticks are for
 * "Ask them to hold these": one request, for those of the case that are free. The first `most` of a side are in sight and ticked, the others one tap away.
 */
export function PickList({ showVendorId, vendorName, sides, on: before, most, room, holdOnly }: {
  showVendorId: number; vendorName: string; sides: { title: string; cards: TalkCard[] }[];
  /** Ticked: what is on the list they are showing now. */
  on?: string[];
  /** Cards of one side on a list, and in one request. */
  most: number;
  /** How many more cards they can ask for here, and why no more (roomToAsk). */
  room: { left: number; why: string; short: string; waiting: number };
  /** No list can be shown yet. */
  holdOnly?: boolean;
}) {
  const [cheap, setCheap] = useState(false), [whole, setWhole] = useState<string[]>([]), [ticked, setTicked] = useState(before);
  // Until they tick or untick one themselves, it is the first ones that are ticked, in whatever order they stand. What a vendor would like to talk about is left to them.
  const list = sides.map((s) => ({ ...s, theirs: s.cards.some((c) => c.show_card_id !== null), cards: inOrder(s.cards, cheap && s.cards.some((c) => c.show_card_id !== null)) }));
  const picks = ticked ?? list.flatMap((s) => s.cards.slice(0, holdOnly ? Math.min(most, room.left) : most).filter((c) => c.reason !== "call").map(keyOf));
  const isOn = (c: TalkCard) => picks.includes(keyOf(c)), all = list.flatMap((s) => s.cards), on = all.filter(isOn).length;
  const free = all.filter((c) => c.hold && isOn(c)), hold = free.length, asked = all.filter((c) => c.reason === "asked").length;
  const over = Math.max(0, ...list.map((s) => s.cards.filter(isOn).length - most)), canShow = !holdOnly && !over, canHold = hold > 0 && hold <= Math.min(most, room.left);
  // Said before anything is sent: more than they may ask for is ticked, or there is no room at all. How much there is stands above the cards.
  const full = hold <= most && (hold > room.left || (holdOnly && !room.left && all.some((c) => c.hold)));
  return (
    // The browser empties a form that was sent, back to the first ticks. These here are kept: the next tap must not ask for more than is meant.
    <div onReset={(e) => e.preventDefault()}><ActionForm action={showTableAction.bind(null, showVendorId)}>
      {room.waiting > 0 && room.left > 0 && all.some((c) => c.hold) && (
        <p className="mb-4" data-room><b>You can ask for {plural(room.left, "more card", "more cards")} at this show.</b> {room.waiting === 1 ? "One is" : `${room.waiting} are`} still waiting for an answer. <Link href="/reservations?tab=mine" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Your holds</Link></p>
      )}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {list.filter((s) => s.cards.length > 0).map((s) => {
          const long = s.cards.length > most, open = whole.includes(s.title);
          // A ticked one is never out of sight.
          const seen = s.cards.filter((c, i) => open || i < most || isOn(c)), left = s.cards.length - s.cards.filter((c, i) => i < most || isOn(c)).length;
          return (
            <fieldset key={s.title} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
              <legend className="sr-only">{s.title}</legend>
              <p aria-hidden="true" className="type-title border-b border-line px-4 py-3 text-lg">{s.title}</p>
              {long && (
                <div className="flex flex-wrap items-center gap-x-6 border-b border-line px-4 py-1">
                  {s.theirs && <button type="button" onClick={() => setCheap(!cheap)} className={LINK}>{cheap ? "Best matches first" : "Cheapest first"}</button>}
                  {s.cards.some(isOn) && <button type="button" onClick={() => setTicked(picks.filter((k) => !s.cards.some((c) => keyOf(c) === k)))} className={LINK}>Untick all</button>}
                  {s.theirs && cheap && <p className="basis-full pb-2 text-sm text-muted">By market value. Ask {vendorName} for the price.</p>}
                </div>
              )}
              <ul className="divide-y divide-line">
                {seen.map((c) => {
                  const key = keyOf(c), yes = isOn(c);
                  return (
                    <li key={key}>
                      <label className="flex cursor-pointer items-start gap-3 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus">
                        <input
                          type="checkbox" name={c.show_card_id === null ? "bag" : "booth"} value={c.show_card_id ?? c.card_id} checked={yes}
                          onChange={() => setTicked(yes ? picks.filter((k) => k !== key) : [...picks, key])} className="mt-2 size-6 shrink-0 accent-primary outline-none"
                        />
                        <span className={cx("min-w-0 flex-1", !yes && "opacity-55")}>
                          <TradeCardRow card={c} value={c.value}><span className="mt-1 block text-sm font-semibold">{holdOnly ? c.why : yes ? `“${c.tells}”` : "Not shown"}</span></TradeCardRow>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {(open ? long : left > 0) && <button type="button" aria-expanded={open} onClick={() => setWhole(open ? whole.filter((t) => t !== s.title) : [...whole, s.title])} className={cx(LINK, "w-full border-t border-line px-4 py-2")}>{open ? "Show fewer" : `Show ${left} more`}</button>}
            </fieldset>
          );
        })}
      </div>
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 border-t border-line bg-bg px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
        {asked > 0 && <p id="asked" tabIndex={-1} className="mb-2 font-bold outline-none">You asked {vendorName} to hold {asked === 1 ? "one of these" : `${asked} of these`}. <Link href="/reservations?tab=mine" className="underline decoration-2 underline-offset-4">Your holds</Link></p>}
        <p role="status" className="font-bold">{full ? (room.left ? `${room.short}.${hold > room.left ? ` Untick ${hold - room.left} to ask.` : ""}` : `${room.why}.`) : hold > most ? `At most ${most} cards in one request. Untick ${hold - most}.` : over && !holdOnly ? `At most ${most} cards of one side on a list. Untick ${over} to show them.` : ""}</p>
        <div className="grid gap-2 md:grid-cols-2">
        {canShow && <SubmitButton block pendingLabel="Showing…">
          {on === 0 ? "Tick a card to show it" : `Show ${vendorName} ${on === all.length && on > 1 ? `these ${on} cards` : plural(on, "card")}`}
        </SubmitButton>}
        {canHold && <SubmitButton block variant={holdOnly ? "primary" : "secondary"} name="op" value="hold" data-sends="hold" data-about={hold === 1 ? free[0].name : `${hold} cards at ${vendorName}`} pendingLabel="Asking…">Ask them to hold {hold === 1 ? (on === 1 ? "this one" : free[0].name) : hold === on ? `these ${hold}` : `the ${hold} that are free`}</SubmitButton>}
        </div>
      </div>
    </ActionForm></div>
  );
}

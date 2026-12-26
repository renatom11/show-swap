"use client";
// "My money and prices" in the copy of the show on this phone. A hall without signal is where it is needed most, and nothing of it needs any.
import { useMemo } from "react";
import { Notebook } from "@/components/told/Notebook";
import { Pad } from "@/components/told/Pad";
import { JustBought, Told, ToldAtStop, ToldLink } from "@/components/told/Told";
import type { Wants } from "@/components/told/useAsk";
import { relation } from "@/lib/best/printing";
import { showPhase } from "@/lib/format";
import { isGone } from "@/lib/pocket/find";
import type { MineItem, PocketCard, PocketMine, PocketShow } from "@/lib/pocket/format";
import type { Wanted } from "@/lib/told/told";
import { askedOf, copyOf } from "@/lib/told/from";

const NOBODY: number[] = [];
/** What they still look for here, without what was ticked on this phone: withTicks has taken that off. */
const wantsOf = (mine: PocketMine | null): Wanted[] => (mine?.wants ?? []).flatMap((w) => (w.id && w.on ? [{ id: w.id, query: w.query, note: w.note ?? "", copies: w.copies ?? 1 }] : []));
/** What is still ahead on the saved walk. Of the rest this phone only knows that it is not bought. */
const aheadOf = (mine: PocketMine | null): Wanted[] => wantsOf(mine).map((w) => ({ ...w, at: mine!.stops.filter((s) => s.items.some((i) => i.wants?.includes(w.id))).map((s) => ({ v: s.show_vendor_id, booth: s.booth || s.vendor_name })) }));
/** By card, as far as the saved walk says: a card that is on no walk is one of none of them. */
function wantsBy(mine: PocketMine | null, items: readonly MineItem[]): Wants {
  const all = wantsOf(mine);
  return Object.fromEntries(items.flatMap((i) => (i.show_card_id && i.wants ? [[i.show_card_id, all.filter((w) => i.wants!.includes(w.id))]] : [])));
}
/** Above the saved walk, and where its numbers are. */
export const BoughtHere = ({ copy, mine }: { copy: PocketShow; mine: PocketMine }) => <><Counts copy={copy} mine={mine} top /><JustBought {...whose(copy, mine)} /></>;
const Counts = ({ copy, mine, top }: { copy: PocketShow; mine: PocketMine; top: boolean }) => <ToldLink who={mine.owner} slug={copy.show.slug} left={{ n: wantsOf(mine).length, heard: null }} top={top} className={top ? undefined : "mt-4"} />;
export const ToldHereLink = (p: { copy: PocketShow; mine: PocketMine }) => <Counts {...p} top={false} />;
const heldOf = (mine: PocketMine | null): Record<number, number> => Object.fromEntries((mine?.holds ?? []).flatMap((h) => (h.confirmed && (h.copies ?? 1) > 1 ? [[h.show_card_id, h.copies!]] : [])));
const whose = (copy: PocketShow, mine: PocketMine | null) => ({ held: heldOf(mine), who: mine?.owner ?? 0, slug: copy.show.slug, show: copy.show, pad: Pad });

export function ToldHere({ copy, mine, card }: { copy: PocketShow; mine: PocketMine | null; card: PocketCard }) {
  const live = showPhase(copy.show) === "live";
  const copies = useMemo(() => {
    const held = new Set(mine?.holds.filter((h) => h.confirmed).map((h) => h.show_card_id));
    return copy.cards.filter((c) => c.name[0]?.toLowerCase() === card.name[0]?.toLowerCase() && relation(card, c) === "same").map((c) => copyOf(c, held.has(c.show_card_id)));
  }, [copy, mine, card]);
  if (card.intent === "pc" || mine?.behind?.includes(card.show_vendor_id)) return null;
  return <Told {...whose(copy, mine)} wants={wantsBy(mine, mine?.stops.flatMap((s) => s.items) ?? [])} card={askedOf(card, card, card.lot)} copies={live ? copies : null} value={card.value} can={live && !isGone(card)} />;
}
export function ToldStop({ copy, mine, items }: { copy: PocketShow; mine: PocketMine; items: readonly MineItem[] }) {
  const ids = items.map((i) => i.show_card_id);
  if (showPhase(copy.show) !== "live") return null;
  return <ToldAtStop {...whose(copy, mine)} wants={wantsBy(mine, items)} cards={copy.cards.filter((c) => ids.includes(c.show_card_id) && c.intent !== "pc" && !isGone(c) && !mine.behind?.includes(c.show_vendor_id)).map((c) => askedOf(c, c, c.lot))} />;
}
export function NotebookView({ copy, mine, base }: { copy: PocketShow; mine: PocketMine | null; base: string }) {
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1"><a href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{copy.show.name}</a></p>
      <h1 className="type-display mb-4 text-heading md:text-4xl">My money and prices</h1>
      <Notebook {...whose(copy, mine)} phase={showPhase(copy.show)} closes={null} not={mine?.behind ?? NOBODY} left={aheadOf(mine)} heard={null} />
    </div>
  );
}

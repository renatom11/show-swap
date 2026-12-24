"use client";
// "What they told me" in the copy of the show on this phone. A hall without signal is where it is needed most, and nothing of it needs any.
import { useMemo } from "react";
import { Notebook } from "@/components/told/Notebook";
import { Pad } from "@/components/told/Pad";
import { Told, ToldAtStop } from "@/components/told/Told";
import { relation } from "@/lib/best/printing";
import { showPhase } from "@/lib/format";
import { isGone } from "@/lib/pocket/find";
import type { PocketCard, PocketMine, PocketShow } from "@/lib/pocket/format";
import { askedOf, copyOf } from "@/lib/told/from";

const NOBODY: number[] = [];
const whose = (copy: PocketShow, mine: PocketMine | null) => ({ who: mine?.owner ?? 0, slug: copy.show.slug, show: copy.show, pad: Pad });

export function ToldHere({ copy, mine, card }: { copy: PocketShow; mine: PocketMine | null; card: PocketCard }) {
  const live = showPhase(copy.show) === "live";
  const copies = useMemo(() => {
    const held = new Set(mine?.holds.filter((h) => h.confirmed).map((h) => h.show_card_id));
    return copy.cards.filter((c) => c.name[0]?.toLowerCase() === card.name[0]?.toLowerCase() && relation(card, c) === "same").map((c) => copyOf(c, held.has(c.show_card_id)));
  }, [copy, mine, card]);
  if (card.intent === "pc" || mine?.behind?.includes(card.show_vendor_id)) return null;
  return <Told {...whose(copy, mine)} card={askedOf(card, card, card.lot)} copies={live ? copies : null} value={card.value} can={live && !isGone(card)} />;
}
export function ToldStop({ copy, mine, ids }: { copy: PocketShow; mine: PocketMine; ids: readonly number[] }) {
  if (showPhase(copy.show) !== "live") return null;
  return <ToldAtStop {...whose(copy, mine)} cards={copy.cards.filter((c) => ids.includes(c.show_card_id) && c.intent !== "pc" && !isGone(c) && !mine.behind?.includes(c.show_vendor_id)).map((c) => askedOf(c, c, c.lot))} />;
}
export function NotebookView({ copy, mine, base }: { copy: PocketShow; mine: PocketMine | null; base: string }) {
  return (
    <div className="page max-w-2xl!">
      <p className="mb-1"><a href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{copy.show.name}</a></p>
      <h1 className="type-display mb-4 text-heading md:text-4xl">What they told me</h1>
      <Notebook {...whose(copy, mine)} phase={showPhase(copy.show)} closes={null} not={mine?.behind ?? NOBODY} />
    </div>
  );
}

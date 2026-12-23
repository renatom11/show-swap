"use client";
// "The best copy" from the copy of the show on this phone: the same round, the same check and the same answer. Remarks wait here until
// there is signal.
import { useMemo } from "react";
import { BestRound } from "@/components/best/BestRound";
import { cardSetLine } from "@/components/format";
import { EmptyState } from "@/components/ui";
import { countLine, isHere, pocketRound, type BestRound as Round } from "@/lib/best/round";
import type { PocketMine, PocketShow } from "@/lib/pocket/format";
import { showPhase } from "@/lib/format";
import type { Looks } from "@/lib/best/look";

const TITLES = { title: (c: { name: string }) => c.name, line: cardSetLine };
const NOTHING: Looks = {};
export const useRound = (copy: PocketShow, mine: PocketMine | null, id: number): Round | null => useMemo(() => pocketRound(copy, mine, id, TITLES), [copy, mine, id]);

export function CopiesView({ copy, mine, base, id, from, now }: { copy: PocketShow; mine: PocketMine | null; base: string; id: number; from: string | null; now: number }) {
  const round = useRound(copy, mine, id);
  const placed = useMemo(() => round && { ...round, here: from }, [round, from]);
  return (
    <div className="page max-w-3xl!">
      <p className="mb-3"><a href={`${base}/cards/${id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Back to the card</a></p>
      {placed ? <BestRound round={placed} who={mine?.owner ?? 0} saved={NOTHING} stamp={now} when={showPhase(copy.show)} acts={null} />
        : <EmptyState title="Nothing to compare">This card is not in the copy on your phone, or has too little written on it to compare.</EmptyState>}
    </div>
  );
}

/** The way in from a card. Only where there are two or more. */
export function CopiesLink({ copy, mine, base, id }: { copy: PocketShow; mine: PocketMine | null; base: string; id: number }) {
  const round = useRound(copy, mine, id), here = round?.copies.filter(isHere) ?? [];
  if (here.length < 2 || showPhase(copy.show) !== "live") return null;
  return <p><a href={`${base}/cards/${id}/copies`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{countLine(here)}. Look at them all</a></p>;
}

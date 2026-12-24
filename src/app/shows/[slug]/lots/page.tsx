import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { sweepLotsLater } from "@/app/_lib/lots";
import { LotStrip } from "@/components/lots/LotStrip";
import { Button, EmptyState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, mySplits, showLots, type MySplit } from "@/lib/data";
import { showPhase } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Lots at ${show.name}` : "Show not found" };
}

function noteFor(s: MySplit | undefined): string {
  if (!s) return "";
  if (s.seeking) return "ShowSwap is looking for somebody for the rest";
  if (s.status === "asking") return s.answered ? "You said yes. Waiting for the others" : "Want to split it? Your answer is missing";
  return s.status === "held" ? "Held for your group" : "Everybody is in";
}

export default async function LotsPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await getCurrentUser();
  const lots = showLots(show.id);
  const mine = new Map((user ? mySplits(user.id, show.id) : []).map((s) => [s.lot_id, s]));
  if (showPhase(show) !== "past") sweepLotsLater(show.id, true);
  return (
    <div className="page max-w-4xl!">
      <p className="mb-1"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Lots</h1>
      <p className="mt-2 max-w-2xl text-lg">Cards a vendor sells together. Want only some of them? Say which, and ShowSwap finds people here who want the rest.</p>
      {lots.length === 0 ? (
        <EmptyState className="mt-6" title="No lots at this show right now" action={<Button href={base}>Search the show</Button>}>Vendors can put cards in a lot at any time.</EmptyState>
      ) : (
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {[...lots].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id))).map((l) => <li key={l.id} className="min-w-0"><LotStrip level="h2" lot={l} slug={show.slug} booth note={noteFor(mine.get(l.id))} /></li>)}
        </ul>
      )}
    </div>
  );
}

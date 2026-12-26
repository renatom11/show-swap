import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KidsHunt } from "@/components/kids/KidsHunt";
import { KindPage } from "@/components/kids/KindList";
import Link from "@/components/Link";
import { withWord } from "@/components/word/with-word";
import { getShowBySlug, kidsState, kindTables, pokemonHunts } from "@/lib/data";
import { showPhase } from "@/lib/format";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  if (show && (await searchParams).tables) return { title: `Tables glad to see kids at ${show.name}` };
  return show ? { title: `Kids’ hunt at ${show.name}`, description: `A few things to find together at the tables of ${show.name}.` } : { title: "Show not found" };
}

async function KidsPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  if ((await searchParams).tables) {
    return (
      <div className="page max-w-2xl!">
        <p className="mb-1"><Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
        <KindPage slug={show.slug} soon={showPhase(show) === "upcoming"} tables={showPhase(show) === "past" ? [] : kindTables(show)} />
      </div>
    );
  }
  const { state } = kidsState(show), phase = showPhase(show);
  const not = state === "open" ? "" : phase === "past" ? "This show is over." : state === "closed" ? "The doors are closed. You can start a hunt while the show is open." : "You can start a hunt on the morning of the show, when the cards are on the tables.";
  return <div className="page max-w-2xl!"><KidsHunt slug={show.slug} show={show.name} not={not} pokemon={!not && pokemonHunts(show)} welcome={state === "off" ? [] : kindTables(show)} /></div>;
}

export default withWord(KidsPage);

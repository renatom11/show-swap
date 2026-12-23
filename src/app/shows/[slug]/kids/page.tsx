import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KidsHunt } from "@/components/kids/KidsHunt";
import { getShowBySlug, kidsState, kindTables } from "@/lib/data";
import { showPhase } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return show ? { title: `Kids’ hunt at ${show.name}`, description: `Five things to spot together at the tables of ${show.name}.` } : { title: "Show not found" };
}

export default async function KidsPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const { state } = kidsState(show), phase = showPhase(show);
  const not = state === "open" ? "" : phase === "past" ? "This show is over." : state === "closed" ? "The doors are closed. Hunts are made while the tables are up." : "Hunts are made from what is on the tables, so they start when the doors open.";
  return <div className="page max-w-2xl!"><KidsHunt slug={show.slug} show={show.name} not={not} welcome={state === "off" ? [] : kindTables(show)} /></div>;
}

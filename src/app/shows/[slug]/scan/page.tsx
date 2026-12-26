import type { Metadata } from "next";
import Link from "@/components/Link";
import { withWord } from "@/components/word/with-word";
import { notFound } from "next/navigation";
import { getShowBySlug } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { LiveScan } from "./LiveScan";

interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Scan a slab at ${show.name}` : "Show not found", robots: { index: false } };
}

async function ShowScanPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const over = showPhase(show) === "past";
  return (
    <div className="page max-w-2xl! pt-3!">
      <p><Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{show.name}</Link></p>
      <h1 className="type-display mb-1 text-2xl md:text-4xl">Point at a slab</h1>
      <p className="mb-3 text-muted">{over ? "This show is over. The pages of the cards that were here still open." : "See what it goes for, and put it on your walk."}</p>
      <LiveScan slug={show.slug} />
    </div>
  );
}

export default withWord(ShowScanPage);

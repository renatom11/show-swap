import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getShowBySlug, knockKinds } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { kindLabel } from "@/lib/sell/kinds";
import { knockLine } from "@/lib/tables/words";
import { Knock } from "./Knock";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `For a table at ${show.name}` : "Show not found", robots: { index: false } };
}

/** What a visitor turns round and shows to somebody behind a table. It knows nothing of the visitor and of what they looked for. */
async function KnockPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, origin = siteOrigin(await headers());
  const back = <p className="text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{show.name}</Link></p>;
  if (showPhase(show) !== "live" || !origin || show.called_off) {
    return (
      <div className="page-narrow">
        {back}
        <h1 className="sr-only">For a table at {show.name}</h1>
        <EmptyState title={show.called_off ? "This show is called off" : "This is for the days of the show"} action={<Button href={base}>Back to the show</Button>}>{show.called_off ? "No table can join it now." : "While the show is on, you can show this page to a table that is not on ShowSwap yet."}</EmptyState>
      </div>
    );
  }
  const kinds = knockKinds(show);
  return (
    <div className="page-narrow">
      {back}
      <h1 className="sr-only">For a table at {show.name}</h1>
      <Knock
        url={`${origin}/my-shows/${show.slug}/quick`} show={show.name}
        lines={kinds.length ? kinds.map((k) => ({ key: k.kind, label: kindLabel(k.kind), text: knockLine(k, "live") })) : [{ key: "", label: "", text: knockLine(null, "live") }]}
      />
    </div>
  );
}

export default withWord(KnockPage);

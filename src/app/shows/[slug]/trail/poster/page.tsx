import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { one } from "@/app/_lib/form";
import { SignPage, signOptions } from "@/components/signs/Sign";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { countTrail, getShowBySlug } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Cards just to see: poster for ${show.name}` : "Show not found" };
}

export default async function TrailPosterPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const trail = `/shows/${show.slug}/trail`;
  const user = await requireUser(`${trail}/poster`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Cards just to see: poster for {show.name}</h1>
        <EmptyState title="Only the organizer can print this poster" action={<Button href={trail}>See the cards</Button>} />
      </div>
    );
  }
  if (show.called_off && showPhase(show) !== "past") {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Cards just to see: poster for {show.name}</h1>
        <EmptyState title="This show is called off" action={<Button href={`/shows/${show.slug}`}>Back to the show</Button>}>There is nothing to go and see. When the show takes place after all, the poster is here again.</EmptyState>
      </div>
    );
  }
  const sp = await searchParams;
  const origin = siteOrigin(await headers());
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={`/shows/${show.slug}/edit`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Edit {show.name}</Link></p>
      <PageHeader className="no-print" title="Poster: cards just to see" subtitle="For the entrance and the end of an aisle. The code opens the list: what there is to see, and the way to each booth." />
      <SignPage
        options={signOptions(one(sp.paper), one(sp.style))}
        here={`${trail}/poster`}
        content={origin ? {
          rail: `${show.name} · ${formatDateRange(show.starts_on, show.ends_on)}`,
          title: "The best cards here are not for sale.",
          invite: "Their owners will show you anyway. Scan to find them, and collect a stamp for each one you see.",
          url: `${origin}${trail}`,
        } : null}
      >
        {countTrail(show.id) === 0 && <Notice>No vendor has a personal collection card in their case for this show yet, so there is nothing to see yet.</Notice>}
      </SignPage>
    </div>
  );
}

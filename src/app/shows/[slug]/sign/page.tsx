import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { SignPage, signOptions } from "@/components/signs/Sign";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getShowBySlug } from "@/lib/data";
import { formatDateRange } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { one } from "../../../_lib/form";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Entrance sign for ${show.name}` : "Show not found" };
}

export default async function EntranceSignPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await requireUser(`${base}/sign`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Entrance sign for {show.name}</h1>
        <EmptyState title="Only the organizer can print this sign" action={<Button href={base}>Back to the show</Button>}>
          Have a table at this show? Your own booth sign is under My table.
        </EmptyState>
      </div>
    );
  }
  const sp = await searchParams, off = show.called_off !== "";
  const origin = siteOrigin(await headers());
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader className="no-print" title="Entrance sign" subtitle={off ? "A sheet for the door: whoever comes reads that the show is called off." : "A poster for the door and the ticket table. The code opens the show’s page, where people search every booth."} />
      <p className="no-print -mt-3 mb-6"><Link href={`${base}/post`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{off ? "Post that it is called off" : "Post a picture of the hall"}</Link></p>
      <SignPage
        options={signOptions(one(sp.paper), one(sp.style))}
        here={`${base}/sign`}
        content={origin ? {
          rail: `${show.name} · ${formatDateRange(show.starts_on, show.ends_on)}`,
          title: off ? "Called off" : "Is that card at the show?",
          invite: off ? "This show does not take place. Scan to read it on the show’s page." : "Search every booth. Scan to look up a card and get the booth number.",
          url: `${origin}${base}`,
        } : null}
      />
    </div>
  );
}

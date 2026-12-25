import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { joinNames } from "@/lib/away";
import { getShowBySlug, getShowHours, hallDesk } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { hoursLine } from "@/lib/hours";
import { entryLine, hallText } from "@/lib/post/words";
import { HallMaker } from "./HallMaker";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Post the hall of ${show.name}` : "Show not found" };
}

export default async function HallPostPage({ params }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, phase = showPhase(show);
  const user = await requireUser(`${base}/post`);
  if (show.organizer_id !== user.id || phase === "past") {
    const over = show.organizer_id === user.id;
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Post the hall of {show.name}</h1>
        <EmptyState title={over ? "This show is over" : "Only the organizer makes this picture"} action={<Button href={base}>Back to the show</Button>}>
          {over ? "The picture is for the weeks before, while the hall fills up." : "Have a table at this show? A picture of your own case is under My table."}
        </EmptyState>
      </div>
    );
  }
  const facts = hallDesk(user.id, show.id), hours = hoursLine(show.starts_on, getShowHours(show)), entry = entryLine(show.entry, show.entry_child);
  const text = hallText({
    vendors: facts.vendors, cards: facts.cards, sold: facts.sold ? 1 : 0, show: show.name, venue: show.venue, address: show.address, place: facts.show.place, hours, entry,
    from: show.starts_on, to: show.ends_on, live: phase === "live", off: show.called_off !== "", url: `${siteOrigin(await headers()) ?? ""}${base}`,
  });
  const off = show.called_off !== "", lacks = off ? [] : [!hours && "the door times", !show.venue && "the hall", !entry && "the entry"].filter((l) => l !== false);
  return (
    <div className="page">
      <p className="mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader title={off ? "Say that it is called off" : facts.vendors ? "Post the hall" : "Post your show"} subtitle={off ? "A picture and a text for everybody who saw the date somewhere. Post it where you posted the show." : facts.map && facts.vendors ? "Your floor plan as it fills up, colored by what each table brings." : facts.vendors ? "Who is on ShowSwap already. With more tables it becomes your floor plan." : "When and where, with the link. As tables join, the picture shows them."} />
      <HallMaker facts={facts} slug={show.slug} text={text} early={!off && showPhase(show) === "upcoming"} />
      {lacks.length > 0 && <p className="mt-6 text-muted">The text does not say {joinNames(lacks)}, because the show page does not. <Link href={`${base}/edit`} className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4">Add {lacks.length === 1 ? "it" : "them"}</Link></p>}
    </div>
  );
}

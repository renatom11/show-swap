import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FoundBox } from "@/components/found/FoundBox";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { foundHall, getShowBySlug } from "@/lib/data";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return show ? { title: `Found a box of cards? At ${show.name}`, description: `A few plain questions, and the tables at ${show.name} to show your cards to. No account needed.` } : { title: "Show not found" };
}

/** The way into "Sell my cards" for somebody who does not know what they have (src/lib/found). */
async function FoundPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), hall = foundHall(user?.id ?? 0, show);
  return (
    <div className="page max-w-5xl!">
      {hall ? <FoundBox hall={hall} signedIn={user !== null} /> : (
        <>
          <p className="mb-1"><Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
          <h1 className="type-display text-heading md:text-4xl">Found a box of cards?</h1>
          <EmptyState className="mt-6" title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>At the next show, this page tells you which tables to go to. Until then: do not clean the cards, and keep them dry. There is no hurry.</EmptyState>
        </>
      )}
    </div>
  );
}

export default withWord(FoundPage);

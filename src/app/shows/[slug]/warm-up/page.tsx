import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { tasteFor } from "@/app/_lib/taste";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, warmUpDeck } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { SHORTEST } from "@/lib/taste";
import { one } from "../../../_lib/form";
import { Result } from "./Result";
import { WarmUpGame } from "./WarmUpGame";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return {
    title: show ? `Cards you may like at ${show.name}` : "Show not found",
    description: show ? `Say yes or no to a dozen cards from the cases at ${show.name}, and get a walk of the booths that have cards you like.` : undefined,
  };
}

async function WarmUpPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const { again: more, erased } = await searchParams, again = one(more) === "1";
  const user = await getCurrentUser();
  const back = (
    <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link>
  );
  if (showPhase(show) === "past") {
    return (
      <div className="page max-w-2xl!">
        {back}
        <h1 className="sr-only">Cards you may like</h1>
        <EmptyState className="mt-2" title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>This only works with cards you can go and see.</EmptyState>
      </div>
    );
  }

  const taste = await tasteFor(user?.id ?? null);
  // Somebody who played at another show is known here too, and gets this show's booths at once.
  if (taste.length && !again) return <Result show={show} userId={user?.id ?? null} taste={taste} back={back} />;

  const { deck, least, most, different } = warmUpDeck(show.id, user?.id ?? null);
  if (!most) {
    return (
      <div className="page max-w-2xl!">
        {back}
        <h1 className="sr-only">Cards you may like</h1>
        <EmptyState className="mt-2" title="Not enough cards here yet" action={<><Button href={base}>See the show</Button><Button href={ROUTES.wants} variant="secondary">Write a want list</Button></>}>
          {different ? `Vendors have put ${plural(different, "card")} in their cases so far.` : "No vendor has filled a case yet."} Come back closer to the show and this will have something to ask you about.
        </EmptyState>
      </div>
    );
  }
  return (
    <section className="felt overflow-x-clip min-h-[calc(100dvh-7.75rem)] md:min-h-[calc(100dvh-3.75rem)]" style={most < SHORTEST || erased ? { "--notice": "4rem" } as CSSProperties : undefined}>
      <div className="page-x pb-4 md:pb-8">
        <div className="flex min-h-11 items-center">{back}</div>
        {one(erased) === "1" && !taste.length && <p role="status" className="mx-auto mb-3 max-w-md text-center font-bold text-on-felt">Erased. ShowSwap knows nothing about what you like.</p>}
        {most < SHORTEST && (
          <p className="mx-auto mb-3 max-w-md text-center text-on-felt">Only {plural(different, "different card")} in the cases here so far, so this is a short one: {most} questions.</p>
        )}
        <WarmUpGame showId={show.id} slug={show.slug} who={user?.id ?? null} deck={deck} least={least} most={most} known={taste.filter((a) => a.show_id !== show.id).map(({ card, liked }) => ({ card, liked }))} />
      </div>
    </section>
  );
}

export default withWord(WarmUpPage);

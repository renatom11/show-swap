import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { MAX_LOOP_OFFERS, getRegistration, getShowBySlug, loopOptions } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { saveOffersAction } from "../actions";
import { OfferPicker } from "./OfferPicker";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Cards I’d trade at this show" };

async function LoopCardsPage({ params }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const back = `/shows/${show.slug}/loops`;
  const user = await requireUser(`${back}/cards`);
  if (showPhase(show) === "past" || getRegistration(user.id, show.id)) redirect(back);
  const options = loopOptions(user.id, show.id);
  return (
    <div className="page max-w-2xl! pb-0!">
      <p className="mb-1">
        <Link href={back} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>Three-way trades</Link>
      </p>
      <h1 className="type-display text-heading md:text-4xl">What would you trade here?</h1>
      <p className="mt-2">Only for {show.name}. Your collection stays private: a card you tick is shown only to people it would make a trade with, as belonging to “another collector”. Your name is shown when everyone has said yes.</p>
      {options.length === 0 ? (
        <EmptyState className="my-6" title="No cards to pick from" action={<Button href={ROUTES.myCards}>My cards</Button>}>Add the cards you would trade to your collection first. Personal collection cards are never offered.</EmptyState>
      ) : (
        <OfferPicker options={options} max={MAX_LOOP_OFFERS} action={saveOffersAction.bind(null, show.id)} />
      )}
    </div>
  );
}

export default withWord(LoopCardsPage);

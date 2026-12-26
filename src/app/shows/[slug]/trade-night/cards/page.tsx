import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { getNight, getNightBinder, getShowBySlug, MAX_NIGHT_CARDS } from "@/lib/data";
import { binderAction } from "../actions";
import { BinderPicker } from "./BinderPicker";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Cards for the trade night", robots: { index: false } };

async function NightCardsPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const back = `/shows/${show.slug}/trade-night`;
  const user = await requireUser(`${back}/cards`);
  const night = getNight(show.id, user.id);
  if (!night?.me || night.info.state === "over" || !["coming", "here", "away"].includes(night.me.status)) redirect(back);
  const { cards } = getNightBinder(user.id, show.id);
  return (
    <div className="page max-w-2xl! pb-0!">
      <p className="mb-1"><Link href={back} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>Trade night</Link></p>
      <h1 className="type-display text-heading md:text-4xl">What is in your binder?</h1>
      <p className="mt-2">Somebody at your table hears about a card only if it fits what they look for. Personal collection cards never come along.</p>
      {cards.length === 0 ? (
        <EmptyState className="my-6" title="No cards to pick from" action={<Button href={ROUTES.myCards}>My cards</Button>}>Add the cards you would trade to your collection first. Without them you still get a table, for the cards you want.</EmptyState>
      ) : (
        <BinderPicker
          max={MAX_NIGHT_CARDS} action={binderAction.bind(null, show.id)}
          cards={cards.map(({ card_id, name, set_name, card_number, year, variant, grader, grade, category, image_url, condition, along, intent }) => ({ id: card_id, name, set_name, card_number, year, variant, grader, grade, category, image_url, condition, along, trade: intent !== "for_sale" }))}
        />
      )}
    </div>
  );
}

export default withWord(NightCardsPage);

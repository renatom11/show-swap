import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RouteProps } from "@/app/cards/_lib/options";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, formatDateRange } from "@/components/format";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, PageHeader, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { closedForGood, getShowBySlug, gotAway, type Away } from "@/lib/data";
import { askAwayAction, takeBackAwayAction, tellAwayAction } from "./actions";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `The ones that got away at ${show.name}` : "Show not found", robots: { index: false } };
}

async function GotAwayPage({ params }: RouteProps<"slug">) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await requireUser(`${base}/got-away`);
  const over = closedForGood(show), cards = over ? gotAway(user.id, show) : [];
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader title="The ones that got away" subtitle={cards.length ? `Cards you came close to at ${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}` : undefined} />
      {cards.length === 0 ? (
        <EmptyState title={over ? "None that we know of" : "The show is not over yet"} action={<Button href={over ? ROUTES.wants : base}>{over ? "Go to my want list" : "See the show"}</Button>}>
          {over ? "A card you had on hold, asked about or put on your walk is listed here when you went home without it." : "When it has closed for good, this page lists the cards you came close to and did not get."}
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line border-y border-line">{cards.map((a) => <Row key={a.card.show_card_id} away={a} slug={show.slug} />)}</ul>
          <p className="mt-6 text-sm text-muted">Only you can see this list. We only know what people note on ShowSwap: a card can be sold without anybody marking it.</p>
        </>
      )}
    </div>
  );
}

function Row({ away: { card, text, step }, slug }: { away: Away; slug: string }) {
  return (
    <li className="flex items-start gap-3 py-4">
      <div className="w-12 shrink-0"><CardFace card={card} compact /></div>
      <div className="min-w-0 flex-1">
        <h2 className="font-bold wrap-anywhere"><Link href={`/shows/${slug}/cards/${card.show_card_id}`} className="underline-offset-4 hover:underline">{card.name}</Link></h2>
        <p className="text-sm text-muted">{[cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 mb-2 wrap-anywhere">{text}</p>
        {step.do === "open" ? <Button href={step.href} variant="secondary" size="sm">{step.label}</Button>
          : step.do === "ask" ? (step.asked === null ? (
            <ActionForm action={askAwayAction.bind(null, slug, card.show_card_id, step.show_id)}>
              <SubmitButton size="sm" pendingLabel="Asking…">Ask them to bring it</SubmitButton>
              <p className="mt-1.5 text-sm text-muted">They hear that someone is looking, not who.</p>
            </ActionForm>
          ) : (
            <ActionForm action={takeBackAwayAction.bind(null, slug, step.asked, card.vendor_id)} className="flex flex-wrap items-center gap-x-3">
              <p className="font-bold">You asked. You get an alert if it goes in their case.</p>
              <SubmitButton variant="ghost" size="sm" className="px-0!">Take it back</SubmitButton>
            </ActionForm>
          )) : step.covered ? (
            <p className="text-sm"><Link href={ROUTES.wants} className="font-bold underline underline-offset-4 wrap-anywhere">“{step.covered}” on your want list</Link> tells you when one is listed at a show.</p>
          ) : (
            <ActionForm action={tellAwayAction.bind(null, slug, card.show_card_id)}>
              <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">Tell me when one is listed</SubmitButton>
            </ActionForm>
          )}
      </div>
    </li>
  );
}

export default withWord(GotAwayPage);

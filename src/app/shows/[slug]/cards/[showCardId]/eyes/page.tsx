import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { toId, type RouteProps } from "@/app/cards/_lib/options";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { Button, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { NoNew } from "@/components/FirstFrom";
import { withWord } from "@/components/word/with-word";
import { eyesOnCard, getCaseEntry, getShowBySlug, whyNoWords } from "@/lib/data";
import { AskForm } from "./AskForm";

export const metadata: Metadata = { title: "Ask for a second pair of eyes", robots: { index: false } };

async function AskEyesPage({ params }: RouteProps<"slug" | "showCardId">) {
  const { slug, showCardId } = await params;
  const show = getShowBySlug(slug);
  const card = getCaseEntry(toId(showCardId) ?? 0);
  if (!show || !card || card.show_id !== show.id) notFound();
  const back = `/shows/${show.slug}/cards/${card.show_card_id}`;
  const user = await requireUser(`${back}/eyes`);
  const eyes = eyesOnCard(user.id, card.show_card_id);
  if (!eyes) redirect(back);
  if (eyes.mine?.status === "open") redirect(`/eyes/${eyes.mine.id}`);
  const shut = whyNoWords(user.id, card.vendor_id, { showCardId: card.show_card_id });
  return (
    <div className="page max-w-2xl!">
      <p className="mb-2"><Link href={back} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{card.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Ask for a second pair of eyes</h1>
      <div className="mt-4 mb-6 flex gap-4">
        <div className="w-20 shrink-0"><CardFace card={card} /></div>
        <div className="min-w-0">
          <p className="font-bold wrap-anywhere">{card.name}</p>
          <p className="text-muted wrap-anywhere">{[cardSetLine(card), cardGradeLine(card)].filter(Boolean).join(" · ")}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2"><BoothTag card booth={card.booth} /><span className="font-semibold wrap-anywhere">{card.vendor_name}</span></p>
        </div>
      </div>
      {eyes.why_not ? (
        <div className="space-y-4">
          <Notice>{eyes.why_not}.</Notice>
          {shut ? <NoNew why={shut} /> : <Button href={`/inbox/new?vendor=${card.vendor_id}&show=${show.id}&card=${card.show_card_id}`} prefetch={false}>Message {card.vendor_name}</Button>}
        </div>
      ) : (
        <>
          <p className="mb-6 text-lg leading-snug">
            Whether you are at the show or not: somebody who is about to walk past booth {card.booth || "it"} anyway can stop and look for you. {card.vendor_name} is told that somebody asked, and can answer too.
          </p>
          <AskForm showCardId={card.show_card_id} items={eyes.items} words={!shut} />
          <p className="mt-4 text-sm text-muted">It’s a favor, so there may be no answer. It ends when the doors close, and it does not hold the card. Your name stays out of it until somebody has answered.</p>
        </>
      )}
    </div>
  );
}

export default withWord(AskEyesPage);

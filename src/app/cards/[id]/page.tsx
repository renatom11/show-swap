import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { MissingNote } from "@/components/missing/MissingNote";
import { PhotoLink } from "@/components/PhotoLink";
import { StoryForm } from "@/components/trail/StoryForm";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MarketQuotes } from "@/components/MarketQuotes";
import { rawCardWords } from "@/lib/guess/eye";
import { myGuesses } from "../../_lib/eye";
import { besideKind, showToSellAt, cardMarket, getCard, getPassport, getStories, isHandedOver, myMissing, noticesForCards, sawMissing } from "@/lib/data";
import { plural } from "@/components/format";
import { cardTitle, nowIso } from "@/lib/format";
import { CardForm, DeleteCardForm } from "../_components/CardForm";
import { HandedOver, PassportPanel } from "../_components/PassportPanel";
import { SOURCE_LABEL, toId, type RouteProps } from "../_lib/options";

export async function generateMetadata({ params }: RouteProps<"id">): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/cards/${id}`);
  const card = getCard(toId(id) ?? 0);
  return { title: card && card.owner_id === user.id ? `Edit ${card.name}` : "Card not found" };
}

export default async function EditCardPage({ params, searchParams }: RouteProps<"id">) {
  const { id } = await params;
  const sp = await searchParams;
  const from = sp.case;
  const fromCase = typeof from === "string" && /^[a-z0-9-]+$/.test(from) ? from : undefined;
  const user = await requireUser(`/cards/${id}`);
  const card = getCard(toId(id) ?? 0);
  // Someone else's card looks the same as a missing one.
  if (!card || card.owner_id !== user.id) notFound();
  if (isHandedOver(card.id)) {
    return (
      <div className="page-narrow">
        <p className="mb-1 text-sm"><Link href="/cards" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My cards</Link></p>
        <PageHeader title="Handed over" subtitle={cardTitle(card)} />
        <HandedOver card={card} userId={user.id} />
        <div className="mt-8"><DeleteCardForm card={{ id: card.id, name: card.name }} /></div>
      </div>
    );
  }
  const notice = noticesForCards(user.id, [card.id]).get(card.id);
  if (notice) sawMissing(user.id, [notice.id]);
  const mine = myMissing(user.id, card.id);
  const market = cardMarket(card);
  const passport = getPassport(card.id);
  // Whoever holds a raw card may be about to pay for a grade.
  const eye = card.grader ? "" : rawCardWords(await myGuesses(user));
  // The raw card in their hand, while they stand in a hall with one like it in a slab.
  const hall = card.grader ? null : showToSellAt(user.id), like = hall && besideKind(hall, card, user.id);
  const travelled = passport && passport.shows > 0 && `Its passport: ${plural(passport.shows, "show")}${passport.moves ? `, changed hands ${passport.moves === 1 ? "once" : `${passport.moves} times`}` : ""}`;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={fromCase ? `/my-shows/${fromCase}` : "/cards"} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{fromCase ? "My case" : "My cards"}</Link></p>
      <PageHeader title="Edit card" subtitle={cardTitle(card)} />
      {sp.found && <Notice tone="success" className="mb-5">Good to hear. The notice is over, and everybody who was told knows. If the card is in a case, check where it says the card is.</Notice>}
      {notice && <MissingNote notice={notice} className="mb-5" />}
      {mine && mine.status !== "removed" && (
        <Notice className="mb-5">{mine.status === "paused" ? "Your missing notice about this slab is paused." : "You put up a notice that this slab is missing."} <Link href={`/cards/${card.id}/missing`} className="font-bold underline underline-offset-4">Open the notice</Link></Notice>
      )}
      {/* Whoever misses it does not look for that under a long form. */}
      {(travelled || (card.grader && card.cert_number && !mine)) && (
        <p className="-mt-3 mb-4 flex flex-wrap gap-x-5">
          {card.grader && card.cert_number && !mine && <Link href={`/cards/${card.id}/missing`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">I can’t find this slab</Link>}
          {travelled && <a href={`#passport-${card.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{travelled}</a>}
        </p>
      )}
      <div className="mb-5 flex items-start gap-4">
        <div className="felt w-24 shrink-0 rounded-lg p-2"><CardFace card={card} compact /></div>
        {card.source !== "manual" && (
          <Notice className="min-w-0 flex-1 text-sm">
            Imported from {SOURCE_LABEL[card.source]}. When you import again, the card’s details and market value are refreshed. Your note and for-sale choice stay as you set them here.
          </Notice>
        )}
      </div>
      {like && (
        <p className="mb-3"><Link href={`/shows/${hall.slug}/beside?card=${card.id}`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{`${like === "same" ? "Hold it next to one in a slab" : "Hold it next to a slab of its set"}, at ${hall.name}`}</Link></p>
      )}
      {eye && <p className="mb-4 leading-snug" data-eye>{eye}</p>}
      <PhotoLink url={card.image_url} className="-mt-3 mb-4" />
      <CardForm key={card.updated_at} card={card} fromCase={fromCase} />
      <MarketQuotes quotes={market.quotes} links={market.links} now={nowIso()} compact audience="vendor" className="mt-8" />
      {card.intent === "pc" && (
        <Panel title="Its placard" className="mt-8"><StoryForm cardId={card.id} name={card.name} story={getStories([card.id]).get(card.id) ?? ""} /></Panel>
      )}
      <PassportPanel card={card} userId={user.id} className="mt-8" />
      <div className="mt-8"><DeleteCardForm card={{ id: card.id, name: card.name }} /></div>
    </div>
  );
}

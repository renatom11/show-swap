import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { PhotoLink } from "@/components/PhotoLink";
import { StoryForm } from "@/components/trail/StoryForm";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MarketQuotes } from "@/components/MarketQuotes";
import { cardMarket, getCard, getPassport, getStories, isHandedOver } from "@/lib/data";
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
  const at = (await searchParams).case;
  const fromCase = typeof at === "string" && /^[a-z0-9-]+$/.test(at) ? at : undefined;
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
  const market = cardMarket(card);
  const passport = getPassport(card.id);
  const travelled = passport && passport.shows > 0 && `Its passport: ${plural(passport.shows, "show")}${passport.moves ? `, changed hands ${passport.moves === 1 ? "once" : `${passport.moves} times`}` : ""}`;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={fromCase ? `/my-shows/${fromCase}` : "/cards"} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{fromCase ? "My case" : "My cards"}</Link></p>
      <PageHeader title="Edit card" subtitle={cardTitle(card)} />
      {travelled && <p className="-mt-3 mb-4"><a href={`#passport-${card.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{travelled}</a></p>}
      <div className="mb-5 flex items-start gap-4">
        <div className="felt w-24 shrink-0 rounded-lg p-2"><CardFace card={card} compact /></div>
        {card.source !== "manual" && (
          <Notice className="min-w-0 flex-1 text-sm">
            Imported from {SOURCE_LABEL[card.source]}. When you import again, the card’s details and market value are refreshed. Your note and for-sale choice stay as you set them here.
          </Notice>
        )}
      </div>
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

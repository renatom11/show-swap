import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { StoryForm } from "@/components/trail/StoryForm";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MarketQuotes } from "@/components/MarketQuotes";
import { cardMarket, getCard, getStories } from "@/lib/data";
import { cardTitle, nowIso } from "@/lib/format";
import { CardForm, DeleteCardForm } from "../_components/CardForm";
import { SOURCE_LABEL, toId, type RouteProps } from "../_lib/options";

export async function generateMetadata({ params }: RouteProps<"id">): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/cards/${id}`);
  const card = getCard(toId(id) ?? 0);
  return { title: card && card.owner_id === user.id ? `Edit ${card.name}` : "Card not found" };
}

export default async function EditCardPage({ params }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/cards/${id}`);
  const card = getCard(toId(id) ?? 0);
  // Someone else's card looks the same as a missing one.
  if (!card || card.owner_id !== user.id) notFound();
  const market = cardMarket(card);
  return (
    <div className="page-narrow">
      <p className="mb-3 text-sm"><Link href="/cards" className="font-bold underline underline-offset-4">My cards</Link></p>
      <PageHeader title="Edit card" subtitle={cardTitle(card)} />
      <div className="mb-5 flex items-start gap-4">
        <div className="felt w-24 shrink-0 rounded-lg p-2"><CardFace card={card} compact /></div>
        {card.source !== "manual" && (
          <Notice className="min-w-0 flex-1 text-sm">
            Imported from {SOURCE_LABEL[card.source]}. When you import again, the card’s details and market value are refreshed. Your note and for-sale choice stay as you set them here.
          </Notice>
        )}
      </div>
      <MarketQuotes quotes={market.quotes} links={market.links} now={nowIso()} compact audience="vendor" className="mb-6" />
      <CardForm key={card.updated_at} card={card} />
      {card.intent === "pc" && (
        <Panel title="Its placard" className="mt-8"><StoryForm cardId={card.id} name={card.name} story={getStories([card.id]).get(card.id) ?? ""} /></Panel>
      )}
      <div className="mt-8"><DeleteCardForm card={{ id: card.id, name: card.name }} /></div>
    </div>
  );
}

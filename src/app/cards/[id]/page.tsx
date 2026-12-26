import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { MissingNote } from "@/components/missing/MissingNote";
import { PhotoLink } from "@/components/PhotoLink";
import { StoryForm } from "@/components/trail/StoryForm";
import { Notice, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { noteOff } from "@/lib/sell/kinds";
import { MarketValue } from "@/components/MarketValue";
import { PaidHere } from "@/components/told/PaidHere";
import { MarketQuotes } from "@/components/MarketQuotes";
import { TryPriceAgain } from "@/components/TryPriceAgain";
import { rawCardWords } from "@/lib/guess/eye";
import { myGuesses } from "../../_lib/eye";
import { backMarks, besideKind, showToSellAt, wentOf, outOfCase, cardMarket, fileNotesOf, getCard, getPassport, getStories, gotAt, openToday, keptFigures, ownValues, isDisputed, isHandedOver, myMissing, noticesForCards, promisedBy, sawMissing, whereLent } from "@/lib/data";
import { plural } from "@/components/format";
import { cardTitle, nowIso } from "@/lib/format";
import { CardForm, DeleteCardForm, NotSoldForm } from "../_components/CardForm";
import { promisedWords, wentWords } from "../_lib/went";
import { HandedOver, PassportPanel } from "../_components/PassportPanel";
import { SOURCE_LABEL, toId, type RouteProps } from "../_lib/options";

export async function generateMetadata({ params }: RouteProps<"id">): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser(`/cards/${id}`);
  const card = getCard(toId(id) ?? 0);
  return { title: card && card.owner_id === user.id ? `Edit ${card.name}` : "Card not found" };
}

async function EditCardPage({ params, searchParams }: RouteProps<"id">) {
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
  const lent = whereLent(user.id, card.id);
  const market = cardMarket(card), sold = market.links.find((l) => l.source === "ebay")?.url;
  // Bought at a show: the number it had there goes on, and what they paid stands next to it.
  const bought = gotAt(user.id, [card.id]).get(card.id), kept = !market.quotes.length && keptFigures(user.id, [card.id]).get(card.id), quotes = kept ? [kept] : market.quotes, value = bought && ownValues([card.id], user.id)[card.id];
  const passport = getPassport(card.id);
  // Whoever holds a raw card may be about to pay for a grade.
  const eye = card.grader ? "" : rawCardWords(await myGuesses(user));
  // The raw card in their hand, while they stand in a hall with one like it in a slab.
  const hall = card.grader ? null : showToSellAt(user.id), like = hall && besideKind(hall, card, user.id);
  const gone = wentOf(user.id, [card.id]).get(card.id), back = backMarks(user.id, [card.id]).get(card.id), promised = gone?.as ? undefined : promisedBy(user.id).get(card.id);
  const travelled = passport && passport.shows > 0 && `Its passport: ${plural(passport.shows, "show")}${passport.moves ? `, ${plural(passport.moves, "new owner")}` : ""}`;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={fromCase ? `/my-shows/${fromCase}` : "/cards"} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{fromCase ? "My case" : "My cards"}</Link></p>
      <PageHeader title="Edit card" subtitle={cardTitle(card)} />
      {sp.found && <Notice tone="success" className="mb-5">Good to hear. The notice is over, and everybody who was told knows. If the card is in a case, check where it says the card is.</Notice>}
      {back && <Notice className="mb-5"><b>{back.words}.</b> Nobody can sell it before both sides have said the same. <Link href={back.href} className="font-bold underline underline-offset-4">Open the trade</Link></Notice>}
      {gone && !back && <Notice className="mb-5">{wentWords(gone, card.quantity) || `${gone.as === "traded" ? "It is marked traded" : `You marked it ${gone.as}`}`}. {outOfCase(user.id, card.id) === null ? "If that was a mistake, put it back on sale in the case it went from." : <NotSoldForm cardId={card.id} one={!gone.as || gone.sold + gone.traded > 1} />}</Notice>}
      {promised && <Notice className="mb-5">{promisedWords(promised)}. {promised.out ? "When you have it back, say so on the trade." : promised.asks ? "Is that right?" : "If nothing comes of the trade, stop it, and you can offer the card again."} <Link href={promised.href} className="font-bold underline underline-offset-4">{promised.asks ? "Answer on the trade" : "Open the trade"}</Link></Notice>}
      {isDisputed(card.id, user.id) && <Notice className="mb-5"><b>Disputed.</b> The person you got this from says that the trade never happened, so they count it as theirs. If you do not have it, delete it below.</Notice>}
      {notice && <MissingNote notice={notice} className="mb-5" />}
      {lent && <Notice className="mb-5">{lent.words} <Link href={lent.href} className="font-bold underline underline-offset-4">How it stands</Link>. Until it is back you can only change your note, its value, its photo and whether it is for sale.</Notice>}
      {mine && mine.status !== "removed" && (
        <Notice className="mb-5">{mine.status === "paused" ? "Your missing notice about this slab is paused." : "You put up a notice that this slab is missing."} <Link href={`/cards/${card.id}/missing`} className="font-bold underline underline-offset-4">Open the notice</Link></Notice>
      )}
      <div className="mb-5 flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="felt w-24 shrink-0 rounded-lg p-2"><CardFace card={card} compact /></div>
        <div className="flex min-w-0 flex-1 basis-40 flex-col items-start leading-snug empty:hidden">
          {like && <Link href={`/shows/${hall.slug}/beside?card=${card.id}`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{`${like === "same" ? "Hold it next to one in a slab" : "Hold it next to a slab of its set"}, at ${hall.name}`}</Link>}
          {/* Whoever misses it does not look for that under a long form. */}
          {card.grader && card.cert_number && !mine && <Link href={`/cards/${card.id}/missing`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">I can’t find this slab</Link>}
          {travelled && <a href={`#passport-${card.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{travelled}</a>}
          {sold && <a href={sold} target="_blank" rel="noopener noreferrer" data-sold className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">What it sold for<span className="sr-only"> on eBay (opens in a new tab)</span></a>}
          <PhotoLink url={card.image_url} />
        </div>
      </div>
      {bought && (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2" data-bought-for>
          {value && <MarketValue value={value} layout="block" whose="your" />}
          <div className="min-w-0 flex-1 basis-48"><PaidHere who={user.id} where={bought} sold={gone?.sold ? "some" : undefined} open={openToday()} /></div>
        </div>
      )}
      {eye && <p className="mb-4 leading-snug" data-eye>{eye}</p>}
      <CardForm key={card.updated_at} card={card} noteOff={noteOff(card.notes)} fileNote={fileNotesOf(user.id, [card.id]).get(card.id)} fromCase={fromCase} fill={typeof sp.fill === "string" ? sp.fill : undefined}
        about={card.source !== "manual" && <p className="text-sm text-muted">Imported from {SOURCE_LABEL[card.source]}. When you import again, these details and the market value are refreshed. Your note and for-sale choice stay as you set them here.</p>} />
      <MarketQuotes quotes={quotes} links={market.links} silent={market.silent} again={<TryPriceAgain cardId={card.id} />} now={nowIso()} fold audience="vendor" className="mt-3" />
      {card.intent === "pc" && (
        <Panel title="Its placard" className="mt-8"><StoryForm cardId={card.id} name={card.name} story={getStories([card.id]).get(card.id) ?? ""} /></Panel>
      )}
      <PassportPanel card={card} userId={user.id} className="mt-8" />
      <div className="mt-8"><DeleteCardForm card={{ id: card.id, name: card.name }} /></div>
    </div>
  );
}

export default withWordAlong(EditCardPage);

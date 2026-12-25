import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { refreshPricesLater } from "@/app/_lib/prices";
import { errorMessage, parseId } from "@/app/reservations/_lib/forms";
import { BoothTag } from "@/components/BoothTag";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import {
  draftCounter, draftTradeAtTable, draftTradeForCard, draftTradeForThread, getCaseEntry, getMyOpenTradeFor, getRegistration, ownValues, MAX_TRADE_CARDS, MAX_TRADE_NOTE,
  NotFoundError, openToTrade, type TradeDraft, type TradeOption,
  isNewTo,
} from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { PickerCard } from "../_components/CardPicker";
import { TradeBuilder } from "../_components/TradeBuilder";

export const metadata: Metadata = { title: "Propose a trade", robots: { index: false } };

const KINDS = ["counter", "thread", "table", "card"] as const;

/** "12,34" -> [12, 34]. */
const idList = (value: string | string[] | undefined) => (typeof value === "string" ? value.split(",").slice(0, MAX_TRADE_CARDS).flatMap((v) => parseId(v) ?? []) : []);

/** /trades/new?card=<showCardId> | ?thread=<threadId> | ?counter=<tradeId> | ?table=<handshake id>&booth=<show card ids>&bag=<card ids>. Opening it changes nothing. */
export default async function NewTradePage({ searchParams }: PageProps<"/trades/new">) {
  const query = await searchParams;
  const kind = KINDS.find((k) => query[k] !== undefined);
  const id = kind ? parseId(query[kind]) : null;
  if (!kind || id === null) notFound();
  const picked = kind === "table" ? { booth: idList(query.booth), visitor: idList(query.bag) } : { booth: [], visitor: [] };
  const user = await requireUser(`/trades/new?${kind}=${id}${kind === "table" ? `&booth=${picked.booth.join(",")}&bag=${picked.visitor.join(",")}` : ""}`);

  let d: TradeDraft;
  try {
    d = kind === "table" ? draftTradeAtTable(user.id, id, picked) : kind === "counter" ? draftCounter(user.id, id) : kind === "thread" ? draftTradeForThread(user.id, id) : draftTradeForCard(user.id, id);
  } catch (err) {
    if (kind === "table" && err instanceof NotFoundError) return <Refused title="This list has ended">The two of you are no longer looking at it, so a trade can’t start from it.</Refused>;
    if (err instanceof NotFoundError) notFound();
    return <Refused title={kind === "counter" ? undefined : "You can’t start a trade here yet"}>{errorMessage(err)}.</Refused>;
  }
  if (showPhase(d.show) === "past") return <Refused>This show has ended.</Refused>;

  // The card this started from, when it cannot be part of a proposal.
  const start = kind === "card" ? getCaseEntry(id) : null;
  const notOpen = start && !openToTrade(start.intent) ? start.name : null;
  const already = kind === "card" ? getMyOpenTradeFor(user.id, id) : null;
  const values = ownValues([...d.give, ...d.get].map((o) => o.card_id));
  const withValue = (options: TradeOption[]): PickerCard[] => options.map((o) => ({ ...o, value: values[o.card_id] ?? null }));
  refreshPricesLater(d.get.map((o) => o.card_id));
  const atTable = kind !== "table" ? null : d.i_am_vendor ? `/my-shows/${d.show.slug}/table?with=${id}` : `/shows/${d.show.slug}/vendors/${getRegistration(d.vendor_id, d.show.id)?.id}/table?on=1`;
  const back = atTable ?? (d.thread_id !== null ? `/inbox/${d.thread_id}` : `/shows/${d.show.slug}/cards/${id}`);

  return (
    <div className="page max-w-4xl!">
      <p className="mb-3">
        <Link href={back} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">
          {atTable ? "Back to the list" : d.thread_id !== null ? "Back to the conversation" : "Back to the card"}
        </Link>
      </p>
      <PageHeader
        title={kind === "counter" ? "Change the cards" : "Propose a trade"}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>With <b className="text-ink">{d.other_name}</b> at {d.show.name}</span>
            {!d.i_am_vendor && d.booth && <BoothTag booth={d.booth} />}
          </span>
        }
        className="mb-5!"
      />
      {kind === "counter" && (
        <p className="mb-5">Add or remove cards on either side and send it back. {d.other_name} can then accept it, change it again or decline.</p>
      )}
      {notOpen && (
        <p className="mb-5 rounded-lg bg-neutral-bg px-4 py-3 font-semibold text-neutral-fg">
          {notOpen} is not marked for trade, so it can’t be in a proposal. You can pick other cards from this case, or ask about it in a message.
        </p>
      )}
      {already && (
        <p className="mb-5 rounded-lg bg-trade-bg px-4 py-3 font-semibold text-trade-fg">
          You already have an open trade for this card. <Link href={`/inbox/${already.thread_id}`} prefetch={false} className="underline underline-offset-4">See it in your conversation</Link>
        </p>
      )}
      <TradeBuilder
        threadId={kind === "thread" ? d.thread_id : null}
        counterId={kind === "counter" ? id : null}
        table={atTable ? { id, back: atTable } : undefined}
        give={withValue(d.give)}
        get={withValue(d.get)}
        selectedGive={d.selected_give}
        selectedGet={d.selected_get}
        otherName={d.other_name}
        iAmVendor={d.i_am_vendor}
        maxCards={MAX_TRADE_CARDS}
        maxNote={isNewTo(user.id, d.other_id) ? 0 : MAX_TRADE_NOTE}
        giveHint={
          d.collection_size !== null && d.collection_size > d.give.length
            ? `Showing ${d.give.length.toLocaleString("en-US")} of your ${d.collection_size.toLocaleString("en-US")} cards. Cards you marked for trade come first.`
            : undefined
        }
        getHint={d.i_am_vendor ? (kind !== "counter" ? "You see only the cards they are showing you." : "You see only the cards they put in a proposal.") : "Only cards marked for trade."}
        emptyGive={
          d.i_am_vendor ? <p className="text-muted">Your case for this show has no cards left to offer.</p> : (
            <div className="space-y-4">
              <p className="text-muted">Your collection is empty. Add the card you want to trade, or import your collection from an app or a spreadsheet, then come back here.</p>
              <div className="flex flex-wrap gap-3">
                <Button href="/cards/new">Add a card</Button>
                <Button href="/cards/import" variant="secondary">Import a collection</Button>
              </div>
            </div>
          )
        }
        emptyGet={
          <p className="text-muted">
            {d.i_am_vendor ? "The cards they offered are no longer available." : `${d.other_name} has no cards marked for trade at this show right now. You can still ask in a message.`}
          </p>
        }
      />
    </div>
  );
}

function Refused({ title = "This trade can’t be changed", children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="page-narrow">
      <EmptyState title={title} action={<Button href="/trades">Go to your trades</Button>}>{children}</EmptyState>
    </div>
  );
}

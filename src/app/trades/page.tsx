import type { Metadata } from "next";
import Link from "@/components/Link";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { dealCards, listShows, listTrades, loopShows, ownValues, type DealCard, type MarketValues, type TradeView } from "@/lib/data";
import { TradeCard } from "./_components/TradeCard";
import { ReferenceNote } from "./_components/TradeSide";

export const metadata: Metadata = { title: "Trades" };

async function TradesPage() {
  const user = await requireUser("/trades");
  const trades = listTrades(user.id);
  const values = ownValues(trades.flatMap((t) => [...t.give, ...t.get]).flatMap((c) => c.card_id ?? []));
  const deals = dealCards(user.id).filter((d) => d.kind === "trade");
  const next = trades.length ? null : listShows({ upcoming: true }).find((s) => s.card_count > 0);
  const mine = (t: TradeView) => (t.status === "pending" && !t.i_proposed) || (t.unsaid && !t.show_over) || (!!t.gave.asked && !t.gave.asked.no && !t.gave.over);
  const groups: [string, TradeView[]][] = [
    ["Waiting for your answer", trades.filter(mine)],
    ["You do not agree", trades.filter((t) => t.split)],
    ["A card is not back yet", trades.filter((t) => t.out.standing)],
    ["Has everybody their own card again?", trades.filter((t) => t.gave.standing && !t.wrong.over && !mine(t))],
    ["Not the card you agreed on?", trades.filter((t) => t.wrong.standing && !t.gave.standing && !t.wrong.over && !mine(t))],
    ["Agreed", trades.filter((t) => t.status === "accepted" && !mine(t) && !t.split && (!t.wrong.standing || t.wrong.over))],
    ["Waiting for the other side", trades.filter((t) => t.status === "pending" && t.i_proposed)],
    ["Earlier", trades.filter((t) => t.status !== "pending" && t.status !== "accepted" && !mine(t) && !t.split && !t.out.standing && (!t.wrong.standing || t.wrong.over))],
  ];
  return (
    <div className="page">
      <PageHeader
        title="Trades"
        subtitle="Cards you have offered to swap, and swaps offered to you."
        actions={<><Button href="/inbox" variant="secondary" size="sm">Inbox</Button><Button href="/reservations" variant="secondary" size="sm">Holds</Button></>}
      />
      {loopShows(user.id).map((s) => (
        <Notice key={s.slug} className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>Three-way trades at {s.name}: {[s.waiting && `${s.waiting} to answer`, s.agreed && `${s.agreed} agreed`, s.disagree && `${s.disagree} where you do not agree`, s.out && `${s.out} where a card is not back yet`, s.wrong && `${s.wrong} where a card may not be the one you agreed on`].filter(Boolean).join(", ")}.</span>
          <Link href={`/shows/${s.slug}/loops`} className="inline-flex min-h-11 items-center underline underline-offset-4">See them</Link>
        </Notice>
      ))}
      {trades.length === 0 ? (
        <EmptyState title="No trades yet" action={next ? <Button href={`/shows/${next.slug}?intent=for_trade`}>See cards for trade at {next.name}</Button> : <Button href="/shows">Browse shows</Button>}>
          Open a card marked “For trade” or “Sale or trade” at a show and propose a trade with cards from your collection.
        </EmptyState>
      ) : (
        <>
          <ReferenceNote values={Object.values(values)} className="mb-6" />
          <div className="space-y-10">
            {groups.map(([title, list]) => list.length > 0 && <Group key={title} title={title} list={list} me={user.id} values={values} deals={deals} />)}
          </div>
        </>
      )}
      <AutoRefresh />
    </div>
  );
}

function Group({ title, list, me, values, deals }: { deals: DealCard[]; me: number; title: string; list: TradeView[]; values: MarketValues }) {
  return (
    <section>
      <h2 className="type-title mb-3 text-xl">{title}</h2>
      <ul className="grid gap-4 lg:grid-cols-2">
        {list.map((t) => <li key={t.id} className="min-w-0"><TradeCard trade={t} me={me} values={values} deals={deals.filter((d) => d.ref === t.id)} threadLink /></li>)}
      </ul>
    </section>
  );
}

export default withWord(TradesPage);

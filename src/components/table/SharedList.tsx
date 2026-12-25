"use client";

import Link from "@/components/Link";
import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { endTableAction, tableCardAction } from "@/app/shows/[slug]/vendors/[showVendorId]/table/actions";
import { TradeCardRow, ReferenceNote } from "@/app/trades/_components/TradeSide";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Badge, Button, SubmitButton, type BadgeTone } from "@/components/ui";
import type { TableCard, TableState, TableView } from "@/lib/data";
import { endsAt } from "./time";

const TONE: Record<TableState, BadgeTone> = {
  open: "neutral", asked: "reserved", offer: "trade", held: "sale", agreed: "sale", done: "sale", stamped: "pc", other: "sold", gone: "sold",
};
const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

function Row({ card, table, picked, onPick }: { card: TableCard; table: TableView; picked: boolean; onPick: () => void }) {
  const [selling, setSelling] = useState(false);
  const { can } = card;
  const stampHref = table.i_am_vendor ? `/my-shows/${table.show.slug}/stamp/${card.show_card_id}` : `/shows/${table.show.slug}/trail/${card.show_card_id}`;
  const any = can.trade || can.hold || can.sell || can.stamp;
  return (
    <li className={cx("px-4 py-3", picked && "bg-trade-bg text-trade-fg [--muted:currentColor]")}>
      <TradeCardRow card={card} value={card.value} faded={card.state === "gone" || card.state === "done"}>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          {card.state === "open" ? <span className="wrap-anywhere">{card.why}</span> : <Badge tone={TONE[card.state]}>{card.says}</Badge>}
          {card.location === "behind_case" && (card.state === "open" || card.state === "held" || card.state === "asked") && <span className="font-normal">Behind the case</span>}
        </span>
      </TradeCardRow>
      {any && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {can.trade && (
            <Button size="sm" variant={picked ? "primary" : "secondary"} aria-pressed={picked} onClick={onPick}>
              {picked ? "In the trade" : "Add to a trade"}<span className="sr-only">: {card.name}</span>
            </Button>
          )}
          {(can.hold || can.sell) && (
            <ActionForm action={tableCardAction.bind(null, table.id, card.show_card_id!)} className="flex flex-wrap gap-2">
              {can.hold && !selling && (
                <SubmitButton size="sm" variant="secondary" name="op" value="hold">{table.i_am_vendor ? "Hold it for them" : "Ask to hold it"}<span className="sr-only">: {card.name}</span></SubmitButton>
              )}
              {can.sell && !selling && <Button size="sm" variant="secondary" onClick={() => setSelling(true)}>Sold<span className="sr-only">: {card.name}</span></Button>}
              {can.sell && selling && (
                <>
                  <SubmitButton size="sm" name="op" value="sell" pendingLabel="Saving…">Yes, sold to {table.other_name}</SubmitButton>
                  <Button size="sm" variant="ghost" onClick={() => setSelling(false)}>Not yet</Button>
                </>
              )}
            </ActionForm>
          )}
          {can.stamp && <Button size="sm" variant="secondary" href={stampHref} prefetch={false}>{table.i_am_vendor ? "Show its stamp code" : "Get its stamp"}</Button>}
        </div>
      )}
    </li>
  );
}

/**
 * The one short list both people look at, each on their own phone, from their own side. Tapped cards collect in a bar at the
 * bottom that opens the ordinary proposal form with them already in it.
 */
export function SharedList({ table: t }: { table: TableView }) {
  const [booth, setBooth] = useState<number[]>([]);
  const [bag, setBag] = useState<number[]>([]);
  const toggle = (id: number) => (list: number[]) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  // A card that has just been sold drops out of the trade by itself.
  const fromCase = t.case_cards.filter((c) => c.can.trade && booth.includes(c.show_card_id!));
  const fromBag = t.bag_cards.filter((c) => c.can.trade && bag.includes(c.card_id));
  const [mine, theirs] = t.i_am_vendor ? [fromCase, fromBag] : [fromBag, fromCase];
  const href = `/trades/new?table=${t.id}&booth=${fromCase.map((c) => c.show_card_id).join(",")}&bag=${fromBag.map((c) => c.card_id).join(",")}`;
  const picking = mine.length + theirs.length > 0;
  const sides = [
    { key: "case", title: t.i_am_vendor ? "From your case" : `From ${t.other_name}’s case`, cards: t.case_cards, on: booth, pick: (c: TableCard) => setBooth(toggle(c.show_card_id!)), id: (c: TableCard) => c.show_card_id! },
    { key: "bag", title: t.i_am_vendor ? `${t.other_name}’s cards` : "Your cards", cards: t.bag_cards, on: bag, pick: (c: TableCard) => setBag(toggle(c.card_id)), id: (c: TableCard) => c.card_id },
  ];
  // What the other person brings to it goes first.
  if (t.i_am_vendor) sides.reverse();
  return (
    <div>
      {t.trades.map((x) => (
        <p key={x.id} className={cx("mb-4 flex flex-wrap items-center justify-between gap-x-4 rounded-lg px-4 py-1.5 font-semibold", x.status === "accepted" ? "bg-sale-bg text-sale-fg" : "bg-trade-bg text-trade-fg")}>
          <span className="py-1.5">{x.status === "accepted" ? "You two agreed on a trade." : x.i_proposed ? `${t.other_name} has your trade proposal.` : `${t.other_name} sent you a trade proposal.`}</span>
          <Link href={`/inbox/${x.thread_id}#trade-${x.id}`} prefetch={false} className={link}>{x.status === "accepted" ? "See it, or mark it done" : x.i_proposed ? "See it" : "Answer it"}</Link>
        </p>
      ))}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {sides.filter((s) => s.cards.length > 0).map((s) => (
          <section key={s.key} aria-labelledby={`side-${s.key}`} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
            <h2 id={`side-${s.key}`} className="type-title border-b border-line px-4 py-3 text-lg wrap-anywhere">{s.title}</h2>
            <ul className="divide-y divide-line">
              {s.cards.map((c) => <Row key={s.id(c)} card={c} table={t} picked={c.can.trade && s.on.includes(s.id(c))} onPick={() => s.pick(c)} />)}
            </ul>
          </section>
        ))}
      </div>
      {t.case_cards.length + t.bag_cards.length === 0 && <p className="rounded-xl border border-line bg-surface p-4">None of these cards can be seen any more.</p>}
      <ReferenceNote values={[...t.case_cards, ...t.bag_cards].map((c) => c.value)} className="mt-4" />
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
        <ActionForm action={endTableAction.bind(null, t.id)}>
          <SubmitButton variant="secondary" pendingLabel="Ending…">{t.i_am_vendor ? `Done with ${t.other_name}` : "Stop showing"}</SubmitButton>
        </ActionForm>
        <p className="min-w-0 flex-1 basis-52 text-sm text-muted">
          Ends by itself at {endsAt(t.expires_at, t.show.timezone)}. {t.i_am_vendor ? "These cards then leave your screen." : `${t.other_name} then no longer sees any of this.`} Holds and trades stay.
        </p>
      </div>
      {picking && (
        <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-4 rounded-xl border-2 border-ink bg-surface p-3 shadow-case md:bottom-4">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 leading-snug font-bold" aria-live="polite">
              {mine.length ? `Your ${plural(mine.length, "card")}` : "Nothing of yours yet"} for {theirs.length ? `${theirs.length} of theirs` : "nothing of theirs yet"}
            </p>
            <Button href={href} prefetch={false} className="shrink-0">Set up the trade</Button>
          </div>
        </div>
      )}
    </div>
  );
}

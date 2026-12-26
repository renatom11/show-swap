// "Change the order" of My walk: they say which table comes first, and the rest goes the shortest way from there. Nothing here is put in an
// order by what it is worth, and nothing is added up: a figure stands beside its card, with who says it, as in the search.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { MarketValue, NotThePrice } from "@/components/MarketValue";
import { More } from "@/components/More";
import { WalkSeen } from "@/components/pocket/Seen";
import { SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { cardTable } from "@/lib/booths";
import { getShowBySlug, getWalk, marketValues, walkCopy, type MarketValues, type WalkStop } from "@/lib/data";
import { digWords } from "@/lib/dig/boxes";
import { cardTitle } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import type { CaseEntry } from "@/lib/types";
import { walkOrderAction } from "../actions";

export const metadata: Metadata = { title: "Change the order of my walk", robots: { index: false } };
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** Cards of one stop before "more". */
const LISTED = 6;

const cardsAt = (stop: WalkStop) => stop.items.flatMap((i) => i.cards) as CaseEntry[];
const placeOf = (stop: WalkStop) => (stop.booth ? cardTable(stop.booth) : stop.vendor_name);
/** A time they gave there, once another table comes before it. The walk does not change for it: they are told. */
const laterNow = (stop: WalkStop) =>
  stop.timing && `${stop.items.some((i) => i.reason === "held" && i.window) ? `Your hold at ${placeOf(stop)}` : placeOf(stop)} comes later now. ${stop.timing}`;

async function OrderPage({ params }: { params: Promise<{ slug: string }> }) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/walk/order`), readAt = new Date(), walk = getWalk(user.id, show.id, readAt), { stops } = walk;
  // Nothing to change.
  if (stops.length < 2 && !walk.chosen.length) redirect(`${base}/walk`);
  const values = marketValues(stops.flatMap((s) => cardsAt(s).map((c) => c.id))), later = stops.filter((s) => walk.moved.includes(s.id)).flatMap((s) => laterNow(s) || []);
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={`${base}/walk`} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>My walk</Link></p>
      <h1 id="order-title" className="type-display text-heading md:text-4xl">Change the order</h1>
      <p className="mt-2 leading-snug">Choose the table to go to first. The rest follows by the shortest way from there.</p>
      {walk.chosen.length > 0 && (
        <ActionForm action={walkOrderAction.bind(null, show.id, null)} className="mt-3"><SubmitButton variant="secondary">Back to the shortest way</SubmitButton></ActionForm>
      )}
      <div aria-live="polite" className="mt-3 space-y-1 empty:hidden">{later.map((l) => <p key={l} className="leading-snug font-bold wrap-anywhere" data-later-now>{l}</p>)}</div>
      {Object.values(values).some(Boolean) && <NotThePrice className="mt-3" />}
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {stops.map((s, i) => (
          <li key={s.id} className="px-4 py-3" data-order-stop={s.booth}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="type-number grid size-8 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong">{s.number}</span>
              <BoothTag booth={s.booth} was={s.was} />
              <span className="min-w-0 font-bold wrap-anywhere">{s.vendor_name}</span>
              {s.skipped && <span className="text-sm text-muted">Put off</span>}
              <AwayTag away={s.away} />
            </div>
            {s.timing && !walk.moved.includes(s.id) && <p className="mt-1 text-sm font-bold">{s.timing}</p>}
            <Cards cards={cardsAt(s)} values={values} />
            {s.digs.map((d, k) => <p key={k} className="mt-1 text-sm wrap-anywhere">Dig here: {digWords(d)}</p>)}
            {i > 0 ? (
              <ActionForm action={walkOrderAction.bind(null, show.id, s.id)} className="mt-2">
                <SubmitButton variant="secondary" size="sm" className="min-h-11!">Go here first<span className="sr-only">: {s.booth && `booth ${s.booth}, `}{s.vendor_name}</span></SubmitButton>
              </ActionForm>
            ) : <p className="mt-2 font-bold">{walk.chosen.includes(s.id) ? "You go here first." : "This is first now."}</p>}
          </li>
        ))}
      </ol>
      <p className="mt-3"><Link href={`${base}/walk`} className={LINK}>Done: see my walk</Link></p>
      {offlineEnabled() && <WalkSeen who={user.id} slug={show.slug} at={readAt.getTime()} walk={walkCopy(walk)} />}
    </div>
  );
}

function Cards({ cards, values }: { cards: CaseEntry[]; values: MarketValues }) {
  const list = (some: CaseEntry[], more = false) => (
    <ul className={cx("divide-y divide-line", more ? "border-t border-line" : "mt-1")}>
      {some.map((c) => (
        <li key={c.show_card_id} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5" data-order-card>
          <span className="min-w-0 flex-1 basis-40 leading-snug wrap-anywhere">{cardTitle(c)}</span>
          <MarketValue value={values[c.id]} className="min-h-0! border-0! bg-transparent! p-0!" />
        </li>
      ))}
    </ul>
  );
  return <>{cards.length > 0 && list(cards.slice(0, LISTED))}{cards.length > LISTED && <More label={`${cards.length - LISTED} more here`}>{list(cards.slice(LISTED), true)}</More>}</>;
}

export default withWord(OrderPage);

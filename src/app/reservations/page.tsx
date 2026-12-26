import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { PullList } from "@/app/my-shows/[slug]/boxes/PullList";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { Button, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { RestToday } from "@/components/FirstFrom";
import { asideCards, backTimes, getShow, dealCards, lotOfHolds, mySplits, type MySplit, listForRequester, listForVendor, marketValues, myBoxes, pullAt, shopMarksOf, tradesWaitingCount, type DealCard, type BoxPull, type MarketValues, type ReservationView, countRequests, stockFor, listBlocked, myOpenReports, noneToday } from "@/lib/data";
import { HoldsSeen } from "@/components/pocket/Seen";
import type { PocketMine } from "@/lib/pocket/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import { TradesButton } from "@/app/trades/_components/TradesButton";
import { AskedTogether } from "./_components/AskedTogether";
import { TakeBackAll } from "./_components/TakeBackAll";
import { FromOne } from "./_components/FromOne";
import { AsideFor } from "@/app/my-shows/_components/AsideFor";
import Link from "@/components/Link";
import { withWord } from "@/components/word/with-word";
import { SayBooth } from "./_components/SayBooth";
import { Together } from "./_components/Together";
import { askSays, holdNot, otherHolder, ReservationCard } from "./_components/ReservationCard";
import { cardTitle, showPhase } from "@/lib/format";
import { isNoBooth } from "@/lib/floormap";
import { isGone, isOpen, tabFor, type Side } from "./_lib/state";

export const metadata: Metadata = { title: "Holds" };

async function ReservationsPage({ searchParams }: PageProps<"/reservations">) {
  const asked = (await searchParams).tab;
  const user = await requireUser(asked === "requests" ? "/reservations?tab=requests" : "/reservations");
  const readAt = new Date().getTime();
  const allMine = noneToday(listForRequester(user.id));
  const allRequests = listForVendor(user.id);
  // A lot is held as a whole and has its own page: one line here instead of a reservation for every card in it.
  const lotOf = lotOfHolds([...allMine, ...allRequests].map((r) => r.id));
  const loose = (r: ReservationView) => !lotOf.has(r.id) || r.status === "completed";
  const mine = allMine.filter(loose);
  const requests = allRequests.filter(loose);
  const waiting = countRequests(requests.filter((r) => r.status === "pending" && !isGone(r)));
  const splits = mySplits(user.id).filter((s) => ![...lotOf.values()].some((l) => l.status === "held" && l.lot_id === s.lot_id));
  const myOpen = mine.filter(isOpen).length + splits.length + new Set(allMine.flatMap((r) => (lotOf.get(r.id)?.status === "held" ? [lotOf.get(r.id)!.lot_id] : []))).size;
  const tab = tabFor(asked, { mine: myOpen, requests: waiting });
  const side: Side = tab === "requests" ? "vendor" : "requester";
  const list = tab === "requests" ? requests : mine;
  // A card they asked for together with others stays with those until all of them are answered and over.
  const goesOn = new Set(side === "requester" ? list.filter((r) => r.asked_with && isOpen(r)).map((r) => r.asked_with) : []);
  const open = list.filter((r) => isOpen(r) || goesOn.has(r.asked_with));
  const closed = list.filter((r) => !open.includes(r));
  const held = (rows: ReservationView[]) => new Map(rows.flatMap((r) => {
    const lot = lotOf.get(r.id);
    return lot?.status === "held" ? [[lot.lot_id, lot] as const] : [];
  }));
  const myLots = held(allMine);
  const kept: Record<string, PocketMine["holds"]> = {};
  for (const r of allMine) if (r.status === "pending" || r.status === "confirmed") (kept[r.show_slug] ??= []).push({ show_card_id: r.show_card_id, confirmed: r.status === "confirmed", eta: r.eta, ...(r.asked_with && { with: r.asked_with }), ...(r.asks > 1 && { asks: r.asks, copies: r.copies }) });
  const lots = tab === "requests" ? held(allRequests) : myLots;
  const shared = tab === "requests" ? [] : splits;
  // What they keep for somebody at the table who asked nobody on the site.
  const asides = tab === "requests" ? asideCards(user.id) : [], times = new Map([...new Set(asides.map((a) => a.show.id))].map((id) => { const s = getShow(id)!; return [id, showPhase(s) === "live" ? backTimes(s) : null]; }));
  const deals = tab === "mine" ? dealCards(user.id).filter((d) => d.kind === "reservation") : [];
  const values = marketValues(list.map((r) => r.card_id));
  const marks = shopMarksOf(user.id, tab === "requests" ? [...list.map((r) => r.card_id), ...asides.map((a) => a.entry.id)] : []);
  const reported = tab === "requests" ? myOpenReports(user.id, "hold_note") : new Set<number>(), blocked = new Set(tab === "requests" ? listBlocked(user.id).map((b) => b.id) : []);
  // Whom I blocked is said on the first of their cards.
  const people = new Map(list.map((r) => [r.id, { reported: reported.has(r.id), blocked: blocked.delete(r.requester_id) }]));
  // Only what has to be fetched: a card on hold is behind the table already.
  const boxes = tab === "requests" ? myBoxes(user.id) : null;
  const fetching = boxes?.boxes.length ? Map.groupBy(list.filter((r) => r.status === "pending" && !isGone(r)), (r) => r.show_id) : new Map<number, ReservationView[]>();
  const pulls = [...fetching].flatMap(([showId, rows]) => {
    const pull = pullAt(user.id, showId, rows.map((r) => r.show_card_id));
    return pull ? [{ pull, show: rows[0].show_name, slug: rows[0].show_slug }] : [];
  });
  // Two or more are in the list above the requests, in the order in which they lie.
  const places = new Map(pulls.filter((p) => p.pull.items.length === 1).flatMap(({ pull }) => pull.items.map((i) => [i.card_id, i.place])));

  return (
    <div className="page">
      <PageHeader title="Holds" subtitle="Cards kept behind the table for the person who asked." actions={<TradesButton waiting={tradesWaitingCount(user.id)} />} />
      <Tabs
        label="Holds"
        current={tab}
        items={[
          { key: "mine", label: "I asked for", href: "/reservations?tab=mine", count: myOpen },
          {
            key: "requests",
            label: "For my cards",
            href: "/reservations?tab=requests",
            count: waiting,
          },
        ]}
      />
      <div className="mt-6 space-y-10">
        {tab === "requests" && <RestToday userId={user.id} />}
        {(lots.size > 0 || shared.length > 0) && (
          <ul className="space-y-3">
            {[...lots.values()].map((l) => <Lot key={l.lot_id} name={l.name} slug={l.show_slug} id={l.lot_id}>{tab === "requests" ? "The whole lot is held for a group." : "The whole lot is held for you and your group."}</Lot>)}
            {shared.map((s) => <Lot key={s.lot_id} name={s.name} slug={s.slug} id={s.lot_id}>{splitSays(s)}</Lot>)}
          </ul>
        )}
        {list.length === 0 && lots.size === 0 && shared.length === 0 && !asides.length &&
          (tab === "requests" ? (
            <EmptyState title="Nobody has asked yet" action={<Button href="/my-shows">Go to My table</Button>}>
              When someone asks you to hold a card from one of your cases, you answer here.
            </EmptyState>
          ) : (
            <EmptyState title="Nothing on hold for you" action={<Button href="/shows">Browse shows</Button>}>
              Find a card at a show and ask the vendor to hold it until you get there.
            </EmptyState>
          ))}
        {boxes && pulls.map(({ pull, show, slug }) => pull.items.length > 1 && (
          <PullList key={slug} pull={pull} plan={{ ...boxes, who: user.id }} slug={slug} title={pulls.length > 1 ? `${show}: ${pull.items.length} to pull in one pass` : undefined} />
        ))}
        {open.length > 0 && <Group title="Open" people={people} places={places} marks={marks} list={open} all={list} side={side} values={values} deals={deals} />}
        {asides.length > 0 && (
          <section id="aside" className="scroll-mt-20">
            <h2 className="type-title mb-3 text-xl">Put aside at your table</h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {asides.map((a) => (
                <li key={a.entry.show_card_id} className="px-4 py-3">
                  <p className="font-bold wrap-anywhere"><Link href={`/shows/${a.show.slug}/cards/${a.entry.show_card_id}`} className="underline decoration-line-strong underline-offset-4 hover:decoration-ink">{cardTitle(a.entry)}</Link></p>
                  <p className="text-sm text-muted wrap-anywhere">{[a.entry.grader ? "" : a.entry.condition, marks.get(a.entry.id)?.sku].filter(Boolean).join(" · ")}</p>
                  {times.size > 1 && <p className="text-sm text-muted">{a.show.name}</p>}
                  <AsideFor card={a.entry.show_card_id} name={a.entry.name} notes={a.notes} rest={a.rest} backs={times.get(a.show.id) ?? null} free />
                </li>
              ))}
            </ul>
          </section>
        )}
        {list.length > 0 && open.length === 0 && <p className="text-muted">Nothing open right now.</p>}
        {closed.length > 0 && <Group title="Earlier" people={people} marks={marks} list={closed} all={list} side={side} values={values} deals={deals} />}
      </div>
      {offlineEnabled() && <HoldsSeen who={user.id} at={readAt} holds={kept} />}
      <AutoRefresh />
    </div>
  );
}

const Lot = ({ name, slug, id, children }: { name: string; slug: string; id: number; children: ReactNode }) => (
  <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface p-4">
    <p className="min-w-0 wrap-anywhere"><b>{name}</b><br />{children}</p>
    <Button href={`/shows/${slug}/lots/${id}`} size="sm">See the lot</Button>
  </li>
);
/** A lot they share, or want to share, with others. */
const splitSays = (s: MySplit) => `${s.seeking ? "ShowSwap is looking for somebody for the rest" : s.status === "asking" ? (s.answered ? "You said yes. Waiting for the others" : "Want to split this lot? Your answer is missing") : s.status === "held" ? "The whole lot is held for you and your group" : "Everybody is in. Next the vendor holds it"}. ${s.show}.`;

/** Several of one card in a request for several cards. */
const manyOf = (r: ReservationView) => { const s = r.asks > 1 ? stockFor(r) : null; return s && !s.one ? { says: askSays(r, s), offer: s.offer } : undefined; };

function Group({ title, list, all, side, values, deals, places, marks, people }: { people: ReadonlyMap<number, { reported: boolean; blocked: boolean }>; marks: ReturnType<typeof shopMarksOf>; places?: ReadonlyMap<number, BoxPull["items"][number]["place"]>; deals: DealCard[]; title: string; list: ReservationView[]; all: ReservationView[]; side: Side; values: MarketValues }) {
  const card = (r: ReservationView, above = false) => (
    <li key={r.id} className="grid min-w-0">
      <ReservationCard person={{ ...people.get(r.id)!, above }} reservation={r} sku={marks.get(r.card_id)?.sku} kept={marks.get(r.card_id)?.place} place={r.status === "pending" ? places?.get(r.card_id) : undefined} value={values[r.card_id]} side={side} heldFor={side === "vendor" ? otherHolder(all, r) : undefined} deals={deals.filter((d) => d.ref === r.id)} />
    </li>
  );
  // One person who asks for many cards is one block, where the newest of them would stand.
  const mine = side === "requester" ? Map.groupBy(list.filter((r) => r.asked_with), (r) => r.asked_with) : new Map<number, ReservationView[]>();
  // Two or more that one table has not answered can go in one go, under the first of them.
  const unheard = side === "requester" ? Map.groupBy(list.filter((r) => r.status === "pending" && showPhase(r) !== "past"), (r) => r.show_vendor_id) : new Map<number, ReservationView[]>();
  const back = (shown: ReservationView[]) => shown.map((r) => {
    const all = unheard.get(r.show_vendor_id) ?? [];
    return all.length > 1 && all[0] === r && <li key={`back-${r.show_vendor_id}`} className="col-span-full -mt-2"><TakeBackAll ids={all.map((o) => o.id)} vendor={r.vendor_name} place={isNoBooth(r.booth) ? `${r.vendor_name}’s table` : `booth ${r.booth}`} /></li>;
  });
  // The first of them at a show that is open, where their table has no number: it is asked for right below.
  const lost = new Map<number, ReservationView>();
  if (side === "vendor") for (const r of list) if (isOpen(r) && !isGone(r) && isNoBooth(r.booth) && showPhase(r) === "live" && !lost.has(r.show_id)) lost.set(r.show_id, r);
  const asks = (r: ReservationView) => side === "vendor" && r.status === "pending" && !isGone(r), together = Map.groupBy(list.filter((r) => asks(r) && r.asked_with), (r) => r.asked_with);
  const oneRequest = (r: ReservationView) => (asks(r) && r.asked_with ? together.get(r.asked_with)! : []), many = Map.groupBy(list.filter((r) => asks(r) && oneRequest(r).length < 2), (r) => r.requester_id);
  return (
    <section>
      <h2 className="type-title mb-3 text-xl">{title}</h2>
      <ul className="panel-grid">
        {list.map((r) => {
          const say = lost.get(r.show_id) === r && <li key={`booth-${r.show_id}`} className="col-span-full"><SayBooth reg={r.show_vendor_id} show={{ id: r.show_id, name: r.show_name }} /></li>;
          const own = mine.get(r.asked_with) ?? [];
          if (own.length > 1) return own[0] === r && <Fragment key={`with-${r.asked_with}`}><li className="col-span-full min-w-0"><AskedTogether holds={own} open={own.some((o) => deals.some((d) => d.ref === o.id))}><ul className="panel-grid">{own.map((o) => card(o))}</ul></AskedTogether></li>{back(own)}</Fragment>;
          const cards = oneRequest(r);
          if (cards.length > 1) return cards[0] === r && <Fragment key={`with-${r.asked_with}`}><li className="col-span-full min-w-0"><Together reported={people.get(Math.min(...cards.map((c) => c.id)))?.reported} not={r.requester_runs ? undefined : cards.map(holdNot).find(Boolean)} requests={[...cards].sort((a, b) => a.id - b.id).map((c) => ({ r: c, many: manyOf(c), heldFor: otherHolder(all, c), value: values[c.card_id] }))} /></li>{say}</Fragment>;
          const theirs = asks(r) ? many.get(r.requester_id)! : [];
          if (theirs.length < 2) return <Fragment key={r.id}>{card(r)}{back([r])}{say}</Fragment>;
          return theirs[0] === r && <Fragment key={`from-${r.requester_id}`}><li className="col-span-full min-w-0"><FromOne requests={theirs}><ul className="panel-grid">{theirs.map((t) => card(t, true))}</ul></FromOne></li>{say}</Fragment>;
        })}
      </ul>
    </section>
  );
}

export default withWord(ReservationsPage);

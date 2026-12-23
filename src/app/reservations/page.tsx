import type { Metadata } from "next";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { Button, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { dealCards, lotOfHolds, listForRequester, listForVendor, marketValues, tradesWaitingCount, type DealCard, type MarketValues, type ReservationView } from "@/lib/data";
import { TradesButton } from "@/app/trades/_components/TradesButton";
import { otherHolder, ReservationCard } from "./_components/ReservationCard";
import { isGone, isOpen, type Side } from "./_lib/state";

type Tab = "mine" | "requests";
const tabOf = (value: string | string[] | undefined): Tab => (value === "requests" ? "requests" : "mine");

export async function generateMetadata({ searchParams }: PageProps<"/reservations">): Promise<Metadata> {
  return { title: tabOf((await searchParams).tab) === "requests" ? "Requests for my cards" : "My reservations" };
}

export default async function ReservationsPage({ searchParams }: PageProps<"/reservations">) {
  const tab = tabOf((await searchParams).tab);
  const user = await requireUser(tab === "requests" ? "/reservations?tab=requests" : "/reservations");
  const allMine = listForRequester(user.id);
  const allRequests = listForVendor(user.id);
  // A lot is held as a whole and has its own page: one line here instead of a reservation for every card in it.
  const lotOf = lotOfHolds([...allMine, ...allRequests].map((r) => r.id));
  const loose = (r: ReservationView) => !lotOf.has(r.id) || r.status === "completed";
  const mine = allMine.filter(loose);
  const requests = allRequests.filter(loose);
  const side: Side = tab === "requests" ? "vendor" : "requester";
  const list = tab === "requests" ? requests : mine;
  const open = list.filter(isOpen);
  const closed = list.filter((r) => !isOpen(r));
  const held = (rows: ReservationView[]) => new Map(rows.flatMap((r) => {
    const lot = lotOf.get(r.id);
    return lot?.status === "held" ? [[lot.lot_id, lot] as const] : [];
  }));
  const myLots = held(allMine);
  const lots = tab === "requests" ? held(allRequests) : myLots;
  const deals = tab === "mine" ? dealCards(user.id).filter((d) => d.kind === "reservation") : [];
  const values = marketValues(list.map((r) => r.card_id));

  return (
    <div className="page">
      <PageHeader title="Reservations" subtitle="Cards people are coming to see." actions={<><TradesButton waiting={tradesWaitingCount(user.id)} /><Button href="/inbox" variant="secondary" size="sm">Inbox</Button></>} />
      <Tabs
        label="Reservations"
        current={tab}
        items={[
          { key: "mine", label: "My reservations", href: "/reservations", count: mine.filter(isOpen).length + myLots.size },
          {
            key: "requests",
            label: "For my cards",
            href: "/reservations?tab=requests",
            count: requests.filter((r) => r.status === "pending" && !isGone(r)).length,
          },
        ]}
      />
      <div className="mt-6 space-y-10">
        {lots.size > 0 && (
          <ul className="space-y-3">
            {[...lots.values()].map((l) => (
              <li key={l.lot_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface p-4">
                <p className="min-w-0 wrap-anywhere"><b>{l.name}</b><br />{tab === "requests" ? "The whole lot is held for a group." : "The whole lot is held for you and your group."}</p>
                <Button href={`/shows/${l.show_slug}/lots/${l.lot_id}`} size="sm">See the lot</Button>
              </li>
            ))}
          </ul>
        )}
        {list.length === 0 && lots.size === 0 &&
          (tab === "requests" ? (
            <EmptyState title="No requests yet" action={<Button href="/my-shows">Go to my shows</Button>}>
              When someone asks to see a card in one of your cases, you can confirm it here.
            </EmptyState>
          ) : (
            <EmptyState title="No reservations yet" action={<Button href="/shows">Browse shows</Button>}>
              Find a card at a show and tell the vendor when you are coming to see it.
            </EmptyState>
          ))}
        {open.length > 0 && <Group title="Open" list={open} all={list} side={side} values={values} deals={deals} />}
        {list.length > 0 && open.length === 0 && <p className="text-muted">Nothing open right now.</p>}
        {closed.length > 0 && <Group title="Earlier" list={closed} all={list} side={side} values={values} deals={deals} />}
      </div>
      <AutoRefresh />
    </div>
  );
}

function Group({ title, list, all, side, values, deals }: { deals: DealCard[]; title: string; list: ReservationView[]; all: ReservationView[]; side: Side; values: MarketValues }) {
  return (
    <section>
      <h2 className="type-title mb-3 text-xl">{title}</h2>
      <ul className="panel-grid">
        {list.map((r) => (
          <li key={r.id} className="grid min-w-0">
            <ReservationCard reservation={r} value={values[r.card_id]} side={side} heldFor={side === "vendor" ? otherHolder(all, r) : undefined} deals={deals.filter((d) => d.ref === r.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

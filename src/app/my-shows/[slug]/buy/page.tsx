import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { ChipRow } from "@/app/shows/_components/Chips";
import { BoothTag } from "@/components/BoothTag";
import { CardRow } from "@/components/CardTile";
import { cardGradeLine, cardSetLine, formatDateRange, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { More } from "@/components/More";
import { AskedAhead, BuyingEditor } from "@/components/sell/BuyingEditor";
import { BringList, BroughtNotice } from "@/components/shopping/BringList";
import { whyText } from "@/components/shopping/words";
import { Button, EmptyState, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_PEOPLE, beforeDoors, getRegistration, getShowBySlug, shoppingList, walkOverview, type Find, type FindCard, type ShoppingList } from "@/lib/data";
import type { CaseEntry } from "@/lib/types";
import { one } from "../../../_lib/form";
import { HallForm } from "@/components/shopping/HallForm";
import { toId, type RouteProps } from "../../../cards/_lib/options";
import { walkToBuyAction } from "./actions";

/** Lines of each list before "Show the other". */
const FIRST = 3;
const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Buy for your next show, at ${show.name}` : "Show not found" };
}

async function BuyPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/buy`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);
  const sp = await searchParams;
  const wanted = one(sp.for);
  const list = shoppingList(user.id, show.id, wanted ? getShowBySlug(wanted)?.id : undefined);
  const { next, phase } = list;
  const on = new Set(Object.keys(phase === "past" ? {} : walkOverview(user.id, show.id).cards).map(Number));

  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      {phase !== "past" && <AskedAhead userId={user.id} show={show} />}
      {phase !== "past" && <BuyingEditor userId={user.id} show={show} />}
      {phase !== "past" && beforeDoors(show)?.state !== "open" && <p className="-mt-4 mb-6"><Link href={`/my-shows/${show.slug}/before`} className={link}>May other dealers come by before the doors open?</Link></p>}
      {!next ? (
        <EmptyState title="Which show is next for you?" action={<Button href="/my-shows">See shows you can join</Button>}>
          Sign up as a vendor for a later show. Then this page tells you which cards in {phase === "past" ? "your boxes" : "this room"} its crowd is after, and nobody is bringing.
        </EmptyState>
      ) : (
        <>
          <BroughtNotice userId={user.id} cardId={toId(one(sp.brought))} told={toId(one(sp.told)) ?? 0} next={next} />
          {list.shows.length > 1 && (
            <ChipRow label="Your next show" current={next.slug} chips={list.shows.slice(0, 8).map((s) => ({ key: s.slug, label: s.name, href: `/my-shows/${show.slug}/buy?for=${s.slug}` }))} />
          )}
          <Summary list={list} on={on} />

          {list.buy.length > 0 && (
            <section aria-labelledby="buy" className="mt-8">
              <h2 id="buy" className="type-title text-xl md:text-2xl">{phase === "live" ? "In this room" : `Coming to ${show.name}`}</h2>
              <p className="mt-1 mb-4 text-muted">No case at {next.name} has one to sell or trade yet, and you don’t either. Firmest demand first: a request to bring one or a want list counts for more than a search.</p>
              <div className="space-y-4">
                <ul className="space-y-4">{list.buy.slice(0, FIRST).map((f) => <Line key={f.pick.card.show_card_id} find={f} list={list} on={on} />)}</ul>
                {list.buy.length > FIRST && (
                  <More label={`Show the other ${list.buy.length - FIRST}`}>
                    <ul className="space-y-4">{list.buy.slice(FIRST).map((f) => <Line key={f.pick.card.show_card_id} find={f} list={list} on={on} />)}</ul>
                  </More>
                )}
              </div>
              {list.buyMore > 0 && <p className="mt-4 text-muted">And {list.buyMore} more. They come up as you work through these.</p>}
            </section>
          )}

          <section aria-labelledby="bring" className="mt-10">
            <h2 id="bring" className="type-title text-xl md:text-2xl">You already own these</h2>
            {list.bring.length > 0 ? (
              <>
                <p className="mt-1 mb-4 text-muted">People at {next.name} are after them, and no case there has one. Nothing to buy: put them in the box.</p>
                <BringList finds={list.bring.slice(0, FIRST)} room={show} next={next} page="buy" />
                {list.bring.length > FIRST && (
                  <div className="mt-4"><More label={`Show the other ${list.bring.length - FIRST}`}><BringList finds={list.bring.slice(FIRST)} room={show} next={next} page="buy" /></More></div>
                )}
                {list.bringMore > 0 && <p className="mt-4 text-muted">And {list.bringMore} more. They come up as you work through these.</p>}
              </>
            ) : (
              <p className="mt-1 text-muted">Nothing right now. A card of yours shows up here when {MIN_PEOPLE} people at {next.name} are after one and it isn’t in your case there.</p>
            )}
          </section>

          <p className="mt-8 flex flex-wrap gap-x-6">
            <Link href={`/my-shows/${next.slug}/asks`} className={link}>What nobody has at {next.name}</Link>
            {phase !== "upcoming" && <Link href={`/my-shows/${show.slug}/recap`} className={link}>{phase === "past" ? "How this show went" : "How this show is going"}</Link>}
          </p>
          <p className="mt-4 text-sm text-muted">
            Each person counts once per card, from want lists, unfinished sets, searches and “bring it” requests for {next.name}. A card shows up from {MIN_PEOPLE} different people on, and nobody can see who they are. Wanting a card is not a promise to buy it.
          </p>
        </>
      )}
    </div>
  );
}

function Summary({ list, on }: { list: ShoppingList; on: ReadonlySet<number> }) {
  const { room, next, buy, phase } = list;
  if (!next) return null;
  const picks = buy.map((f) => f.pick.card);
  const left = picks.filter((c) => !on.has(c.show_card_id));
  const booths = new Set(picks.map((c) => c.show_vendor_id)).size;
  const [top] = buy;
  const where = phase === "live" ? "here" : `at ${room.name}`;
  return (
    <section className="felt rounded-xl p-5 md:p-6">
      <p className="font-semibold text-on-felt-muted">For {next.name}, {formatDateRange(next.starts_on, next.ends_on)}</p>
      {top ? (
        <>
          <h1 className="type-display mt-2 text-2xl wrap-break-word md:text-3xl">
            {plural(top.people, "person", "people")} there want {article(top.pick.card.name)} {top.pick.card.name}. No case there has one to sell.
          </h1>
          <p className="mt-2 text-lg">
            {top.pick.card.booth ? <>Booth {top.pick.card.booth}</> : top.pick.card.vendor_name} {phase === "live" ? "has one" : `is bringing one to ${room.name}`}{distance(top.pick, list, ", ")}.{" "}
            {picks.length > 1 && <span className="text-on-felt-muted">{picks.length === 2 ? "One more card" : `${picks.length - 1} more cards`} {where} {picks.length === 2 ? "is" : "are"} wanted there too{booths > 1 ? `, at ${booths} booths in all` : ", at the same booth"}.</span>}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {left.length > 0 && (
              <HallForm action={walkToBuyAction.bind(null, room.id, next.id, left.map((c) => c.show_card_id))}>
                <SubmitButton size="lg" pendingLabel="Adding…">
                  {left.length < picks.length ? `Add the other ${left.length} to my walk` : booths === 1 ? (picks.length === 1 ? "Add it to my walk" : `Add all ${picks.length} to my walk`) : `Add all ${booths} booths to my walk`}
                </SubmitButton>
              </HallForm>
            )}
            {left.length < picks.length && <Link href={`/shows/${room.slug}/walk`} className={link}>{left.length ? "See my walk" : "All on my walk: see it"}</Link>}
          </div>
        </>
      ) : (
        <>
          <h1 className="type-display mt-2 text-2xl md:text-3xl">
            {phase === "past" ? "What to bring next" : `Nothing ${where} to buy for it yet`}
          </h1>
          <p className="mt-2 text-lg">
            {phase === "past" ? `${room.name} is over, so there is no room to buy from. Here is what you can do from home.`
              : `No card ${where} is wanted at ${next.name} by ${MIN_PEOPLE} people and missing from its cases. That changes as people add to their want lists and vendors fill their cases.`}
          </p>
        </>
      )}
    </section>
  );
}

const article = (name: string) => (/^[AEIOU]/i.test(name) ? "an" : "a");

function distance(c: FindCard<CaseEntry>, { from }: ShoppingList, before = ""): string {
  if (c.steps === null || !from) return "";
  return `${before}about ${c.steps} steps from ${from.own ? "your table" : from.label ? `booth ${from.label}` : "the entrance"}`;
}

function Line({ find, list, on }: { find: Find<CaseEntry>; list: ShoppingList; on: ReadonlySet<number> }) {
  const { room, next } = list;
  const { pick, others } = find;
  const add = (c: CaseEntry, small = false) =>
    on.has(c.show_card_id) ? <Link href={`/shows/${room.slug}/walk`} className="inline-flex min-h-10 items-center text-sm font-bold underline decoration-2 underline-offset-4">On my walk</Link> : (
      <HallForm action={walkToBuyAction.bind(null, room.id, next!.id, [c.show_card_id])}>
        <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">{small ? "Add" : "Add to my walk"}<span className="sr-only">: {c.name}, {c.vendor_name}</span></SubmitButton>
      </HallForm>
    );
  const steps = distance(pick, list);
  return (
    <li>
      <Panel padded={false} className="overflow-hidden">
        <div className="flex items-start gap-4 px-3 pt-4 md:px-4">
          <p className="w-14 shrink-0 text-center">
            <span className="type-number block text-4xl leading-9">{find.people}</span>
            <span className="text-sm">people</span>
          </p>
          <div className="min-w-0 flex-1">
            <p><b>going to {next!.name} are after one.</b> <span className="text-muted">{whyText(find.ways)}</span></p>
          </div>
        </div>
        <CardRow
          card={pick.card} value={pick.value} location={pick.card.location} booth={pick.card.booth} vendor_name={pick.card.vendor_name}
          href={`/shows/${room.slug}/cards/${pick.card.show_card_id}`}
          actions={<div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 md:flex-col md:items-end">{add(pick.card)}{steps && <span className="text-sm text-muted">{steps.charAt(0).toUpperCase() + steps.slice(1)}</span>}</div>}
        />
        {others.length > 0 && (
          <details className="border-t border-line">
            <summary className="flex min-h-11 items-center px-4 text-sm font-bold">{others.length + find.more === 1 ? "Another card" : `${others.length + find.more} other cards`} here for the same people</summary>
            <ul className="divide-y divide-line border-t border-line">
              {others.map((o) => (
                <li key={o.card.show_card_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/shows/${room.slug}/cards/${o.card.show_card_id}`} className="font-bold underline-offset-4 wrap-anywhere hover:underline">{o.card.name}</Link>
                    <p className="text-sm text-muted">{[cardGradeLine(o.card), cardSetLine(o.card)].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><BoothTag card booth={o.card.booth} /> {o.card.vendor_name} {o.people < find.people && <span className="text-muted">{o.people} of the {find.people}</span>}</p>
                  </div>
                  <MarketValue value={o.value} layout="stack" />
                  {add(o.card, true)}
                </li>
              ))}
            </ul>
            {find.more > 0 && <p className="border-t border-line px-4 py-2 text-sm text-muted">And {find.more} more.</p>}
          </details>
        )}
      </Panel>
    </li>
  );
}

export default withWordAlong(BuyPage);

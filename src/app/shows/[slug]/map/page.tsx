import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { FloorMapView } from "@/components/floormap/FloorMapView";
import { PlaceLinks } from "@/components/floormap/PlaceLinks";
import { mapVendors } from "@/components/floormap/vendors";
import { TurnWatch } from "@/components/line/TurnWatch";
import { SearchForm } from "@/components/SearchForm";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { getCurrentUser } from "@/lib/auth";
import { MIN_CROWD } from "@/lib/crowd";
import { showPhase } from "@/lib/format";
import { breaksAt, casesSay, crowdOn, getShowBySlug, getShowMap, getWalk, listVendors, turnAhead } from "@/lib/data";
import { turnSays } from "@/lib/line/words";
import { cardsShown, standingLine } from "@/lib/tables/hall";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { sweepBreaksLater } from "../../../_lib/away";
import { one } from "../../../_lib/form";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  if (!show) return { title: "Show not found" };
  return { title: `Floor map of ${show.name}`, description: `The hall at ${show.name}, with the booths that have posted a case.` };
}

async function ShowMapPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const map = getShowMap(show.id);
  const user = await getCurrentUser();
  const isOrganizer = user?.id === show.organizer_id;
  const back = (
    <p className="mb-3">
      <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
        <span aria-hidden="true" className="mr-1.5">←</span>{show.name}
      </Link>
    </p>
  );
  if (!map) {
    return (
      <div className="page">
        {back}
        <h1 className="sr-only">Floor map of {show.name}</h1>
        <EmptyState
          title="No floor map for this show"
          action={isOrganizer ? <Button href={`${base}/edit/map`}>Draw the floor map</Button> : <Button href={base}>See the vendors</Button>}
        >
          {isOrganizer ? "Lay out the booths and visitors can find a vendor or a card on the map." : "The organizer hasn’t posted one. Booth numbers are on every card and vendor."}
        </EmptyState>
      </div>
    );
  }

  const away = breaksAt(show), past = showPhase(show) === "past";
  if (away.size) sweepBreaksLater(show.id);
  const { byBooth, offMap } = mapVendors(map, listVendors(show.id), away, past);
  const crowd = crowdOn(show, map);
  // Only on the day: before it there is no next one.
  const walk = user && showPhase(show) === "live" ? getWalk(user.id, show.id) : null;
  // Next in line, or called: that table comes before the walk, as on the walk itself.
  const turn = user && walk && turnAhead(user.id, show, walk.start?.kind === "booth" ? walk.start.label : ""), says = turn && turnSays(turn.n, turn.there);
  const [stop] = walk?.stops ?? [], next = stop?.show_vendor_id === turn?.n.table ? undefined : stop;
  const asked = one((await searchParams).booth).slice(0, 40);
  const [initial] = asked ? matchBooths(asked, boothIndex(map.booths.map((b) => b.label))) : [];
  const filled = map.booths.filter((b) => byBooth[b.label]?.length);
  const way = <Link href={`${base}/walk`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Show me the way</Link>;
  const tools = (
    <>
      <SearchForm action={base} label="Which booths have your card?" placeholder="Card or player" className="mb-3 max-w-2xl" />
      <PlaceLinks map={map} slug={show.slug} title="How to walk to" className="mb-3" />
      {says && <p className="mb-1 leading-snug wrap-anywhere" data-turn><b>{says.title}.</b> {says.text}</p>}
      {next && (
        <p className={turn ? "leading-snug wrap-anywhere" : "mb-3 leading-snug wrap-anywhere"} data-next-stop>
          {turn ? "After that, on your walk" : "Next on your walk"}: <b>{isNoBooth(next.booth) ? "" : `${next.booth}, `}{next.vendor_name}</b>. <AwayTag away={next.away && { about: next.away.about, until: next.away.until }} />{!turn && <> {way}</>}
        </p>
      )}
      {turn && (next || !turn.there) && <p className="mb-3">{way}</p>}
    </>
  );
  return (
    <div className="page">
      {back}
      <PageHeader
        title="Floor map"
        subtitle={initial ? undefined : `${standingLine({ tables: show.table_count ?? 0, vendors: show.vendor_count, cards: show.card_count, phase: showPhase(show) })}.${filled.length ? ` Tap a filled${away.size ? " or a dashed" : ""} booth to see who is there.` : ""}`}
        actions={isOrganizer && <Button href={`${base}/edit/map`} variant="secondary">Edit the map</Button>}
      />
      {!initial && tools}
      {user && walk && <TurnWatch who={user.id} slug={show.slug} drawn={turn ? `${turn.n.id}.${turn.n.state}` : ""} />}
      {/* A new ?booth= starts the map over at that booth. */}
      <FloorMapView key={initial ?? ""} map={map} vendors={byBooth} crowd={crowd?.areas} turn={turn && says ? { booth: turn.spot, says: says.title } : undefined} next={next?.on_map ? next.booth : undefined} initial={initial} base={base} />
      {/* Whoever asked for one booth sees the map first. */}
      {initial && <div className="mt-5">{tools}</div>}
      {crowd && (
        <section aria-labelledby="crowd-title" className="mt-4">
          <h2 id="crowd-title" className="type-title text-lg">{crowd.lines.length ? "Where it is full" : "Room in every aisle"}</h2>
          {crowd.lines.map((l) => <p key={l} className="leading-snug wrap-anywhere">{l}</p>)}
          <p className="mt-1 text-sm text-muted">
            An estimate from the stops people tick off on their walks, renewed every ten minutes. Nobody’s phone is located, and an aisle is marked only when at least {MIN_CROWD} people are in it.{" "}
            <Link href={`${base}/walk`} className="font-bold text-ink underline underline-offset-4">Your walk goes round full aisles</Link> when that costs few extra steps.
          </p>
          <AutoRefresh everyMs={300_000} />
        </section>
      )}

      <section aria-labelledby="booths-title" className="mt-10">
        <h2 id="booths-title" className="type-title text-xl md:text-2xl">Booth by booth</h2>
        {filled.length === 0 ? (
          <p className="mt-3">No vendor has posted a case with a booth number yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {filled.flatMap((b) => byBooth[b.label].map((v) => (
              <VendorLine key={`${b.label}-${v.id}`} href={`${base}/vendors/${v.id}`} booth={b.label} name={v.name} cards={v.cards} partial={v.partial} away={v.away} />
            )))}
          </ul>
        )}
      </section>
      {offMap.length > 0 && (
        <section aria-labelledby="off-title" className="mt-8">
          <h2 id="off-title" className="type-title text-xl">At the show, not on the map</h2>
          <p className="mt-1 text-muted">These vendors have no booth number yet, or one that isn’t on the map.</p>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {offMap.map((v) => (
              <VendorLine key={v.id} href={`${base}/vendors/${v.id}`} booth={isNoBooth(v.booth) ? "TBA" : v.booth} name={v.name} cards={casesSay(v, past)} partial={v.partial} away={away.get(v.id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function VendorLine({ href, booth, name, cards, partial, away }: { href: string; booth: string; name: string; cards: number; partial?: number; away?: Away }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-4 max-[17rem]:flex-wrap max-[17rem]:gap-y-0 px-4 py-2 hover:bg-sunken">
        <span className="type-number w-14 shrink-0 text-xl wrap-anywhere"><span className="sr-only">Booth </span>{booth}</span>
        <span className="min-w-0 flex-1 font-bold wrap-anywhere">{name} <AwayTag away={away} className="ml-1 align-middle" /></span>
        <span className="shrink-0 max-[17rem]:w-full text-sm text-muted tabular-nums">{cardsShown(cards, partial)}</span>
      </Link>
    </li>
  );
}

export default withWord(ShowMapPage);

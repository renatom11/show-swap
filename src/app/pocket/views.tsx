"use client";
// The saved copy of a show, page by page. Every link here is an ordinary one: PocketApp decides whether the copy can answer it.
import { AcrossLine } from "@/components/across/Across";
import { Digging } from "@/components/dig/Digging";
import { readDig } from "@/components/dig/kept";
import { digWords, missWords, saysFor } from "@/lib/dig/boxes";
import { boxWords, isQuestion, languageIn } from "@/lib/search/ask";
import { isOnly, surnameIn } from "@/lib/search/surname";
import { searchText, typeIn, withoutArticle } from "@/lib/search/types";
import { hasWish, readWishes, wishWords } from "@/lib/search/wishes";
import { AtTable, BoxLine, EachAlone, OnlySurname, TypeFirst } from "@/components/search/Beside";
import { properLabel } from "@/lib/search/label";
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { IntentBadge, LOCATION_SHORT, LocationBadge, StatusBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { ForAlong } from "@/components/along/ForAlong";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { FloorMapView } from "@/components/floormap/FloorMapView";
import { mapVendors } from "@/components/floormap/vendors";
import { CopiesLink } from "./CopiesView";
import { BoughtHere, ToldHere, ToldHereLink, ToldStop } from "./ToldView";
import { cardGradeLine, cardSetLine, dateParts, formatDateRange, plural } from "@/components/format";
import { SayLink } from "@/components/say/Say";
import { ScanLink } from "@/components/scan/ScanLink";
import { ShowScan, slabsOf } from "@/components/scan/ShowScan";
import { SearchIcon } from "@/components/icons";
import { useLook } from "@/components/search/useLook";
import { cardSearchText } from "@/lib/db/text";
import { AlsoNamed, Instead, ONLY_NAMED } from "@/components/search/Instead";
import { LotTagLine } from "@/components/lots/LotTagLine";
import { MarketValue, NotThePrice, notThePrice } from "@/components/MarketValue";
import { Button, EmptyState, Input, Panel } from "@/components/ui";
import { buttonClass } from "@/components/ui/Button";
import { AwayTag } from "@/components/away/AwayTag";
import { PlaceLinks } from "@/components/floormap/PlaceLinks";
import { WayTo } from "@/components/floormap/WayTo";
import { PlaceAnswer } from "@/components/search/PlaceAnswer";
import { readSpot, spotParam } from "@/lib/search/place";
import { figureIsFor, otherGrades } from "@/lib/search/worth";
import { boothIndex, matchBooths } from "@/lib/floormap";
import { backWords } from "@/lib/away";
import { showPhase } from "@/lib/format";
import { agoText, askPocket, awayInPocket, boothCounts, directionsTo, isAbsent, isGone, isHere, kindInPocket, quickAnswer, searchPocket, walkOrder } from "@/lib/pocket/find";
// All of it, and not when it is needed: this page is stored with its scripts for when there is no signal to fetch more.
import "@/lib/search/all";
import type { Tick, TickSay } from "@/lib/pocket/names";
import { aloud } from "@/components/aloud";
import { CAME_MS, tick, toldCame } from "@/components/walk/ticks";
import { stopNumber, type PocketCard, type PocketMine, type PocketShow } from "@/lib/pocket/format";
import { keptOf } from "@/lib/several";
import { askAt } from "@/lib/booths";
import { cardsShown, hallLine, isShopName, notHereLine, standingLine } from "@/lib/tables/hall";
import { NO_CARDS_TABLE, noCards } from "@/lib/tables/none";
import { INTENT_LABEL, LOCATION_LABEL, type CardLocation, type Intent } from "@/lib/types";

export interface ViewProps {
  copy: PocketShow;
  mine: PocketMine | null;
  /** /shows/<slug> */
  base: string;
  query: URLSearchParams;
  /** The booth they said they are at. Null: the entrance. */
  from: string | null;
  setFrom: (booth: string | null) => void;
  go: (href: string, replace?: boolean) => void;
}

const LINK = "font-bold underline decoration-2 underline-offset-4";
const PAGE = 40;
/** As on the live page of a vendor. */
const SEARCH_FROM = 40;

function Back({ href, children }: { href: string; children: ReactNode }) {
  return <p className="mb-3"><a href={href} className={`inline-flex min-h-11 items-center ${LINK}`}><span aria-hidden="true" className="mr-1.5">←</span>{children}</a></p>;
}
/** What the copy cannot do, said once and plainly. */
function NeedsSignal({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-line-strong px-4 py-3" data-needs-signal>{children}</p>;
}

function useVendorCards(copy: PocketShow) {
  return useMemo(() => {
    const count = new Map<number, number>(), listed = new Set(copy.cards.map((c) => c.show_vendor_id)), past = showPhase(copy.show) === "past";
    for (const c of copy.cards) if (past || !isGone(c)) count.set(c.show_vendor_id, (count.get(c.show_vendor_id) ?? 0) + 1);
    return copy.vendors.map((v) => ({ ...v, card_count: count.get(v.id) ?? 0, listed: listed.has(v.id) }));
  }, [copy]);
}

function CardLine({ card, base, held, vendor }: { card: PocketCard; base: string; held?: boolean; vendor?: boolean }) {
  const gone = card.status !== "available";
  const closed = isGone(card);
  const details = [cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ");
  return (
    <li>
      <a href={`${base}/cards/${card.show_card_id}`} className="flex items-center gap-x-3 px-3 py-3 -outline-offset-3 hover:bg-sunken md:px-4">
        <span className={cx("w-12 shrink-0", gone && !held && "opacity-40 grayscale")}><CardFace card={{ ...card, image_url: "" }} compact /></span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-start justify-between gap-x-3">
            <span className="type-title line-clamp-2 min-w-0 flex-1 basis-20 text-base wrap-break-word">{card.name}</span>
            <MarketValue value={card.value} layout="stack" className="shrink-0" />
          </span>
          {details && <span className="line-clamp-2 text-sm leading-snug text-muted">{details}</span>}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {(held || gone) && <StatusBadge status={held ? "reserved" : card.status} mine={held ? "held" : undefined} />}
            {!closed && <IntentBadge intent={card.intent} />}
            {!closed && (isAbsent(card) && card.location !== "off_site" ? <AwayTag away={{ about: card.absent_says!, until: card.absent! }} /> : <LocationBadge location={card.location} />)}
            {!closed && card.lot > 0 && <LotTagLine size={card.lot} />}
            {vendor && <BoothTag card booth={card.booth} />}
            {vendor && <span className="min-w-0 truncate text-sm">{card.vendor_name}</span>}
          </span>
        </span>
      </a>
    </li>
  );
}

function CardList({ cards, base, mine, vendor }: { cards: readonly PocketCard[]; base: string; mine: PocketMine | null; vendor?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const held = new Set(mine?.holds.filter((h) => h.confirmed).map((h) => h.show_card_id));
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {cards.slice(0, shown).map((c) => <CardLine key={c.show_card_id} card={c} base={base} held={held.has(c.show_card_id)} vendor={vendor} />)}
      </ul>
      {cards.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE * 2)} className={`${buttonClass({ variant: "secondary", block: true })} mt-3`}>
          Show more ({(cards.length - shown).toLocaleString("en-US")} left)
        </button>
      )}
    </>
  );
}

const INTENTS = Object.keys(INTENT_LABEL);
const PLACES = Object.keys(LOCATION_SHORT);

/** What was filtered for with signal, out of the address. */
const filtersIn = (query: URLSearchParams) => ({
  intent: INTENTS.includes(query.get("intent") ?? "") ? (query.get("intent") as Intent) : undefined,
  location: PLACES.includes(query.get("location") ?? "") ? (query.get("location") as CardLocation) : undefined,
  category: query.get("category") ?? "",
  chosen: readWishes((name) => query.get(name) ?? ""),
});

export function ShowView({ copy, mine, base, query, from, go }: ViewProps) {
  const { show, map } = copy;
  const phase = showPhase(show);
  const [text, setText] = useState(query.get("q") ?? "");
  // A link in the results can bring another search.
  const inAddress = query.get("q") ?? "", [was, setWas] = useState(inAddress);
  if (inAddress !== was) { setWas(inAddress); if (inAddress !== text.trim()) setText(inAddress); }
  // The box never waits for the list.
  const q = useDeferredValue(withoutArticle(searchText(text)));
  const { category, intent, location, chosen } = useMemo(() => filtersIn(query), [query]);
  const filters = [category.split(",").join(", "), ...wishWords({ ...chosen, type: undefined }), intent && INTENT_LABEL[intent], location && LOCATION_SHORT[location]].filter(Boolean);
  const searching = Boolean(q) || filters.length > 0 || query.has("type");
  const [literal, setLiteral] = useState("");
  const kind = typeIn(query.get("type") ?? "")?.type;
  const { cards: found, meant, asked, elsewhere, noValue, noYear } = useMemo(() => (kind && !q ? askPocket(copy, { q: `${kind} type` }) : askPocket(copy, { q, category, intent, location }, q === literal, chosen)), [copy, kind, q, literal, category, intent, location, chosen]);
  const beside = useMemo(() => {
    if (!q || asked.spot) return null;
    const said = asked.wishes || asked.any || asked.tables ? null : surnameIn(meant || asked.words, found);
    const only = !said || filters.length ? [] : searchPocket(copy, { q: said.rest }).filter((c) => !isGone(c) && isOnly(c, said.surname));
    const type = found.length && !asked.wishes && !filters.length ? typeIn(q) : null;
    return {
      boxes: copy.vendors.flatMap((v) => (v.boxes ?? []).flatMap((b) => saysFor(b.says, boxWords(asked)).slice(0, 1).map((say) => ({ v, kind: b.kind, say })))),
      only: said && only.length ? { surname: said.surname, cards: only } : null,
      type: type && !type.q ? type.type : null, typeCount: type && !type.q ? askPocket(copy, { q: `${type.type} type` }).cards.length : 0,
    };
  }, [copy, q, asked, meant, found, filters.length]);
  /** None with the whole name is still to be had: those with only the surname come first. */
  const onlyFirst = found.every(isGone), surnames = beside?.only && <OnlySurname {...beside.only} base={base} more={`${base}?q=${encodeURIComponent(beside.only.surname)}`} className={onlyFirst ? "mb-6" : "mt-8"} />;
  const named = asked.spot, wish = asked.wishes, wished = wish ? [asked.words && properLabel(meant || asked.words), ...wishWords(wish)].filter(Boolean).join(", ") : "";
  const lost = Boolean(q) && !found.length && !named && (asked.lost || (q === literal && isQuestion(q)));
  const language = q && !named && !found.length ? languageIn(asked.words) : null;
  const noLanguage = !language ? "" : searchPocket(copy, { q: language.word }).length ? `No “${language.rest}” in the saved copy is marked as ${language.name}` : `No vendor here has marked a card as ${language.name}`;
  const round = useMemo(() => walkOrder(map, found, from), [map, found, from]);
  const vendors = useVendorCards(copy);
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const type = (value: string) => {
    setText(value);
    const next = new URLSearchParams(query);
    if (value.trim()) next.set("q", value.trim());
    else next.delete("q");
    next.delete("page");
    go(next.size ? `${base}?${next}` : base, true);
  };
  const forMap = new URLSearchParams(query);
  if (q) forMap.set("q", q);
  const mapHref = `${base}/map${forMap.size ? `?${forMap}` : ""}`;
  return (
    <>
      <section className="felt">
        <div className="page-x py-6 md:py-10">
          <p className="font-bold">{formatDateRange(show.starts_on, show.ends_on)}</p>
          <h1 className="type-display mt-2 text-heading wrap-break-word md:text-5xl">{show.name}</h1>
          {place && <p className="mt-2 text-lg text-on-felt">{place}</p>}
          <p className="type-number mt-1 text-lg text-on-felt-muted">{standingLine({ tables: copy.tables ?? 0, vendors: vendors.length, cards: copy.cards.length, phase })} on this phone</p>
          <form role="search" onSubmit={(e) => { e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }} className="mt-5 max-w-2xl">
            <label htmlFor="pocket-q" className="type-title mb-1.5 block text-xl">{phase === "live" ? "Is this card at the show?" : "Will this card be at the show?"}</label>
            <span className="relative block">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-[min(0.875rem,3.6vw)] size-[min(1.25rem,5.2vw)] -translate-y-1/2 text-muted" />
              <input
                id="pocket-q" type="search" name="q" value={text} onChange={(e) => type(e.target.value)} placeholder="Card or player" enterKeyHint="search" autoComplete="off"
                className="h-14 w-full rounded-lg border-2 border-line-strong bg-surface pr-[min(4rem,16.5vw)] pl-[min(2.75rem,11.5vw)] sm:pr-24 text-base text-ink placeholder:text-muted hover:border-ink md:text-lg"
              />
              <ScanLink href={`${base}/scan`} small />
            </span>
          </form>
          {!searching && phase !== "past" && mine?.stops[0] && (
            <p className="mt-5 max-w-2xl text-xl leading-snug font-bold wrap-anywhere">
              The next booth on your saved walk is {mine.stops[0].booth ? `${mine.stops[0].booth}, ${mine.stops[0].vendor_name}` : mine.stops[0].vendor_name}.
            </p>
          )}
          {!searching && (
            <p className="mt-4 flex flex-wrap gap-3">
              {map && <a href={`${base}/map`} className={buttonClass({ variant: "secondary" })}>Floor map</a>}
              {mine && <a href={`${base}/walk`} className={buttonClass({ variant: "secondary" })}>My walk{mine.stops.length > 0 && `: ${plural(mine.stops.length, "booth")}`}</a>}
              {phase === "live" && <a href="#across" className={buttonClass({ variant: "secondary" })}>Across the table</a>}
            </p>
          )}
        </div>
      </section>
      <div className="page">
        {searching ? (
          <section aria-labelledby="found">
            {named && <PlaceAnswer place={named} map={map} slug={show.slug} away={(v) => awayInPocket(copy, v.id)} kids={() => kindInPocket(copy)} boxes={() => copy.vendors.filter((v) => v.boxes?.length)} saved className="mb-4" />}
            <h2 id="found" className="type-title text-xl md:text-2xl" role="status">{named?.help && !found.length ? "Looking for a card instead?" : named && !found.length ? (asked.words ? <>No card for “{asked.words}”</> : <>That is what this show has for “{q}”</>) : !found.length && beside?.boxes.length ? "No card, but a box to dig through" : !found.length && (lost || language || wish) ? "No card for that" : !found.length && beside?.only ? `${plural(beside.only.cards.length, "card")} listed only as “${properLabel(beside.only.surname)}”` : quickAnswer(found, phase === "live").text}</h2>
            {wish ? <p className="mt-1 leading-snug" data-wish>Showing <b>{wished}</b>.{wish.type && " By the types in the games. A card can show another one."}{noValue > 0 && ` ${plural(noValue, "more card")} ${noValue === 1 ? "has" : "have"} no market value yet.`}{noYear > 0 && ` ${plural(noYear, "more card")} ${noYear === 1 ? "has" : "have"} no year on the list.`}{asked.named && ONLY_NAMED} {q && <button type="button" onClick={() => setLiteral(q)} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Only “{q}”</button>}</p> : null}
            {asked.near && found.length > 0 && <AlsoNamed near={asked.near} to={`${base}?q=${encodeURIComponent(properLabel(asked.near))}`} saved />}
            {asked.any && found.length > 0 && <EachAlone parts={asked.any} href={(one) => `${base}?q=${encodeURIComponent(one)}`} />}
            {asked.tables && found.length > 0 && <AtTable vendor={asked.tables[0].name} what={asked.words && properLabel(meant || asked.words)} elsewhere={elsewhere} href={`${base}?q=${encodeURIComponent(meant || asked.words || q)}`} />}
            {beside?.type && beside.typeCount > 0 && <TypeFirst type={beside.type} count={beside.typeCount} href={`${base}?type=${beside.type}`} />}
            {asked.types?.slice(1).map((t) => <TypeFirst key={t} type={t} count={askPocket(copy, { q: `${t} type` }).cards.length} href={`${base}?type=${t}`} />)}
            {(meant || asked.named) && !wish && !asked.tables && <Instead q={q} meant={meant || asked.words} named={asked.named} grades={asked.grade && otherGrades(asked.grade, found, found.length)} back={() => setLiteral(q)} />}
            {filters.length > 0 && (
              <p className="mt-1">Only {filters.join(", ")}. <a href={q ? `${base}?q=${encodeURIComponent(q)}` : base} className={LINK}>Look at everything</a> Without signal you can’t change filters here. Type what you want instead, like “basketball football psa 9 or 10”.</p>
            )}
            {round.length > 1 && round.length <= 12 && map && (
              <p className="mt-2" data-round>
                <span className="text-muted">Walk past them in this order from {from ? `booth ${from}` : "the entrance"}: </span>
                <b>{round.map((s) => s.booth || "TBA").join(" → ")}</b>
              </p>
            )}
            {map && found.some(isHere) && <p className="mt-1"><a href={mapHref} className={`inline-flex min-h-11 items-center ${LINK}`}>See them on the map</a></p>}
            <div className="mt-3">
              {onlyFirst && surnames}
              {found.some((c) => c.value) && <NotThePrice at={phase === "past" ? "the vendor" : undefined} />}
              {found.length > 0
                ? <CardList key={q} cards={found} base={base} mine={mine} vendor />
                : named ? null : isShopName(q) ? <EmptyState title={`“${q}” is not in the saved copy`}>{notHereLine({ joined: vendors.filter((v) => v.listed).length, here: vendors.length, tables: copy.tables || map?.booths.length || 0 }, phase)}</EmptyState>
                : lost ? <EmptyState title={`Nothing here for “${q}”`}>This box knows the cards, the vendors, booth numbers and the places on the map. Try one word, like “restroom”, a booth number, or a name.</EmptyState>
                : language ? <EmptyState title={noLanguage} action={language.rest && <a href={`${base}?q=${encodeURIComponent(language.rest)}`} className={buttonClass()}>Search “{language.rest}”</a>}>A vendor may have one all the same: few of them write down the language. Ask at the table.</EmptyState>
                : beside?.boxes.length || beside?.only ? null : <EmptyState title={wish ? "Nothing in the saved copy fits all of that" : q ? `“${q}” is not in the saved copy` : "No cards match"} action={asked.maybe && <>{asked.maybe.map((n) => <a key={n} href={`${base}?q=${encodeURIComponent(n)}`} className={buttonClass()}>Show {properLabel(n)}</a>)}</>}>{hallLine({ joined: vendors.filter((v) => v.listed).length, here: vendors.length, tables: copy.tables || map?.booths.length || 0 }, phase)} Or try fewer words, just the name.</EmptyState>}
              {beside && beside.boxes.length > 0 && <div className="mt-4 max-w-2xl">{beside.boxes.slice(0, 4).map((b, i) => <BoxLine key={i} vendor={b.v.name} booth={b.v.booth} say={b.say} kind={b.kind} href={`${base}/vendors/${b.v.id}`} />)}</div>}
              {!onlyFirst && surnames}
            </div>
          </section>
        ) : (
          <section aria-labelledby="vendors">
            <h2 id="vendors" className="type-title mb-3 text-xl md:text-2xl">{phase === "live" ? "Vendors at the show" : "Who’s coming"}</h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {[...vendors].sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true })).map((v) => (
                <li key={v.id}>
                  <a href={`${base}/vendors/${v.id}`} className="flex min-h-14 items-center gap-4 max-[17rem]:flex-wrap max-[17rem]:gap-y-0 px-4 py-2 hover:bg-sunken">
                    <span className="type-number w-14 shrink-0 text-xl wrap-anywhere"><span className="sr-only">Booth </span>{v.booth || "TBA"}</span>
                    <span className="min-w-0 flex-1 font-bold wrap-anywhere">{v.name} <AwayTag away={awayInPocket(copy, v.id)} className="ml-1 align-middle" /></span>
                    <span className="shrink-0 max-[17rem]:w-full text-sm text-muted tabular-nums">{cardsShown(v.card_count, v.partial)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

export function MapView({ copy, base, query }: ViewProps) {
  const { map } = copy;
  const vendors = useVendorCards(copy);
  const q = query.get("q") ?? "";
  if (!map) return <div className="page"><Back href={base}>{copy.show.name}</Back><EmptyState title="No floor map for this show">Booth numbers are on every card and vendor.</EmptyState></div>;
  const { byBooth } = mapVendors(map, vendors, new Map(vendors.flatMap((v) => { const a = awayInPocket(copy, v.id); return a ? [[v.id, a] as const] : []; })));
  const { chosen, ...rest } = filtersIn(query);
  const matches = q || rest.category || rest.intent || rest.location || hasWish(chosen) ? boothCounts(map, askPocket(copy, { q, ...rest }, false, chosen).cards) : undefined;
  const [initial] = query.get("booth") ? matchBooths(query.get("booth")!, boothIndex(map.booths.map((b) => b.label))) : [];
  return (
    <div className="page">
      <Back href={matches ? `${base}?${query}` : base}>{q ? `Cards for “${q}”` : matches ? "The cards" : copy.show.name}</Back>
      <h1 className="type-display mb-2 text-heading md:text-4xl">Floor map</h1>
      <p className="mb-5 text-muted">{q ? `The number on a booth is how many cards match “${q}” there.` : matches ? "The number on a booth is how many of those cards are there." : "Tap a filled booth to see who is there."}</p>
      {!matches && <PlaceLinks map={map} slug={copy.show.slug} title="How to walk to" className="mb-3" />}
      <FloorMapView key={`${q}|${initial ?? ""}`} map={map} vendors={byBooth} matches={matches} initial={initial} base={base} plainLinks />
    </div>
  );
}

/** The page of its own that "How to walk there" leads to. */
export function WayView({ copy, base, query, go }: ViewProps) {
  const { map, show } = copy, to = map ? readSpot((query.get("to") ?? "").slice(0, 40), map) : "", asked = (query.get("from") ?? "").trim().slice(0, 40);
  const back = <Back href={base}>{show.name}</Back>;
  if (!map || !to) return <div className="page-narrow">{back}<EmptyState title={map ? "That booth is not on the map" : "No floor map for this show"}>Booth numbers are on every card and vendor.</EmptyState></div>;
  const index = boothIndex(map.booths.map((b) => b.label));
  const here = copy.vendors.filter((v) => matchBooths(v.booth, index).includes(to)), who = here.map((v) => v.name).join(" and ");
  return (
    <div className="page-narrow">
      {back}
      <WayTo map={map} slug={show.slug} to={to} asked={asked} who={who} away={here.flatMap((v) => { const away = awayInPocket(copy, v.id); return away ? [{ name: here.length > 1 ? v.name : "", away }] : []; })} form={(label, value) => (
        <form key={asked} className="mt-6 flex flex-wrap items-end gap-2 border-t border-line pt-4" onSubmit={(e) => {
          e.preventDefault();
          const at = String(new FormData(e.currentTarget).get("from") ?? "").trim();
          if (at) go(`${base}/way?to=${encodeURIComponent(spotParam(to))}&from=${encodeURIComponent(at)}`, true);
        }}>
          <Input label={label} name="from" defaultValue={value} placeholder="C12" maxLength={40} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" required className="grow basis-40" />
          <Button type="submit" className="grow">Start from there</Button>
        </form>
      )} />
    </div>
  );
}

/** Directions to a booth from wherever they say they are. */
function Way({ copy, booth, base, from, setFrom }: Pick<ViewProps, "copy" | "base" | "from" | "setFrom"> & { booth: string }) {
  const { map } = copy;
  const [wrong, setWrong] = useState("");
  const labels = useMemo(() => (map ? matchBooths(booth, boothIndex(map.booths.map((b) => b.label))) : []), [map, booth]);
  const way = useMemo(() => directionsTo(map, booth, from), [map, booth, from]);
  if (!map || !labels.length) return null;
  return (
    <Panel title={`Find booth ${labels[0]}`} actions={<a href={`${base}/map?booth=${encodeURIComponent(labels[0])}`} className={`inline-flex min-h-11 items-center ${LINK}`}>Open the map</a>}>
      {from && labels.includes(from) ? <p>You are there.</p> : way && (
        <>
          {from && <p className="text-sm text-muted">From booth {from}</p>}
          <ol className="mt-1 list-decimal space-y-1 pl-5" data-directions>{way.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </>
      )}
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const typed = String(new FormData(e.currentTarget).get("at") ?? "").trim();
          const [label] = matchBooths(typed, boothIndex(map.booths.map((b) => b.label)));
          setWrong(label || !typed ? "" : `Booth ${typed} is not on the map`);
          if (label) setFrom(label);
        }}
      >
        <label className="min-w-0 flex-1 text-sm font-bold">
          I’m at booth
          <input name="at" key={from} defaultValue={from ?? ""} placeholder="C12" autoComplete="off" autoCapitalize="characters" maxLength={40} className="mt-1 h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base font-normal" />
        </label>
        <button type="submit" className={buttonClass({ variant: "secondary" })}>Go from here</button>
      </form>
      {wrong && <p role="alert" className="mt-2 text-sm font-bold text-danger-text">{wrong}</p>}
    </Panel>
  );
}

export function VendorView(props: ViewProps & { id: number }) {
  const { copy, base, mine, id } = props;
  const vendor = copy.vendors.find((v) => v.id === id);
  const [q, setQ] = useState(""), all = useMemo(() => searchPocket(copy, { vendorId: id }), [copy, id]), { found: cards, meant } = useLook(all, cardSearchText, useDeferredValue(q.trim().slice(0, 100)));
  if (!vendor) return <Missing base={base} name={copy.show.name} what="vendor" />;
  const none = noCards(vendor) && !all.length;
  return (
    <div className="page">
      <Back href={base}>{copy.show.name}</Back>
      <div className="flex items-center gap-4"><BoothTag booth={vendor.booth} size="lg" /><h1 className="type-display min-w-0 text-heading wrap-anywhere md:text-4xl">{vendor.name}</h1><AwayTag away={awayInPocket(copy, id)} /></div>
      {none && vendor.blurb && <p className="mt-2 max-w-2xl text-muted wrap-anywhere md:text-lg">{vendor.blurb}</p>}
      <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 max-md:order-2">
          <h2 className="type-title mb-3 text-xl">{none ? NO_CARDS_TABLE : cardsShown(showPhase(copy.show) === "past" ? all.length : all.filter((c) => !isGone(c)).length, vendor.partial)}</h2>
          {all.length >= SEARCH_FROM && <div className="mb-3"><Input label="Search this case" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Card or player" enterKeyHint="search" autoComplete="off" />{q.trim() && <p className="mt-2 font-bold" role="status">{plural(cards.length, "card")} for “{meant || q.trim()}” in this case</p>}</div>}
          {cards.some((c) => c.value) && <NotThePrice at={showPhase(copy.show) === "past" ? "the vendor" : askAt(vendor.booth)} />}
          {cards.length > 0 ? <CardList key={q} cards={cards} base={base} mine={mine} /> : !all.length && !none && <EmptyState title="Nothing in this case yet" />}
        </div>
        <div className="min-w-0 space-y-4">
          <Way {...props} booth={vendor.booth} />
          <NeedsSignal>Messaging {vendor.name} needs signal.</NeedsSignal>
        </div>
      </div>
    </div>
  );
}

export function CardView(props: ViewProps & { id: number }) {
  const { copy, base, mine, id } = props;
  const card = copy.cards.find((c) => c.show_card_id === id);
  if (!card) return <Missing base={base} name={copy.show.name} what="card" />;
  const gone = isGone(card);
  const hold = mine?.holds.find((h) => h.show_card_id === id);
  const day = card.value && dateParts(card.value.day);
  return (
    <div className="page">
      <Back href={base}>{copy.show.name}</Back>
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10">
        <div className="felt self-start rounded-xl border-4 border-line-strong px-6 py-6 shadow-case">
          <div className={cx("mx-auto max-w-40 md:max-w-64", gone && "opacity-40 grayscale")}><CardFace card={{ ...card, image_url: "" }} /></div>
        </div>
        <div className="min-w-0 space-y-5">
          <div>
            {(hold?.confirmed || card.status !== "available") && <StatusBadge status={hold?.confirmed ? "reserved" : card.status} mine={hold?.confirmed ? "held" : undefined} className="mb-3 text-base!" />}
            <h1 className="type-display text-heading wrap-anywhere md:text-5xl">{card.name}</h1>
            <p className="mt-2 text-lg text-muted wrap-anywhere">{cardSetLine(card)}</p>
            {cardGradeLine(card) && <p className="text-lg font-bold">{cardGradeLine(card)}</p>}
            <MarketValue value={card.value} layout="block" note={notThePrice(card.intent, isHere(card) && showPhase(copy.show) !== "past" ? askAt(card.booth) : "")} scope={figureIsFor(card)} className="mt-4" />
            {day && <p className="mt-1 text-sm text-muted">{card.value!.source !== "import" && `As of ${day.month} ${day.day}, ${day.year}. `}The price is the vendor’s to name, in person.</p>}
          </div>
          {!gone && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">{isAbsent(card) && card.location !== "off_site" ? <b>{backWords(card.absent_says!)}</b> : <LocationBadge location={card.location} className="text-base!" />}<IntentBadge intent={card.intent} /></p>
          )}
          {!gone && card.lot > 0 && <p><LotTagLine size={card.lot} className="text-base! leading-6!" /> The vendor sells them together.</p>}
          {!gone && card.location === "off_site" && <p>{LOCATION_LABEL.off_site}: available by arrangement.</p>}
          <a href={`${base}/vendors/${card.show_vendor_id}`} className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface p-4 font-bold hover:border-line-strong">
            <BoothTag card booth={card.booth} /><span className="min-w-0 wrap-anywhere underline decoration-2 underline-offset-4">{card.vendor_name}</span>
          </a>
          {isHere(card) && <Way {...props} booth={card.booth} />}
          <ToldHere copy={copy} mine={mine} card={card} />
          {!gone && isHere(card) && showPhase(copy.show) === "live" && <AcrossLine side="visitor" />}
          <CopiesLink copy={copy} mine={mine} base={base} id={id} />
          {hold?.confirmed && (hold.asks ?? 1) > 1 && <p>{keptOf({ asks: hold.asks!, copies: hold.copies ?? 1 })}.</p>}
          {hold && !hold.confirmed && <p>You asked them to hold {(hold.asks ?? 1) > 1 ? hold.asks : "this one"}. They had not answered when this copy was saved.</p>}
          {!gone && <NeedsSignal>{card.lot ? "Splitting the lot with others needs" : "Asking for a hold and messaging the vendor need"} signal.{isHere(card) && " Without it, walk over and ask. "}{isHere(card) && showPhase(copy.show) !== "past" && !mine?.behind?.includes(card.show_vendor_id) && <SayLink />}</NeedsSignal>}
        </div>
      </div>
    </div>
  );
}

export function ScanView({ copy, base, go }: ViewProps) {
  const slabs = useMemo(() => slabsOf(copy), [copy]);
  return (
    <div className="page max-w-2xl!">
      <Back href={base}>{copy.show.name}</Back>
      <h1 className="type-display mb-3 text-2xl md:text-4xl">Point at a slab</h1>
      <ShowScan slug={copy.show.slug} go={(href) => go(href)} slabs={slabs} />
    </div>
  );
}

export function WalkView({ copy, base, mine, unsent = 0, last, trouble, now }: ViewProps & { unsent?: number; last?: Tick; trouble?: string; now: number }) {
  const came = Boolean(last?.came && now - last.at < CAME_MS);
  useEffect(() => {
    if (!came) return;
    const t = setTimeout(toldCame, 15_000);
    return () => clearTimeout(t);
  }, [came]);
  if (!mine) {
    return (
      <div className="page"><Back href={base}>{copy.show.name}</Back>
        <EmptyState title="Your walk is not on this phone">It is saved when you open the show signed in, with signal.</EmptyState>
      </div>
    );
  }
  const done = mine.done ?? [], live = showPhase(copy.show) === "live", tap = (stop: number, say: TickSay) => tick(mine.owner, base, stop, say);
  const booth = last && !last.buy && [...mine.stops, ...done].find((s) => stopNumber(s) === last.stop), tapped = last && `your “${{ done: "Done here", skip: "Skip for now", reopen: "Put back", next: "", bought: "I bought it", unbought: "Undo", another: "Keep it on my list" }[last.say]}”${booth ? ` at ${booth.booth || booth.vendor_name}` : ""}`;
  const cells = mine.stops.map((s) => ({ ...s, path: s.path.map(([x, y]) => ({ x, y })) }));
  return (
    <div className="page">
      <Back href={base}>{copy.show.name}</Back>
      <h1 className="type-display text-heading md:text-4xl">My walk</h1>
      <p className="mt-2 mb-5 text-muted">{mine.stops.length ? `${plural(mine.stops.length + mine.more, "booth")}${done.length ? " left" : ""}, in the order to walk them.` : done.length ? "That is everything on your list." : "No booths on your walk when this copy was saved."}{mine.savedAt ? ` Your walk was saved ${agoText(now - mine.savedAt)}.` : ""}</p>
      {mine.hunt && <p className="mb-3 wrap-anywhere">You walk with {mine.hunt.others.join(", ")}. {mine.hunt.meeting && <b>{mine.hunt.meeting}.</b>}{mine.hunt.answers && ` ${mine.hunt.answers.map((x) => `${x}.`).join(" ")}`}</p>}
      {trouble && <p role="alert" className="mb-3 font-bold text-danger-text">{trouble}</p>}
      <BoughtHere copy={copy} mine={mine} />
      {(mine.stops.length > 0 || unsent > 0) && live && <p className="rounded-lg border border-line-strong px-4 py-3" role="status" data-ticks>{unsent === 1 && last?.maybe && last.unsent ? <><b>We don’t know yet if {tapped} arrived.</b> We look as soon as there is signal.</> : unsent ? <><b>{unsent === 1 ? "1 tap is" : `${unsent} taps are`} not sent yet.</b> {unsent === 1 ? "It waits" : "They wait"} on this phone and {unsent === 1 ? "goes" : "go"} out as soon as there is signal.</> : came ? <><b>It arrived:</b> {tapped}.</> : "You can go on without signal. What you tap here is sent once there is some."}</p>}
      <div className="mt-5 grid grid-cols-1 items-start gap-6 md:grid-cols-2">
        {copy.map && cells.some((s) => s.path.length) && (
          <WalkMap showId={0} map={copy.map} stops={cells.filter((s) => s.path.length)} done={done.map((d) => d.booth)} start={mine.start} live={false} />
        )}
        <ol className="space-y-3">
          {mine.stops.map((s, at) => (
            <li key={stopNumber(s)} className="rounded-xl border border-line bg-surface p-4" data-walk-stop>
              <div className="flex flex-wrap items-center gap-3">
                <span className="type-number grid size-9 shrink-0 place-items-center rounded-full bg-ink text-lg text-bg">{s.number}</span>
                <BoothTag booth={s.booth} was={s.was} />
                <a href={`${base}/vendors/${s.show_vendor_id}`} className={`min-w-0 flex-1 basis-28 wrap-anywhere ${LINK}`}>{s.vendor_name}</a>
              </div>
              {s.back && <p className="mt-2 font-bold wrap-anywhere">{s.back}</p>}
              {s.directions.length > 0 && <p className="mt-2 text-sm text-muted">{s.directions.join(" ")}</p>}
              <ul className="mt-3 space-y-3">
                {s.items.map((i, k) => {
                  const now = copy.cards.find((c) => c.show_card_id === i.show_card_id);
                  return (
                    <li key={k}>
                      {now ? <a href={`${base}/cards/${now.show_card_id}`} className={LINK}>{i.title}</a> : <b>{i.title}</b>}
                      <span className="block text-sm">{now && isGone(now) ? `This card has been ${now.status}.` : i.ask}{i.eta && ` You said “${i.eta}”.`}</span>
                      {i.for && i.show_card_id !== null && showPhase(copy.show) === "live" && <ForAlong who={mine.owner} base={base} card={i.show_card_id} carried={i.for} saved />}
                    </li>
                  );
                })}
              </ul>
              <ToldStop copy={copy} mine={mine} items={s.items} />
              {s.digs && (
                <div className={s.items.length ? "mt-3" : ""}>
                  {s.digs.map((d, k) => <p key={k}><b>Dig here: {digWords(d)}.</b> {missWords(d.sets)}</p>)}
                  <a href={`${base}/dig/${s.show_vendor_id}`} className={LINK}>My numbers, to dig with</a>
                </div>
              )}
              {live && at === 0 && (
                <p className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  <Button onClick={() => { tap(stopNumber(s), "done"); aloud("Done here. Not sent yet."); scrollTo(0, 0); }} className="grow">{mine.stops.length > 1 ? "Done here, next stop" : "Done here"}</Button>
                  {mine.stops.length > 1 && <Button variant="ghost" onClick={() => { tap(stopNumber(s), "skip"); scrollTo(0, 0); }}>Skip for now</Button>}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
      {done.length > 0 && (
        <section aria-labelledby="done-title" className="mt-6">
          <h2 id="done-title" className="type-title mb-2 text-xl">Done</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {done.map((d) => (
              <li key={stopNumber(d)} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2" data-done>
                <BoothTag booth={d.booth} /><span className="min-w-0 flex-1 basis-24 font-bold wrap-anywhere">{d.vendor_name}{d.unsent && <span className="block text-sm font-normal text-muted">Not sent yet</span>}</span>
                {live && <Button variant="ghost" size="sm" className="-mr-3" onClick={() => tap(stopNumber(d), "reopen")}>Put back<span className="sr-only"> booth {d.booth}, {d.vendor_name}</span></Button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ToldHereLink copy={copy} mine={mine} />
      {mine.bring.length > 0 && (
        <Panel title="Have with you" className="mt-6">
          <ul className="space-y-1">{mine.bring.map((b) => <li key={b.name}><b>{b.name}</b> for {b.vendor_name}{b.booth && `, booth ${b.booth}`}</li>)}</ul>
        </Panel>
      )}
    </div>
  );
}

export function DigView({ copy, base, mine, id }: ViewProps & { id: number }) {
  const kept = readDig(copy.show.slug, mine?.owner ?? null), who = mine?.owner ?? kept?.who;
  const table = kept?.tables.find((t) => t.show_vendor_id === id) ?? mine?.digs?.find((t) => t.show_vendor_id === id);
  return (
    <div className="page max-w-2xl!">
      <Back href={mine ? `${base}/walk` : base}>{mine ? "My walk" : copy.show.name}</Back>
      {table && who ? (
        <>
          <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2"><BoothTag booth={table.booth} size="lg" /><div className="min-w-0 flex-1 basis-40"><h1 className="type-display text-2xl md:text-3xl">Dig here</h1><p className="font-bold wrap-anywhere">{table.vendor}</p></div></header>
          <Digging key={id} who={who} slug={copy.show.slug} table={table} saved />
        </>
      ) : <EmptyState title="This list is not on your phone">Open it once with signal and it is saved.</EmptyState>}
    </div>
  );
}

function Missing({ base, name, what }: { base: string; name: string; what: "card" | "vendor" }) {
  return (
    <div className="page"><Back href={base}>{name}</Back>
      <EmptyState title={`This ${what} is not in the saved copy`}>It may have been added after the copy was saved, or taken down.</EmptyState>
    </div>
  );
}

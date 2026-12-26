import { Across } from "@/components/across/Across";
import { Say } from "@/components/say/Say";
import { SayAloud } from "@/components/aloud";
import { DigFound } from "@/components/dig/DigTables";
import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { AskBeacon } from "@/components/asks/AskBeacon";
import { TurnWatch } from "@/components/line/TurnWatch";
import { TellMe } from "@/components/asks/TellMe";
import { LOCATION_SHORT } from "@/components/badges";
import { CopiesLine } from "@/components/best/CopiesLine";
import { CardTile } from "@/components/CardTile";
import { NotThePrice } from "@/components/MarketValue";
import { plural } from "@/components/format";
import { Report } from "@/components/Report";
import { SoldLately } from "@/components/search/SoldLately";
import { kindAsked } from "@/lib/search/spoken";
import { AlsoNamed, Instead, ONLY_NAMED } from "@/components/search/Instead";
import { PlaceAnswer, placeSays } from "@/components/search/PlaceAnswer";
import { serves } from "@/lib/search/place";
import { AtTable, BoxLines, EachAlone, OnlySurname, TypeFirst } from "@/components/search/Beside";
import { boxWords, isQuestion, languageIn, searchFor, understand } from "@/lib/search/ask";
import { searchText, typeIn, withoutArticle } from "@/lib/search/types";
import { SearchForm } from "@/components/SearchForm";
import { PhasePill } from "@/components/ShowCard";
import { PocketSearch } from "@/components/pocket/PocketSearch";
import { cx } from "@/components/cx";
import { copiesSay, copiesShown, countTrail, guessTables, hasTradeCards, isPocketable, absentAt, countAbsent, getShowMap, kindTables,
} from "@/lib/data";
import { offlineEnabled } from "@/lib/pocket/worker";
import { WalkButton } from "@/components/walk/WalkButton";
import { Button, EmptyState, Panel } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import {
  INTENTS, LOCATIONS, VALUE_SORTS, boothsLiked, breaksAt, calledCards, copiesFound, countAway, countShowSearch, doorsNow, getRegistration, getShowBySlug, getShowHours, lastLook, myOpenReports, nightLine, listShowCategories, listVendors, narrowSearch, countLots, lotTags, searchShowByTaste, searchShowPage, huntNote, sellNote, shopWindow, walkOverview, whatNow, type ShowSearch, type ValueSort,
} from "@/lib/data";
import { linkPreview } from "@/app/_lib/preview";
import { askingAt, boughtEach, boxesFor, casesSay, myHolds, countType, hallOf, languageAt, pictureAlt, lentHere, listedApart, sameNamed, surnameOnly, tablesWithBoxes, titleAsk, titleWords, typeAtShow } from "@/lib/data";
import { formatDateRange, showPhase, showToday } from "@/lib/format";
import { properLabel } from "@/lib/search/label";
import { isOneCard, otherGrades } from "@/lib/search/worth";
import { standingLine, standingWords, hallLine, isFull, isShopName, notHereLine } from "@/lib/tables/hall";
import { noCards } from "@/lib/tables/none";
import { needsVendors } from "@/lib/tables/needs";
import { WISH_PARAMS, hasWish, readWishes, wishParams, wishWords, type Wishes } from "@/lib/search/wishes";
import { hoursLine } from "@/lib/hours";
import { joinNames } from "@/lib/away";
import { entryLine } from "@/lib/post/words";
import { INTENT_LABEL, type CardLocation, type Intent } from "@/lib/types";
import { one } from "../../_lib/form";
import { sweepPastShowsLater } from "../../_lib/afterShow";
import { sweepBreaksLater } from "../../_lib/away";
import { sweepLastCallLater } from "../../_lib/lastCall";
import { sweepMissingLater } from "../../_lib/missing";
import { sweepWorthLater } from "../../_lib/worth";
import { sweepLotsLater } from "../../_lib/lots";
import { tasteFor } from "../../_lib/taste";
import { refreshPricesLater } from "../../_lib/prices";
import { ChipRow, type Chip } from "../_components/Chips";
import { whatNowView } from "../../_lib/whatNow";
import { WaysIn, organizerWays, waysIn } from "./_components/WaysIn";
import { VendorList } from "./_components/VendorList";
import { ToldLink } from "@/components/told/Told";
import { withWord } from "@/components/word/with-word";
import { WhatNow } from "./_components/WhatNow";
import { InviteVendors } from "./_components/InviteVendors";
import { KeepTyped } from "./_components/KeepTyped";
import { NarrowForm } from "./_components/NarrowForm";
import { LastVendors } from "./_components/LastVendors";
import { SearchMap } from "./map/SearchMap";
import { foundWord } from "@/lib/tables/packs";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const PAGE_SIZE = 24;
/** Cards a show page shows before "See all". The whole list has a page of its own: ?all=1, or any search, filter, order or page number. */
const FIRST_CARDS = 6;
/** Up to here a search found so little that the table next door may still be the one. */
const FEW_FOUND = 2;
/** With this many or fewer there is nothing to filter or sort. */
const FEW_CARDS = 6;
/** Six words or more: somebody tells what happened, and does not name a card or a place. */
const SENTENCE = /^(?:\S+\s+){5}/;
/** A few different cards from the first page: the same name six times shows nobody what a show has. */
function firstLook<T extends { name: string }>(entries: T[]): T[] {
  const names = new Set<string>(), other: T[] = [], rest: T[] = [];
  for (const e of entries) {
    (names.has(e.name) ? rest : other).push(e);
    names.add(e.name);
  }
  return [...other, ...rest].slice(0, FIRST_CARDS);
}
/** Cards that are both come up under either, so they need no chip of their own. */
const INTENT_CHIPS: { key: Intent; label: string }[] = [
  { key: "for_sale", label: "For sale" }, { key: "for_trade", label: "For trade" }, { key: "pc", label: "Not for sale (ask to see)" },
];

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  if (!show) return { title: "Show not found" };
  const q = one((await searchParams).q).trim();
  const where = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  const said = standingWords({ tables: show.table_count ?? 0, vendors: show.vendor_count, cards: show.card_count, phase: showPhase(show) });
  const description = show.called_off ? `Called off: this show, ${formatDateRange(show.starts_on, show.ends_on)}${where ? ` at ${where}` : ""}, does not take place.` : `${formatDateRange(show.starts_on, show.ends_on)}${where ? ` at ${where}` : ""}. ${said && `${said} `}Search every case and get the booth number.`, off = show.called_off !== "";
  return {
    title: q ? `“${q}” at ${show.name}` : show.name,
    description,
    ...(await linkPreview("show", show.id, { title: show.name, description, url: `/shows/${show.slug}`, alt: pictureAlt("show", { title: show.name, show: show.name, off }) })),
  };
}

async function ShowPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const sp = await searchParams;
  const base = `/shows/${show.slug}`;
  const phase = showPhase(show);
  const user = await getCurrentUser();
  const isOrganizer = user?.id === show.organizer_id;
  const registration = user ? getRegistration(user.id, show.id) : null;

  // Filters come from the URL; anything unknown is ignored.
  const categories = listShowCategories(show.id);
  /** "Only what I typed", after something else was shown for it. */
  const literal = one(sp.exact) === "1" && one(sp.q).trim() !== "", q = literal ? searchText(one(sp.q)) : withoutArticle(searchText(one(sp.q)));
  const asked = one(sp.category).toLowerCase().split(",").map((c) => c.trim());
  const kinds = categories.map((c) => c.category).filter((c) => asked.includes(c.toLowerCase()));
  const intent = (INTENTS as readonly string[]).includes(one(sp.intent)) ? (one(sp.intent) as Intent) : undefined;
  const location = (LOCATIONS as readonly string[]).includes(one(sp.location)) ? (one(sp.location) as CardLocation) : undefined;
  const sort = (VALUE_SORTS as readonly string[]).includes(one(sp.sort)) ? (one(sp.sort) as ValueSort) : undefined;
  // Who is not at their table. The cards of somebody who did not come are found last, and are none to walk to.
  const away = breaksAt(show), absent = absentAt(away);
  const typed: ShowSearch = { absent, q, category: kinds.length === 1 ? kinds[0] : "", intent, location };
  const chosen: Wishes = { ...readWishes((name) => one(sp[name])), kinds: kinds.length > 1 ? kinds : undefined };
  // What they said in the warm-up, for "your kind of cards first". Only an order: every card stays.
  const taste = phase === "past" ? [] : await tasteFor(user?.id ?? null);
  const likes = taste.some((a) => a.liked);
  const byTaste = likes && one(sp.sort) === "taste";
  let narrow = narrowSearch(show.id, typed, chosen), filters = narrow.filters;
  const load = (offset: number) => (byTaste ? searchShowByTaste(taste, show.id, { ...filters, limit: PAGE_SIZE, offset }) : searchShowPage(show.id, { ...filters, limit: PAGE_SIZE, offset }, sort));
  let filtered = Boolean(kinds.length || intent || location) || hasWish(chosen);
  // The list of cards on its own: searched, filtered, sorted, or all of them.
  const searching = Boolean(q) || filtered || Boolean(sort) || byTaste || one(sp.all) === "1" || (Number.parseInt(one(sp.page), 10) || 1) > 1;

  // One page of cards and their market values, in a fixed number of queries whatever the order.
  const wanted = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);
  // Until tables have set up there is not enough out for a shop window.
  const few = !searching && phase !== "past" ? shopWindow(show.id, showToday(show.timezone), FIRST_CARDS, absent) : null;
  let found = few?.entries.length === FIRST_CARDS ? { ...few, total: countShowSearch(show.id) } : load((wanted - 1) * PAGE_SIZE);
  // Exact answers always win. Only a search that finds nothing is read again (src/lib/search/ask.ts): "under 40 dollars", "where is D09", a slip of the
  // thumb. A booth, a vendor or a place comes first, and then the cards.
  const at = askingAt(show.id);
  const u = literal ? { spot: at.place(q), wishes: null, words: q, meant: null, lost: false } : understand(q, found.total > 0 || (filtered && at.finds(q)), at), { spot, meant, wishes: wish, words } = u;
  const wishes: Wishes = wish ? { ...chosen, ...wish, kinds: wish.kinds ?? chosen.kinds, type: wish.type ?? chosen.type } : chosen;
  // "Vintage Vault gengar": that table's, or everybody's when it has none.
  const table = u.tables?.[0], what = u.any ? words : meant ? properLabel(meant.q) : words;
  let elsewhere = false;
  if (meant?.found || wish || u.any || table || (words && words !== q)) {
    const read = (of?: number) => narrowSearch(show.id, { ...typed, q: searchFor(u), table: of }, wishes);
    narrow = read(table?.id);
    if (table && !countShowSearch(show.id, narrow.filters)) { elsewhere = true; narrow = read(); }
    filters = narrow.filters;
    filtered ||= wish !== null;
    found = load((wanted - 1) * PAGE_SIZE);
  }
  // Boxes with that set on a divider, whose cards nobody lists.
  const digs = words && !spot && phase !== "past" ? boxesFor(show.id, boxWords(u)) : [];
  /** "Slab City Hobby": a vendor who is not here, and no card that nobody has. */
  const shop = !found.total && !spot && isShopName(q);
  /** They asked something and got what is typed next to it, or nothing. Not one of the cards people look for. */
  const lost = !found.total && !spot && (u.lost || (literal && isQuestion(q)));
  const language = q && !spot && !found.total && phase !== "past" ? languageIn(words) : null;
  // "Water" can be a word on a card, and is a kind of Pokemon.
  const kindOf = q && found.total > 0 && !wish && !filtered ? typeIn(q) : null, type = kindOf && !kindOf.q && typeAtShow(show.id, kindOf.type) ? kindOf.type : null, typeCount = type ? countType(show.id, type) : 0;
  const only = q && !spot && !wish && !u.any && !table && !filtered && !lost && wanted === 1 && phase !== "past" ? surnameOnly(show.id, meant?.found ? meant.q : words, found.entries, absent) : null;
  /** What the page is about: as typed, or what is shown instead. */
  const about = meant ? properLabel(meant.q) : words;
  const total = found.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, wanted);
  // Asked for a page past the end: show the last one.
  if (page !== wanted) found = load((page - 1) * PAGE_SIZE);
  const { entries, values } = found;
  /** Everything that was found lies at tables nobody is at today. */
  const nobody = searching && total > 0 && absent.size > 0 && countAbsent(show.id, filters) === total;
  const vendors = searching ? [] : listVendors(show.id);
  // For the "Add to my walk" buttons on what was found.
  const walk = user && phase !== "past" && searching ? walkOverview(user.id, show.id) : null;
  // Check the sources for these cards after the page has gone out. Values that are still fresh are skipped.
  refreshPricesLater(entries.map((e) => e.id));

  const doors = doorsNow(show);
  // What somebody who drives there has to know, and in one line what the organizer has not said.
  const hours = hoursLine(show.starts_on, getShowHours(show)), entry = entryLine(show.entry, show.entry_child);
  const unsaid = [!hours && "door times", !entry && "entry price", !show.address && "street address", !show.parking && phase === "upcoming" && "parking"].filter((s) => s !== false);
  const called = calledCards(show);
  const calledHere = new Set(called.map((c) => c.show_card_id));
  if (called.length) sweepLastCallLater(show.id);
  const holds = phase === "past" ? myHolds(null) : myHolds(user?.id ?? null);
  const lotsHere = phase === "past" ? 0 : countLots(show.id);
  const lotOf = lotTags(lotsHere ? entries.map((e) => e.show_card_id) : []);
  const several = copiesShown(searching ? entries : []);
  if (lotsHere) sweepLotsLater(show.id);
  if (phase === "live") sweepBreaksLater(show.id);
  if (phase === "upcoming") sweepWorthLater(show.id);
  sweepMissingLater();
  sweepPastShowsLater();

  // The best next thing for this person, and what the other ways into the show hold for them.
  const next = searching ? null : whatNow(show, user?.id ?? null, { hasTaste: likes, called, doors });
  const ways = next ? waysIn({ base, slug: show.slug, phase, closed: doors?.state !== "closed" ? null : doors.day < show.ends_on ? "today" : "over", has: next.has, guess: guessTables(show, new Date(), doors?.state === "open").length, exhibits: countTrail(show.id), swaps: user !== null && hasTradeCards(user.id), hasTaste: likes, called: called.length, left: doors?.left ?? null, registered: Boolean(registration), night: nightLine(show, user?.id ?? null), copies: user && lastLook(user.id, show.id), selling: user && sellNote(user.id, show.id), lent: user && lentHere(user.id, show.id), hunt: user && phase !== "past" ? huntNote(user.id, show.id) : null, away: user ? countAway(user.id, show) : 0, floor: next.floor, guest: !user, organizer: isOrganizer ? undefined : show.id, off: show.called_off !== "", asked: next.suggestions[0]?.href === `${base}/warm-up`, kind: phase === "past" ? 0 : kindTables(show).length }) : [];
  if (next && isOrganizer) ways.push(...organizerWays(base, phase, show.called_off !== ""));
  const twin = phase === "past" || searching ? null : sameNamed(show);
  const titled = isOrganizer && phase !== "past" && !searching ? titleAsk(show.organizer_id, show, undefined, show.id) : null;
  const inviting = next !== null && isOrganizer && phase !== "past" && !show.called_off && needsVendors(next.floor.hall);
  /** The short form takes a visitor without an account through both. */
  const setUp = `/my-shows/${show.slug}${user ? "" : "/quick"}`;
  const standing = standingLine({ tables: show.table_count ?? 0, vendors: show.vendor_count, cards: show.card_count, phase });

  // The vendors with something for this person come first in the list, which is long at a big show.
  const walkTo = next?.has.stops ?? [];
  const first = walkTo.length ? walkTo : likes && !searching ? boothsLiked(taste, show.id) : [];

  const href = (patch: Partial<Record<"q" | "category" | "intent" | "location" | "sort" | "page" | "exact" | "type" | (typeof WISH_PARAMS)[number], string>>) => {
    // Read out of the words once, a wish is a filter like the others, which can be changed and taken off.
    const literally = patch.exact !== undefined, w = literally ? chosen : wishes;
    const next = { q: literally ? q : table ? `${table.name} ${what}`.trim() : words, category: (w.kinds ?? kinds).join(","), intent: intent ?? "", location: location ?? w.at ?? "", type: w.type ?? "", ...wishParams(w), sort: byTaste ? "taste" : sort ?? "", page: "", exact: literal ? "1" : "", ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
    // The first page of everything, in the ordinary order, is still the list.
    return qs.size ? `${base}?${qs}` : `${base}?all=1`;
  };
  const here = href({});
  /** A second kind joins the first, and a tap on one that is on takes it off. */
  const on = wishes.kinds ?? kinds;
  const categoryChips: Chip[] = [
    { key: "", label: "All", href: href({ category: "" }) },
    ...categories.map(({ category: c, count }) => ({ key: c, label: on.length && !on.includes(c) ? `+ ${c}` : c, count, href: href({ category: (on.includes(c) ? on.filter((k) => k !== c) : [...on, c]).join(",") }) })),
  ];
  const intentChips: Chip[] = [
    { key: "", label: "Any", href: href({ intent: "" }) },
    ...INTENT_CHIPS.map((i) => ({ ...i, href: href({ intent: i.key }) })),
  ];
  const locationChips: Chip[] = [
    { key: "", label: "Anywhere", href: href({ location: "" }) },
    ...LOCATIONS.map((l) => ({ key: l, label: LOCATION_SHORT[l], href: href({ location: l }) })),
  ];

  const sortChips: Chip[] = [
    ...(likes ? [{ key: "taste", label: "Cards you may like first", href: href({ sort: "taste" }) }] : []),
    { key: "", label: "Available first, A to Z", href: href({ sort: "" }) },
    { key: "high", label: "Value: high to low", href: href({ sort: "high" }) },
    { key: "low", label: "Value: low to high", href: href({ sort: "low" }) },
  ];

  const place = [show.venue, show.address, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const copy = {
    live: { ask: "Is this card at the show?", vendors: "Vendors at the show", cards: "What’s here right now", lede: "Search every case at the show, including what’s behind the table." },
    upcoming: { ask: "Will this card be at the show?", vendors: "Who’s coming", cards: "What they’re bringing", lede: "Vendors post their cases here before the doors open. See who’s coming and what they’re bringing." },
    past: { ask: "Was this card at the show?", vendors: "Who was there", cards: "What was there", lede: "This show is over. The cases are kept as they were." },
  }[phase];
  const hiddenParams: Record<string, string> = {};
  if (kinds.length) hiddenParams.category = kinds.join(",");
  if (intent) hiddenParams.intent = intent;
  if (location) hiddenParams.location = location;
  if (sort || byTaste) hiddenParams.sort = byTaste ? "taste" : sort!;
  if (chosen.type) hiddenParams.type = chosen.type;
  Object.assign(hiddenParams, Object.fromEntries(Object.entries(wishParams(chosen)).filter(([, v]) => v)));
  const narrowed = wishWords({ ...wishes, kinds: undefined, at: undefined });

  // What is on, for the closed control on a phone.
  const isOn = [on.join(", "), ...narrowed, intent && INTENT_LABEL[intent], (location ?? wishes.at) && LOCATION_SHORT[(location ?? wishes.at)!], byTaste ? "Cards you may like first" : sort && `Value: ${sort === "high" ? "high to low" : "low to high"}`].filter(Boolean).join(", ");
  const word = entries.length === total ? foundWord(entries) : "card";
  const count = total === 0 ? (only ? `${plural(only.cards.length, "card")} listed only as “${properLabel(only.surname)}”` : spot?.help || spot?.worth ? "Looking for a card instead?" : spot && about && !spot.vendors.some(serves) ? `No card for “${about}”` : spot ? `That is what this show has for “${q}”` : "No cards match") : `${plural(total - narrow.held, word)}${about ? ` for “${about}”` : ""}${narrow.held ? `, and ${narrow.held} on hold` : ""}${nobody ? (total === 1 ? ", but its table is not here today" : ", but their tables are not here today") : ""}`;
  const chipRows = (
    <>
      {categories.length > 1 && <ChipRow label="Category" chips={categoryChips} current={on.length ? on : ""} />}
      <ChipRow label="Buy or trade" chips={intentChips} current={intent ?? ""} />
      <ChipRow label="Where" chips={locationChips} current={location ?? wishes.at ?? ""} />
      <ChipRow label="Sort" chips={sortChips} current={byTaste ? "taste" : sort ?? ""} />
      {byTaste && <p className="text-sm text-muted">Cards like the ones you said yes to come first. Every other card is still here, after them. <Link href={`${base}/warm-up#taste`} className="font-bold underline underline-offset-4">What this goes by</Link></p>}
    </>
  );
  const narrowForm = <NarrowForm action={base} w={wishes} hidden={Object.fromEntries(new URLSearchParams(href(Object.fromEntries(WISH_PARAMS.map((p) => [p, ""]))).split("?")[1]))} />;
  const filterBar = (
    <KeepTyped>
      <details className="group rounded-xl border border-line-strong bg-surface md:hidden" data-filters>
        <summary className="flex min-h-12 list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0"><b>Filter and sort</b>{isOn && <span className="text-sm text-muted">: {isOn}</span>}</span>
          <span aria-hidden="true" className="text-xl leading-none group-open:rotate-180">⌄</span>
        </summary>
        <div className="space-y-2 border-t border-line px-4 pt-3 pb-3">{chipRows}{narrowForm}</div>
      </details>
      <div className="hidden space-y-3 md:block" data-filters>
        {chipRows}
        <details open={narrowed.length > 0}>
          <summary className="w-fit cursor-pointer py-2 text-sm font-bold underline underline-offset-4">Value, year, grade</summary>
          {narrowForm}
        </details>
      </div>
    </KeepTyped>
  );
  const grid = (
    <ul className="card-grid">
      {(searching ? entries : firstLook(entries)).map((e) => (
        <li key={e.show_card_id} className="flex min-w-0">
          <CardTile
            card={e}
            value={values[e.id]}
            location={e.location}
            status={e.status}
            mine={holds.get(e.show_card_id)}
            vendor_name={e.vendor_name}
            booth={e.booth}
            href={`${base}/cards/${e.show_card_id}`}
            className="flex-1"
            called={calledHere.has(e.show_card_id)}
            lot={lotOf.get(e.show_card_id)}
            copies={copiesSay(several.get(e.show_card_id))}
            away={away.get(e.show_vendor_id)}
            actions={walk && searching && e.location !== "off_site" && !absent.has(e.show_vendor_id) && e.status !== "sold" && e.status !== "traded" && e.vendor_id !== user?.id && (
              <WalkButton showCardId={e.show_card_id} name={e.name} slug={show.slug} on={walk.cards[e.show_card_id]} />
            )}
          />
        </li>
      ))}
    </ul>
  );
  /** Available cards come first, so a first card that is gone means they all are. Then one with only the surname comes before them. */
  const goneAll = total > 0 && page === 1 && !sort && !byTaste && (entries[0].status === "sold" || entries[0].status === "traded");
  const surnames = only && <OnlySurname {...only} base={base} more={`${base}?q=${encodeURIComponent(only.surname)}`} className={total && !goneAll ? "mt-8" : "mb-6"} />;
  const pager = pages > 1 && (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Button href={href({ page: page > 2 ? String(page - 1) : "" })} variant="secondary">Previous</Button>
      ) : <span />}
      <p className="text-center text-sm font-bold tabular-nums">
        Page {page} of {pages}
      </p>
      {page < pages ? <Button href={href({ page: String(page + 1) })} variant="secondary">Next</Button> : <span />}
    </nav>
  );
  const noLanguage = !language ? "" : languageAt(show.id, language.word) ? `No “${language.rest}” here is marked as ${language.name}` : `No vendor here has marked a card as ${language.name}`;
  // How much of the hall was searched, where it found nothing or next to nothing.
  const hall = searching && q && !spot && total <= FEW_FOUND ? hallOf(show) : null;
  const knock = hall && !filtered && phase === "live" && !isFull(hall) && (
    <p className="mt-4 text-center text-sm text-muted" data-knock>
      At a table that is not on ShowSwap? <Link href={`${base}/knock`} className="inline-flex min-h-11 items-center font-bold text-ink underline decoration-2 underline-offset-4">Show them this page</Link>
    </p>
  );
  const range = total > PAGE_SIZE ? `${((page - 1) * PAGE_SIZE + 1).toLocaleString("en-US")}–${Math.min(total, page * PAGE_SIZE).toLocaleString("en-US")} of ` : "";

  const whatNext = next && <>{user && phase === "live" && <TurnWatch who={user.id} slug={show.slug} drawn={next.turn} />}<WhatNow showId={show.id} slug={show.slug} who={user?.id ?? null} view={whatNowView(next)} /></>;
  // A vendor stands there with their cards and waits: nobody scrolls for that.
  const stands = next?.suggestions[0]?.key.startsWith("lent:");
  return (
    <>
      {/* Opened from a vendor's phone, the question was counted there. */}
      {phase !== "past" && <AskBeacon showId={show.id} q={shop || one(sp.asked) || u.any || (spot && (spot.whole || !total)) || lost ? "" : words} literal={literal} />}
      <section className="felt">
        <div className="page-x py-6 md:py-10">
          {stands && <div className="-mt-6 mb-6">{whatNext}</div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <PhasePill phase={phase} off={show.called_off} className={phase === "live" ? "" : "ring-1 ring-white/30"} />
            <p className="font-bold">{formatDateRange(show.starts_on, show.ends_on)}</p>
          </div>
          <h1 className="type-display mt-2 text-heading wrap-break-word md:mt-3 md:text-5xl">
            {searching ? <Link href={base} className="underline-offset-4 hover:underline">{show.name}</Link> : show.name}
          </h1>
          {twin && <p className="mt-1 text-sm text-on-felt wrap-anywhere" data-twin>{listedApart(twin, show)}</p>}
          {titled && <p className="mt-3 max-w-2xl rounded-lg bg-surface p-3 text-ink wrap-anywhere" data-title-ask>{titleWords(titled, true)}. {show.vendor_count ? "Please give your show other words." : "So your show is not in the list of shows. This page still opens."} <Link href={`${base}/edit`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Change the words</Link></p>}
          {/* Whoever searches is there already: on a phone the cards come up instead. */}
          {place && <p className={cx("mt-2 text-on-felt md:text-lg", searching && "max-md:hidden")}>{place}</p>}
          {phase !== "past" && (hours || entry || show.parking) && (
            <p className={cx("mt-1 text-on-felt", searching && "max-md:hidden")} data-day>
              {hours && <>Doors: {hours}{doors?.demo && " (in this demo they are always open)"}</>}{hours && entry && <span aria-hidden="true"> · </span>}{entry && <>Entry: {entry}</>}{(hours || entry) && show.parking && <span aria-hidden="true"> · </span>}{show.parking && <>Parking: {show.parking}</>}
            </p>
          )}
          {phase !== "past" && !searching && unsaid.length > 0 && (
            <p className="mt-1 text-sm text-on-felt" data-unsaid>
              {isOrganizer ? <>Visitors can’t read the {joinNames(unsaid)} here yet. <Link href={`${base}/edit`} className="font-bold underline underline-offset-4">Add {unsaid.length > 1 ? "them" : "it"}</Link></>
                : <>{unsaid.length === 1 && !show.parking && unsaid[0] === "parking" ? "Parking: not given" : `Not given yet: ${joinNames(unsaid)}`}. <Link href={`/inbox/new?organizer=${show.id}`} prefetch={false} className="font-bold underline underline-offset-4">Ask the organizer</Link></>}
            </p>
          )}
          <p className={cx("type-number mt-1 text-on-felt-muted md:text-lg", searching && "max-md:hidden")} data-standing>
            {standing}
          </p>
          {/* On a phone these words make room for the search, and stand in "Everything at this show". */}
          {!searching && (
            <p className="mt-3 max-w-2xl text-on-felt max-md:hidden">{show.description || copy.lede}</p>
          )}
          {/* Remount on navigation so the box always shows the query that was run. */}
          <PocketSearch slug={show.slug} live={phase === "live"} room={offlineEnabled() && isPocketable(show)} key={q}>
            <SearchForm
              action={base}
              label={copy.ask}
              placeholder="Card or player"
              defaultValue={q}
              hidden={hiddenParams}
              scanHref={phase === "live" ? `${base}/scan` : undefined}
              className="mt-3 max-w-2xl text-xl md:mt-5 [&_label]:type-title"
            />
          </PocketSearch>
          {next && (
            <>
              {!stands && whatNext}
              <WaysIn ways={ways} about={show.description || copy.lede} />
              {phase === "live" && <Across slug={show.slug} />}
              {ways.some((w) => w.href === "#say") && <Say slug={show.slug} live={phase === "live"} />}
            </>
          )}
        </div>
      </section>

      <div className="page">
        {!searching && <ToldLink who={user?.id ?? 0} slug={show.slug} taps={user ? boughtEach(user.id, show.id) : undefined} className="mb-4" />}
        {inviting && (
          <section id="invite" aria-labelledby="invite-title" className="mb-10 max-w-2xl scroll-mt-20">
            <h2 id="invite-title" className="type-title mb-1 text-xl md:text-2xl">{vendors.length ? "Bring the next vendor" : "Invite your vendors"}</h2>
            <p className="mb-4 text-muted">Send this to whoever has a table. The link asks for their booth number, and then for their cards.</p>
            <InviteVendors show={show} />
            <LastVendors show={show} />
          </section>
        )}
        {searching ? (
          <section aria-labelledby="results-title" id="cards-title">
            {spot && page === 1 && (
              <PlaceAnswer place={spot} map={getShowMap(show.id)} slug={show.slug} away={(v) => { const a = away.get(v.id); return a && { about: a.about, until: a.until }; }} kids={() => kindTables(show)} boxes={() => tablesWithBoxes(show.id)} hours={hours} className="mb-4" />
            )}
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="results-title" className="type-title min-w-0 text-xl wrap-anywhere md:text-2xl">
                {count}
                {/* On a phone the closed control right below says it. */}
                {isOn && <span className="block text-base font-bold max-md:sr-only"> {isOn}</span>}
              </h2>
              <SayAloud at={spot && page === 1 ? "in-the-hall" : "results-title"} text={`${spot && page === 1 ? `${placeSays(spot)}. ` : ""}${total === 0 && q && !spot && !only ? (shop ? `“${q}” is not on ShowSwap` : lost ? `Nothing here for “${q}”` : language ? noLanguage : `Nobody has listed “${about}” here`) : count}${isOn && `: ${isOn}`}.${page > 1 ? ` Page ${page} of ${pages}.` : ""}`} />
              <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
                {q || filtered ? `Clear ${q && filtered ? "search and filters" : q ? "search" : "filters"}` : `Back to ${phase === "live" ? "the show" : show.name}`}
              </Link>
            </div>
            {wish && !shop ? (
              <p className="-mt-2 mb-3 flex flex-wrap items-center gap-x-3 leading-snug" data-wishes>
                <span className="min-w-0 wrap-anywhere">Showing <b>{[about, ...wishWords(wishes)].filter(Boolean).join(", ")}</b>.{u.named && ONLY_NAMED}</span>
                <Link href={href({ exact: "1" })} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Only “{q}”</Link>
              </p>
            ) : meant?.found && !table && <Instead q={q} meant={meant.q} named={u.named} grades={u.grade && otherGrades(u.grade, entries, total)} back={href({ exact: "1" })} className="-mt-2 mb-3" />}
            {u.near && <AlsoNamed near={u.near} to={`${base}?q=${encodeURIComponent(properLabel(u.near))}`} className="-mt-2 mb-3" />}
            {u.named && u.any && !wish && <Instead q={q} meant={words} named back={href({ exact: "1" })} className="-mt-2 mb-3" />}
            {table && total > 0 && <AtTable vendor={table.name} what={what} elsewhere={elsewhere} href={href({ q: what })} />}
            {u.any && total > 0 && <EachAlone parts={u.any} href={(one) => href({ q: table && !elsewhere ? `${table.name} ${one}` : one })} />}
            {type && typeCount > 0 && <TypeFirst type={type} count={typeCount} href={`${base}?type=${type}`} />}
            {u.types?.slice(1).map((t) => <TypeFirst key={t} type={t} count={countType(show.id, t)} href={`${base}?type=${t}`} />)}
            {/* No list of sentences knows every way to say it: whoever finds nothing reads where help is, and whoever typed a whole sentence that was taken for one about
                kids or the way out. */}
            {q && phase === "live" && (spot ? (spot.kids || spot.exit) && !spot.help && SENTENCE.test(q.trim()) : total === 0) && (
              <p className="-mt-2 mb-4 flex flex-wrap items-center gap-x-3 leading-snug" data-help><span><b>Need help now?</b> Go to the nearest staff.</span><Link href={`${base}/help`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Lost something, or a problem?</Link></p>
            )}
            {total === 0 && <DigFound found={digs} base={base} none={about} live={phase === "live"} className="mb-4 max-w-2xl" />}
            {!shop && (total > FEW_CARDS || filtered || sort || byTaste) && filterBar}
            {(narrow.noValue > 0 || wishes.type || narrow.noYear > 0) && (
              <p className="mt-3 max-w-2xl text-sm text-muted" data-narrowed>
                {wishes.type && "By the types in the games. A card can show another one. "}
                {narrow.noValue > 0 && <b className="text-ink">{plural(narrow.noValue, "more card")} {narrow.noValue === 1 ? "has" : "have"} no market value yet. </b>}
                {narrow.noYear > 0 && <b className="text-ink">{plural(narrow.noYear, "more card")} {narrow.noYear === 1 ? "has" : "have"} no year on the list.</b>}
              </p>
            )}
            <div className="mt-5">
              {(total === 0 || goneAll) && surnames}
              {total === 0 && spot ? null : total === 0 ? (
                <>
                <EmptyState
                  title={shop ? `“${q}” is not on ShowSwap` : lost ? `Nothing here for “${q}”` : language ? noLanguage : narrowed.length ? "Nothing listed here fits all of that" : q && (digs.length || only) ? "Or be told if a table lists it" : kindAsked(q) ? `No card here says “${kindAsked(q)}”` : q ? `Nobody has listed “${about}” at this show` : "No cards match these filters"}
                  action={
                    <>
                      {!only && u.maybe?.map((n) => <Button key={n} href={`${base}?q=${encodeURIComponent(n)}`}>Show {properLabel(n)}</Button>)}
                      {filtered && words && !shop && <Button href={href({ category: "", intent: "", location: "", min: "", max: "", from: "", to: "", graded: "", buy: "", type: "" })}>Search “{about}” without filters</Button>}
                      {language?.rest && <Button href={href({ q: language.rest, exact: "" })}>Search “{language.rest}”</Button>}
                      {q && !filtered && !lost && !shop && phase !== "past" && <TellMe q={meant?.q ?? q} user={user} showId={show.id} here={here} />}
                      {q && !lost && <Button href={`/search?q=${encodeURIComponent(meant?.q ?? q)}`} variant="secondary">Search other shows</Button>}
                      <Button href={base} variant="secondary">See every vendor</Button>
                    </>
                  }
                >
                  {!shop && meant && !filtered && <>You typed “{q}”. </>}
                  {shop ? notHereLine(hall!, phase) : lost ? "This box knows the cards, the vendors, booth numbers and the places on the map. Try one word, like “restroom”, a booth number, or a name."
                    : language ? "A vendor may have one all the same: few of them write down the language. Ask at the table."
                    : kindAsked(q) && !narrowed.length ? "Many vendors do not write the sport or the game. Search a player, a character or a set."
                    : q && !narrowed.length
                    ? `${hallLine(hall!, phase)} Or try fewer words, just the name.`
                    : "Take a filter off to see more cards."}
                </EmptyState>
                {!lost && !shop && !language && !filtered && isOneCard(q) && <SoldLately q={q} className="mt-4 max-w-2xl text-lg leading-snug" />}
                </>
              ) : (
                <>
                  {/* Available cards come first, so a first card that is gone means they all are. */}
                  {q && !spot && !filtered && !sort && !byTaste && phase !== "past" && page === 1 && (entries[0].status === "sold" || entries[0].status === "traded") && (
                    <Panel className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <p className="font-bold">{goneAll && only ? `With the full name: ${total === 1 ? "this one is" : "these are all"} gone.` : total === 1 ? "This one is gone." : "These are all gone."}</p>
                      {!u.any && <TellMe q={filters.q ?? ""} user={user} showId={show.id} here={here} />}
                      {goneAll && isOneCard(q) && <SoldLately q={q} className="w-full leading-snug" />}
                    </Panel>
                  )}
                  {q && phase === "live" && page === 1 && <CopiesLine count={copiesFound(entries, user?.id ?? null)} slug={show.slug} className="mb-4 max-w-xl" />}
                  {(q || filtered) && <SearchMap showId={show.id} slug={show.slug} filters={filters} away={away} word={word} />}
                  {range && <p className="mb-3 text-sm text-muted tabular-nums">Showing {range}{total.toLocaleString("en-US")}</p>}
                  {entries.some((e) => values[e.id]) && <NotThePrice at={phase === "past" ? "the vendor" : undefined} />}
                  {grid}
                  {pager}
                  {page === 1 && <BoxLines found={digs} base={base} className="mt-6" />}
                </>
              )}
              {total > 0 && !goneAll && surnames}
              {!lost && knock}
            </div>
          </section>
        ) : vendors.length === 0 ? !inviting && (
          <EmptyState
            title={phase === "past" ? "No vendors posted a case for this show" : "No vendors have signed up yet"}
            action={phase !== "past" && !show.called_off && <Button href={setUp}>Set up your case</Button>}
          >
            {phase === "past" || show.called_off ? "There’s nothing to browse here." : "Have a table here? Be the first to post your case. Visitors will see it on this page."}
          </EmptyState>
        ) : (
          <>
            <section aria-labelledby="vendors-title">
              <h2 id="vendors-title" className="type-title mb-3 text-xl md:text-2xl">{copy.vendors}</h2>
              <VendorList
                slug={show.slug}
                vendors={vendors.map((v) => ({ id: v.id, name: v.name, booth: v.booth, blurb: v.blurb || v.bio, card_count: casesSay(v, phase === "past"), all_gone: v.card_count > 0, partial: v.partial, floor_count: phase === "past" ? undefined : v.on_floor_count, away: away.get(v.id) }))}
                first={first}
                why={walkTo.length ? "The booths on your walk come first." : "Vendors whose cards you said yes to come first."}
              />
            </section>

            {/* Where every table is one that sells no cards, none are to come. */}
            {(total > 0 || !vendors.every(noCards)) && <section aria-labelledby="cards-title" className="mt-10 md:mt-14">
              <h2 id="cards-title" className="type-title text-xl md:text-2xl">{copy.cards}</h2>
              {total === 0 ? (
                <EmptyState className="mt-4" title="No cards posted yet">Vendors have signed up but haven’t filled their cases. Check back closer to the show.</EmptyState>
              ) : (
                <>
                  <p className="mt-1 mb-4 text-muted">The dollar figure is what a card goes for elsewhere, not the vendor’s price.{phase !== "past" && " You ask for that at the table."}</p>
                  {categories.length > 1 && <ChipRow label="Look by kind" chips={categoryChips.slice(1)} current="" />}
                  <div className="mt-4">{grid}</div>
                  {total > FIRST_CARDS && <Button href={`${base}?all=1`} variant="secondary" size="lg" block className="mt-4">See all {total.toLocaleString("en-US")} cards</Button>}
                </>
              )}
            </section>}
          </>
        )}

        {!isOrganizer && <Report kind="show" id={show.id} label="Report this show" signInFrom={user ? undefined : base} reported={user ? myOpenReports(user.id, "show").has(show.id) : false} className="mt-4" />}
      </div>
    </>
  );
}

export default withWord(ShowPage);

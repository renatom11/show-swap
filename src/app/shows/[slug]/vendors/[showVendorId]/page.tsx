import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EmptyTable } from "@/components/away/EmptyTable";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { CardTile } from "@/components/CardTile";
import { CasePhotos, type PhotoCard } from "@/components/casephoto/CasePhotos";
import { DisplayCase } from "@/components/DisplayCase";
import { FindBooth } from "@/components/floormap/FindBooth";
import { HOW_TO_WALK, wayHref } from "@/components/floormap/way";
import { plural } from "@/components/format";
import { CallTag } from "@/components/last-call/CallTag";
import { LotStrip } from "@/components/lots/LotStrip";
import { ROUTES } from "@/components/routes";
import { PhasePill } from "@/components/ShowCard";
import { TalkPanel } from "@/components/table/TalkPanel";
import { TasteTalk } from "@/components/taste/TasteTalk";
import { tasteFor } from "@/app/_lib/taste";
import { Button, EmptyState } from "@/components/ui";
import { Instead } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { SayAloud } from "@/components/aloud";
import { cardSearchText } from "@/lib/db/text";
import { lookIn } from "@/lib/search/look";
import { getCurrentUser } from "@/lib/auth";
import { readChannel } from "@/lib/channel";
import { VALUE_SORTS, awayFor, calledIds, casesSay, caseLots, lotTags, type LotTag, canWarmUp, tasteAtBooth, getOverlap, getShowMap, getVendorCase, caseValues, sortByValue, type MarketValues, type ValueSort } from "@/lib/data";
import { cardTitle, formatDateRange, showPhase } from "@/lib/format";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { casePhotos, mySpots, slabsToGuess } from "@/lib/data";
import { cardsShown } from "@/lib/tables/hall";
import { NO_CARDS_TABLE, noCards } from "@/lib/tables/none";
import type { CardLocation, CaseEntry } from "@/lib/types";
import { one } from "../../../../_lib/form";
import { sweepBreaksLater } from "../../../../_lib/away";
import { LineHere } from "@/components/line/LineHere";
import { buyingOf, digTableAt, lineAt, myHolds, type MyHold } from "@/lib/data";
import { saysWords, sortWords } from "@/lib/dig/boxes";
import { WHEN_WORDS, buyingWords, isBuying } from "@/lib/sell/kinds";
import { BlockPerson, Report } from "@/components/Report";
import { cx } from "@/components/cx";
import { SameName } from "@/components/SameName";
import { RestToday } from "@/components/FirstFrom";
import { noNewWords } from "@/lib/strangers";
import { hasBlocked, isNewTo, mySaid, nameTwins, otherWay } from "@/lib/data";
import { FromPost } from "@/components/post/FromPost";
import { withWord } from "@/components/word/with-word";
import { linkPreview } from "../../../../_lib/preview";
import { boothIndex, matchBooths } from "@/lib/floormap";
import { isOwn } from "@/lib/pricing/types";
import { pictureAlt, postNews } from "@/lib/data";
import { refreshPricesLater } from "../../../../_lib/prices";
import { LOST, LOST_ALSO, hallHelp } from "../../help/words";
import { ChipRow } from "../../../_components/Chips";

type Props = {
  params: Promise<{ slug: string; showVendorId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Cards on one page. A dealer's whole stock can be thousands. */
const PAGE_SIZE = 24;
/** From here on a case has a search of its own. */
const SEARCH_FROM = 40;

// The title and the page both need it: once for the two.
const load = cache((slug: string, showVendorId: string) => {
  if (!/^\d{1,15}$/.test(showVendorId)) return null;
  const found = getVendorCase(Number(showVendorId));
  return found && found.show.slug === slug ? found : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, showVendorId } = await params;
  const found = load(slug, showVendorId);
  if (!found) return { title: "Vendor not found" };
  const { vendor, show } = found;
  const title = `${vendor.name}${vendor.booth ? `, booth ${vendor.booth}` : ""} at ${show.name}`;
  const n = casesSay(vendor, showPhase(show) === "past"), has = !n && noCards(vendor) ? `${vendor.name} at` : `${plural(n, "card")}${vendor.partial ? " shown" : ""} in ${vendor.name}’s case at`;
  const description = `${show.called_off ? "This show is called off. " : ""}${has} ${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}. ${vendor.blurb || vendor.bio}`.trim();
  return { title, description, ...(await linkPreview("case", vendor.id, { title, description, url: `/shows/${show.slug}/vendors/${vendor.id}`, alt: pictureAlt("case", { title: vendor.name, booth: vendor.booth, show: show.name, off: show.called_off !== "" }) })) };
}

/** "About you" of the vendor's account, under the line for this show. */
const ABOUT = "mt-1 max-w-2xl text-sm whitespace-pre-line text-muted wrap-anywhere", ABOUT_SHORT = 160;

function Tiles({ entries, base, values, called, lots, holds }: { holds: ReadonlyMap<number, MyHold>; entries: CaseEntry[]; base: string; values: MarketValues; called: ReadonlySet<number>; lots: ReadonlyMap<number, LotTag> }) {
  // Several tables, and the vendor has said for some of the cards which one: then it stands on each.
  const tables = entries.some((e) => e.at_table);
  return (
    <ul className="card-grid">
      {entries.map((e) => (
        <li key={e.show_card_id} className="flex min-w-0">
          <CardTile card={e} value={values[e.id]} status={e.status} mine={holds.get(e.show_card_id)} booth={tables && e.location !== "off_site" ? e.booth : undefined} href={`${base}/cards/${e.show_card_id}`} className="flex-1" called={called.has(e.show_card_id)} lot={lots.has(e.show_card_id) ? { size: lots.get(e.show_card_id)!.size } : undefined} />
        </li>
      ))}
    </ul>
  );
}

/** "What they buy, boxes to dig through and where the booth is". */
const sentence = (parts: (string | false | null | undefined)[]) => {
  const said = parts.filter(Boolean).join(", ").replace(/, ([^,]+)$/, " and $1");
  return said[0].toUpperCase() + said.slice(1);
};

async function VendorCasePage({ params, searchParams }: Props) {
  const { slug, showVendorId } = await params;
  const found = load(slug, showVendorId);
  if (!found) notFound();
  const { vendor, show } = found;
  const base = `/shows/${show.slug}`;
  const sp = await searchParams;
  const sortParam = one(sp.sort);
  const sort = (VALUE_SORTS as readonly string[]).includes(sortParam) ? (sortParam as ValueSort) : undefined;
  const values = caseValues(vendor.id, found.entries.map((e) => ({ card_id: e.id })));
  const entries = sort ? sortByValue(found.entries, (e) => e.id, values, sort) : found.entries;
  const here = `${base}/vendors/${vendor.id}`;
  const q = found.entries.length < SEARCH_FROM ? "" : one(sp.q).trim().slice(0, 100), look = q ? lookIn(entries, cardSearchText, q, one(sp.exact) !== "1") : null, hits = look && new Set(look.found);
  const phase = showPhase(show);
  const user = await getCurrentUser();
  const mine = user?.id === vendor.user_id, holds = myHolds(phase === "past" || !user ? null : user.id);
  const runs = Boolean(user) && user!.id === show.organizer_id, toldToo = Boolean(user) && !runs && show.organizer_id !== vendor.user_id;

  const twins = nameTwins(show.id, vendor);

  // They came by the link in the vendor's post.
  const news = postNews(one(sp.post), vendor.id);
  const map = getShowMap(show.id);
  const onMap = map ? matchBooths(vendor.booth, boothIndex(map.booths.map((b) => b.label)))[0] : undefined;

  const readAt = new Date();
  const digs = phase === "past" ? null : digTableAt(show.id, vendor.id);
  const buying = phase === "past" ? null : buyingOf(vendor.user_id, show, readAt);
  const away = awayFor(user?.id ?? null, show.id, vendor.id, readAt);
  if (phase === "live") sweepBreaksLater(show.id);

  const overlap = user && !mine && phase !== "past" ? getOverlap(user.id, vendor.id) : null;
  // No list to match with: what they said in the warm-up, or the way there.
  const listless = !mine && canWarmUp(show) && (!overlap || (!overlap.known && !overlap.sharing));
  const taste = listless ? await tasteFor(user?.id ?? null) : [];

  // They sell no cards, and nothing here says that some are to come.
  const none = noCards(vendor);
  const gone = entries.filter((e) => e.status === "sold" || e.status === "traded");
  const open = entries.filter((e) => e.status !== "sold" && e.status !== "traded");
  const at = (location: CardLocation) => open.filter((e) => e.location === location && (!hits || hits.has(e))), left = hits ? gone.filter((e) => hits.has(e)) : gone;
  const boothText = vendor.booth ? `booth ${vendor.booth}` : "the booth";
  const future = phase === "upcoming", past = phase === "past";
  const shut = vendor.quiet && !mine && (!user || isNewTo(user.id, vendor.user_id)) ? noNewWords(vendor.booth, open.length || past ? otherWay(show) : "see", future) : null;
  const groups: Array<{ location: CardLocation; title: string; says: string; booth?: string; entries: CaseEntry[] }> = [
    {
      location: "on_floor",
      title: "At the table",
      says: past ? `It was in the case at ${boothText}.` : future ? `Going in the case at ${boothText}.` : `In the case at ${boothText}. Walk up and look.`,
      booth: vendor.booth,
      entries: at("on_floor"),
    },
    {
      location: "behind_case",
      title: past ? "Behind the case" : "Behind the case (ask to see it)",
      says: past ? "It was at the show, but not on display." : future ? "Coming to the show, but not on display. Ask and they’ll pull it." : "At the show, but not on display. Ask and they’ll pull it.",
      booth: vendor.booth,
      entries: at("behind_case"),
    },
    {
      location: "off_site",
      title: "Not at the show",
      says: past ? "It did not come to the show." : `Not coming to the show, but available. ${shut ? "Ask for it to be brought." : "Message the vendor to set something up."}`,
      entries: at("off_site"),
    },
  ];
  // The pages run through the groups in this order, the cards that are gone last.
  const inOrder = [...groups.flatMap((g) => g.entries), ...left];
  const pages = Math.max(1, Math.ceil(inOrder.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(one(sp.page))) || 1));
  const onPage = inOrder.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const turned = new Set(onPage.map((e) => e.show_card_id));
  const part = (list: CaseEntry[]) => (pages > 1 ? list.filter((e) => turned.has(e.show_card_id)) : list);
  // Nobody can look at these at the table, so they are one tap away. Not where the case is only that, or the show is over.
  const home = groups[2].entries, folds = phase !== "past" && !hits, put = (l: CardLocation) => folds && l === "off_site";
  const putAway = [...(folds ? part(home) : []), ...part(left)];
  // Check the sources for these cards after the page has gone out. Values that are still fresh are skipped.
  refreshPricesLater(onPage.map((e) => e.id));
  const pageHref = (n: number) => `${here}${q || sort || n > 1 ? `?${new URLSearchParams({ ...(q && { q }), ...(q && one(sp.exact) === "1" && { exact: "1" }), ...(sort && { sort }), ...(n > 1 && { page: String(n) }) })}` : ""}#cards`;
  const sortHref = (s: string) => (q || s ? `${here}?${new URLSearchParams({ ...(q && { q }), ...(s && { sort: s }) })}` : here);
  const pcCount = open.filter((e) => e.intent === "pc").length;
  const called = calledIds(show);
  const lots = phase === "past" ? [] : caseLots(vendor.id);
  const lotOf = lotTags(lots.length ? onPage.map((e) => e.show_card_id) : []);
  // Named, never counted.
  const invited = open.filter((e) => called.has(e.show_card_id)).slice(0, 3);
  const photos = casePhotos(show, vendor, readAt), dotted = new Set(photos.flatMap((p) => p.dots.map((d) => d.show_card_id)));
  const inPhoto = Object.fromEntries(found.entries.filter((e) => dotted.has(e.show_card_id)).map((e): [number, PhotoCard] => [e.show_card_id, { name: e.name, set: cardSetLine(e), grade: cardGradeLine(e), status: e.status, value: values[e.id] }]));
  const line = lineAt(user?.id ?? null, show, vendor, readAt, away !== null), inSight = line.used || line.mine !== null;
  const lineHere = (line.can || line.ended || inSight) && <LineHere who={user?.id ?? null} slug={show.slug} table={vendor.id} vendor={vendor.name} here={line} cards={(overlap?.here ?? []).flatMap((c) => (c.show_card_id ? { id: c.show_card_id, title: cardTitle(c) } : [])).slice(0, 4)} signIn={`${ROUTES.signIn}?next=${encodeURIComponent(here)}`} />;
  const guess = away ? 0 : slabsToGuess(show, vendor, readAt);
  // Read again: what is not on the list of sites any more is not shown.
  const channel = readChannel(vendor.channel ?? "");
  const messageHref = `/inbox/new?vendor=${vendor.user_id}&show=${show.id}`;

  return (
    <div className="page">
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
          <span aria-hidden="true" className="mr-1.5">←</span>{show.name}
        </Link>
        <PhasePill phase={phase} off={show.called_off} />
        <span className="text-sm text-muted max-md:hidden">{formatDateRange(show.starts_on, show.ends_on)}</span>
      </p>

      {news && <FromPost news={news} entries={found.entries} values={values} base={base} phase={phase} booth={vendor.booth} vendorName={vendor.name} wayHref={onMap ? `${base}/map?booth=${encodeURIComponent(onMap)}` : null} />}
      {away && !mine && (
        <EmptyTable
          id="away" className="mb-5 rounded-xl" showId={show.id} vendorName={vendor.name} away={away} now={readAt.getTime()} reminded={user ? away.reminded : null} mine={away.mine} arrive
          signInHref={`${ROUTES.signIn}?next=${encodeURIComponent(here)}`}
        />
      )}
      <header className="mb-6 flex flex-col gap-5 md:mb-8 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4 max-md:flex-wrap">
          <BoothTag booth={vendor.booth} size="lg" />
          <div className="words-beside">
            <h1 className="type-display text-heading wrap-break-word md:text-4xl">{vendor.name}</h1>
            {mine && <AwayTag away={away} className="mt-2 text-sm!" />}
            {(vendor.blurb || vendor.bio) && <p className="mt-2 max-w-2xl text-muted md:text-lg">{vendor.blurb || vendor.bio}</p>}
            {/* "About you" says that it shows here: also on a phone, where a long one has its rest under one tap. */}
            {vendor.blurb && vendor.bio && vendor.bio !== vendor.blurb && (vendor.bio.length <= ABOUT_SHORT ? <p className={ABOUT}>{vendor.bio}</p> : (
              <details className="group">
                <summary className="list-none [&::-webkit-details-marker]:hidden"><span className={cx(ABOUT, "line-clamp-3 group-open:line-clamp-none")}>{vendor.bio}</span><span className="flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4 group-open:hidden">Read all of it</span></summary>
              </details>
            ))}
            {channel && <p><a href={channel.href} target="_blank" rel="nofollow noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4" data-channel>Also on {channel.site}</a></p>}
            <p className="mt-3 text-sm font-bold tabular-nums">
              {none && !open.length ? NO_CARDS_TABLE : cardsShown(open.length, vendor.partial)}
              {pcCount > 0 && <span className="font-semibold text-pc-fg"> · {pcCount.toLocaleString("en-US")} personal collection (not for sale, ask to see)</span>}
              {gone.length > 0 && <span className="font-semibold text-muted"> · {gone.length.toLocaleString("en-US")} sold or traded</span>}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          {mine ? (
            <Button href={`/my-shows/${show.slug}`} size="lg">{none ? "Manage your table" : "Manage your case"}</Button>
          ) : (
            shut ? <p className="max-w-md font-semibold wrap-anywhere" data-no-new>{shut}</p> : <Button href={messageHref} variant="secondary" className="w-full md:w-auto">Message vendor</Button>
          )}
        </div>
      </header>
      {twins.length > 0 && <SameName twins={twins} base={base} ask={runs || toldToo === false ? undefined : (t) => (t.user_id === user?.id ? vendor.id : 0)} className="-mt-2 mb-4" />}
      {inSight && lineHere}
      {!mine && phase !== "past" && (onMap || (lineHere && !inSight)) && (
        <div className="-mt-3 mb-4 flex flex-wrap items-start gap-x-6 leading-snug" data-get-there>
          {onMap && <Link href={wayHref(show.slug, onMap)} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{HOW_TO_WALK}</Link>}
          {!inSight && lineHere}
        </div>
      )}
      {guess > 0 && (
        <p className="-mt-2 mb-5 leading-snug" data-guess-here>
          {guess === 1 ? "One slab on the table has a note over its label." : `${guess} slabs on the table have a note over the label.`}{" "}
          <Link href={mine ? `/my-shows/${show.slug}/guess` : `${base}/guess/${vendor.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{mine ? "The code for visitors" : "Guess the grade"}</Link>
        </p>
      )}
      {!q && photos.length > 0 && (
        <CasePhotos
          photos={photos} cards={inPhoto} asked={user && !mine ? mySpots(user.id, vendor.id) : []} base={base} vendor={vendor.name}
          signIn={user ? undefined : `${ROUTES.signUp}?next=${encodeURIComponent(here)}`} mine={mine ? `/my-shows/${show.slug}/photo` : undefined}
        />
      )}
      {!q && !mine && !none && phase !== "past" && (listless
        ? <TasteTalk base={base} here={here} cards={tasteAtBooth(taste, show.id, vendor.id, user?.id ?? null)} played={taste.some((a) => a.liked)} signedIn={Boolean(user)} vendorName={vendor.name} />
        : <TalkPanel overlap={overlap} here={here} vendorName={vendor.name} />)}
      {!q && invited.length > 0 && (
        <p className="mb-4 leading-relaxed wrap-anywhere"><CallTag className="mr-1.5 text-sm!" /> {invited.map((e, i) => <span key={e.show_card_id}>{i > 0 && ", "}<Link href={`${base}/cards/${e.show_card_id}`} className="font-bold underline decoration-2 underline-offset-4">{e.name}</Link></span>)}</p>
      )}
      {/* The cards come first. What else there is stands under one line, open where there are no cards. */}
      {!q && (buying || digs || onMap) && (
        <details open={entries.length === 0 || undefined} className="group mb-6 max-w-3xl" data-table-more>
          <summary className="flex min-h-12 list-none items-center justify-between gap-3 rounded-xl border border-line-strong bg-surface px-4 py-2 leading-snug font-bold [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">{sentence([buying && (buying.full ? "not buying today" : "what they buy"), digs && "boxes to dig through", onMap && "where the booth is"])}</span>
            <span aria-hidden="true" className="text-xl leading-none group-open:rotate-180">⌄</span>
          </summary>
          <div className="space-y-4 pt-4">
            {buying && (
              <section aria-label="What they buy" className="mb-6 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3" data-buying>
                <p className="leading-snug wrap-anywhere"><b>{buying.full ? "Not buying today." : "Buying:"}</b>{!buying.full && ` ${buyingWords(buying.says)}.${buying.says.when === "any" ? "" : ` ${WHEN_WORDS[buying.says.when]}.`}`}</p>
                {!buying.full && buying.says.line && <p className="mt-1 leading-snug wrap-anywhere">“{buying.says.line}”</p>}
                {(mine || (!buying.full && isBuying(buying.says))) && <Link href={mine ? `/my-shows/${show.slug}/buy#buying` : `${base}/sell`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{mine ? "Change it" : "Have cards to sell? See your tables"}</Link>}
              </section>
            )}
            {digs && (
              <section aria-label="Boxes to dig through" className="mb-6 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3" data-digs>
                <ul className="space-y-1">{digs.boxes.map((b) => <li key={b.key} className="leading-snug wrap-anywhere"><b>{b.name || (b.kind === "binder" ? "A binder" : "A box")} to dig through:</b> {saysWords(b.says, 8)}, {sortWords(b)}.</li>)}</ul>
                <Link href={mine ? `/my-shows/${show.slug}/boxes#nobody-lists` : `${base}/dig/${vendor.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{mine ? "Change it" : "Dig with my missing numbers"}</Link>
              </section>
            )}
            <FindBooth map={map} booth={vendor.booth} slug={show.slug} wide />
          </div>
        </details>
      )}

      {entries.length === 0 ? !none && (
        <EmptyState
          title={mine ? "Your case is empty" : "This case is empty"}
          action={mine ? <Button href={`/my-shows/${show.slug}`}>Add cards</Button> : shut ? undefined : <Button href={messageHref} variant="secondary">Message vendor</Button>}
        >
          {mine
            ? "Add cards from your collection and visitors will see them here."
            : `${vendor.name} has signed up but hasn’t posted any cards yet.${shut ? "" : " You can still ask what they’re bringing."}`}
        </EmptyState>
      ) : (
        <div id="cards" className="scroll-mt-4 space-y-6 md:space-y-8">
          <div>
            {found.entries.length >= SEARCH_FROM && (
              <div className="mb-4 max-w-2xl" data-search-case>
                <SearchForm key={q} action={here} label="Search this case" placeholder="Card or player" defaultValue={q} hidden={sort && { sort }} />
                {look && (
                  <>
                    <p id="in-case" className="mt-3 flex flex-wrap items-center gap-x-4 leading-snug"><b className="min-w-0 text-lg wrap-anywhere">{look.found.length ? plural(look.found.length, "card") : "No card"} for “{look.meant || q}” in this case</b><Link href={`${here}#cards`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See the whole case</Link></p>
                    <SayAloud at="in-case" text={`${look.found.length ? plural(look.found.length, "card") : "No card"} for “${look.meant || q}” in this case.`} />
                    {look.meant && <Instead q={q} meant={look.meant} back={`${here}?${new URLSearchParams({ q, exact: "1", ...(sort && { sort }) })}`} />}
                    {!look.found.length && <Link href={`${base}?q=${encodeURIComponent(q)}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Look at every table</Link>}
                  </>
                )}
              </div>
            )}
            {(!look || look.found.length > 1) && <ChipRow
              label="Sort"
              current={sort ?? ""}
              chips={[
                { key: "", label: "A to Z", href: sortHref("") },
                { key: "high", label: "Value: high to low", href: sortHref("high") },
                { key: "low", label: "Value: low to high", href: sortHref("low") },
              ]}
            />}
            <p className="mt-2 text-sm text-muted">
              {entries.some((e) => isOwn(values[e.id])) ? "The dollar figure is a market value, or a number from the vendor’s own file where it says so. It is" : "The dollar figure is a market value,"} not {vendor.name}’s price{past ? "." : `: ask at ${boothText}.`}
            </p>
          </div>
          {page === 1 && !q && lots.length > 0 && (
            <DisplayCase title={lots.length === 1 ? "One lot, sold together" : "Lots, each sold together"} booth={vendor.booth}>
              <p className="mb-3 font-semibold text-on-felt">{mine ? "Tap a lot to sell it, change it or break it up." : "Want only some of the cards? ShowSwap finds people here for the rest."}</p>
              <ul className="grid gap-3 md:grid-cols-2">{lots.map((l) => <li key={l.id} className="min-w-0"><LotStrip lot={l} slug={show.slug} /></li>)}</ul>
            </DisplayCase>
          )}
          {groups.filter((g) => part(g.entries).length > 0 && !put(g.location)).map((g) => (
            <DisplayCase key={g.location} title={g.title} booth={g.booth} aside={<span className="font-bold tabular-nums">{plural(g.entries.length, "card")}</span>}>
              <p className="mb-3 font-semibold text-on-felt">{g.says}</p>
              <Tiles holds={holds} called={called} lots={lotOf} entries={part(g.entries)} base={base} values={values} />
            </DisplayCase>
          ))}
          {!q && open.length === 0 && !none && (
            <EmptyState title="Everything in this case is gone">Every card {vendor.name} posted has been sold or traded.</EmptyState>
          )}
          {putAway.length > 0 && (
            <details className="group" data-not-here open={putAway.length === onPage.length || undefined}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl border border-line-strong bg-surface px-4 py-2 leading-snug font-bold [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">{sentence([folds && part(home).length > 0 && `${plural(part(home).length, "card")} not at the show`, part(left).length > 0 && `${part(left).length} sold or traded`])}</span>
                <span aria-hidden="true" className="text-xl leading-none group-open:rotate-180">⌄</span>
              </summary>
              <div className="space-y-6 pt-4">
                {folds && part(home).length > 0 && <section><p className="mb-3 text-muted">{groups[2].says}</p><Tiles holds={holds} called={called} lots={lotOf} entries={part(home)} base={base} values={values} /></section>}
                {part(left).length > 0 && (
                  <section aria-labelledby="gone-title">
                    <h2 id="gone-title" className="type-title text-lg">Sold or traded</h2>
                    <p className="mt-1 mb-3 text-sm text-muted">These left the case during the show.</p>
                    <Tiles holds={holds} called={called} lots={lotOf} entries={part(left)} base={base} values={values} />
                  </section>
                )}
              </div>
            </details>
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
              {page > 1 ? <Button href={pageHref(page - 1)} variant="secondary">Previous</Button> : <span />}
              <span className="text-sm font-bold tabular-nums">Page {page} of {pages}</span>
              {page < pages ? <Button href={pageHref(page + 1)} variant="secondary">Next</Button> : <span />}
            </nav>
          )}
        </div>
      )}
      {!mine && (
        <div className="mt-10 flex flex-wrap items-start gap-x-6 border-t border-line pt-2">
          {runs && phase !== "past" && <Link href={`${base}/edit/tables?table=${vendor.id}`} className="flex min-h-11 w-fit items-center text-sm font-bold underline underline-offset-4">You run this show: change this table</Link>}
          <Link href={`${base}/help`} className="flex min-h-11 w-fit items-center text-sm text-muted underline underline-offset-4">{LOST}{phase !== "past" && ` ${LOST_ALSO}`}</Link>
          <Report kind="vendor" id={vendor.id} label={none ? "Report this table" : "Report this case or profile"} organizer={toldToo} signInFrom={user ? undefined : here} reported={user ? mySaid(user.id, "vendor", vendor.id) : null} />
          {photos.map((p, i) => <Report key={p.id} kind="case_photo" id={p.id} organizer={toldToo} label={photos.length > 1 ? `Report photo ${i + 1}` : "Report the photo"} signInFrom={user ? undefined : here} reported={user ? mySaid(user.id, "case_photo", p.id) : null} />)}
          {user && <BlockPerson id={vendor.user_id} name={vendor.name} blocked={hasBlocked(user.id, vendor.user_id)} hall={hallHelp(show)} />}
          {user && hasBlocked(user.id, vendor.user_id) && <RestToday userId={user.id} className="py-2" />}
        </div>
      )}
    </div>
  );
}

export default withWord(VendorCasePage);

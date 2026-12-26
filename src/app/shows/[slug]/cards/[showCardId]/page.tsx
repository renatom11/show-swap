import { alsoSays } from "@/lib/same-day";
import type { Metadata } from "next";
import { askAt, cardTable, tablesOf } from "@/lib/booths";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { one } from "@/app/_lib/form";
import { parseId } from "@/app/reservations/_lib/forms";
import { ASKED, LocationDot, StatusBadge } from "@/components/badges";
import { CardFace } from "@/components/CardFace";
import { Crop } from "@/components/casephoto/Crop";
import { Across } from "@/components/across/Across";
import { CopiesLine } from "@/components/best/CopiesLine";
import { BoughtOnTop, UnlessBought } from "@/components/told/OnCard";
import { Told } from "@/components/told/Told";
import { PhotoLink } from "@/components/PhotoLink";
import { CardTile } from "@/components/CardTile";
import { CardWords } from "@/components/CardWords";
import { CertNumber } from "@/components/CertNumber";
import { cx } from "@/components/cx";
import { HoldSeen } from "@/components/pocket/Seen";
import { offlineEnabled } from "@/lib/pocket/worker";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { CallTag } from "@/components/last-call/CallTag";
import { LookBeacon } from "@/components/last-call/LookBeacon";
import { MarketQuotes } from "@/components/MarketQuotes";
import { TryPriceAgain } from "@/components/TryPriceAgain";
import { MarketValue, notThePrice } from "@/components/MarketValue";
import { figureIsFor } from "@/lib/search/worth";
import { GET_IT_BY_TRADES } from "@/lib/trade-up/words";
import { Badge, Button, EmptyState, type BadgeTone } from "@/components/ui";
import { Say, SayLink } from "@/components/say/Say";
import { VendorCard } from "@/components/VendorCard";
import { WalkButton } from "@/components/walk/WalkButton";
import { emptyWords, isNotToday } from "@/lib/away";
import { LotPanel } from "@/components/lots/LotPanel";
import { Report } from "@/components/Report";
import { OnTrail } from "@/components/trail/OnTrail";
import { Passport } from "@/components/passport/Passport";
import { SecondEyes } from "@/components/eyes/SecondEyes";
import { FindBooth } from "@/components/floormap/FindBooth";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { refreshPricesLater } from "@/app/_lib/prices";
import { alsoListed, askedEnough, breakAt, buyerPlace, calledIds, cardMarket, copiesOf, copiesShown, copyCount, eyesOnCard, getCase, getCaseEntry, getMyOpenReservation, myEndedHold, myHolds, publicPassport, getStories, myOpenReports, getShowBySlug, getShowMap, getVendor, helpsAt, inCasePhoto, listThreads, lotTag, marketValues, onTrail, openToTrade, outOfCaseNow, walkOverview, whereLent } from "@/lib/data";
import { linkPreview } from "@/app/_lib/preview";
import { pictureAlt } from "@/lib/data";
import { cardTitle, nowIso, showPhase, type ShowPhase } from "@/lib/format";
import { waysFrom } from "@/lib/route/say";
import { newHere, sayCard } from "@/lib/say/card";
import { namesPrice } from "@/lib/sell/kinds";
import { askedOf, copyOf } from "@/lib/told/from";
import { addedBy, boughtCards, boughtTaps, heldForMe, tickedBy, wantsMet, type CopiesShown } from "@/lib/data";
import { INTENT_LABEL, type CaseEntry, type Intent } from "@/lib/types";
import { ProposeTradePanel } from "@/app/trades/_components/ProposeTradePanel";
import { BringIt } from "./_components/BringIt";
import { CardActions } from "./_components/CardActions";
import { showIsOver } from "./show-over";

const load = cache((slug: string, showCardId: string) => {
  const id = parseId(showCardId);
  const show = getShowBySlug(slug);
  const entry = id === null ? null : getCaseEntry(id);
  return show && entry && entry.show_id === show.id ? { show, entry } : null;
});
/** Its vendor has taken it out of the case, and may put it back: then it is at this address again. Which card it is stays unsaid. */
const loadOut = cache((slug: string, showCardId: string) => {
  const id = parseId(showCardId), show = getShowBySlug(slug), out = id !== null && show && showPhase(show) !== "past" ? outOfCaseNow(show.id, id) : null;
  const vendor = out && getVendor(out.show_vendor_id);
  return show && vendor ? { show, vendor } : null;
});

export async function generateMetadata({ params }: PageProps<"/shows/[slug]/cards/[showCardId]">): Promise<Metadata> {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  if (!found) return loadOut(slug, showCardId) ? { title: "Not in the case right now", robots: { index: false } } : { title: "Card not found" };
  const { entry, show } = found;
  const title = `${cardTitle(entry)} at ${show.name}`;
  const description = `${show.called_off ? "This show is called off. " : ""}${entry.vendor_name}${entry.booth && !tablesOf(entry.booth).length ? `, booth ${entry.booth}` : ""}. ${locationText(entry, showPhase(show))}.`;
  const alt = pictureAlt("card", { title: cardTitle(entry), booth: entry.booth, show: show.name, off: show.called_off !== "" });
  return { title, description, ...(await linkPreview("card", entry.show_card_id, { title, description, url: `/shows/${show.slug}/cards/${entry.show_card_id}`, alt })) };
}

function locationText({ location, booth: written }: CaseEntry, phase: ShowPhase, back?: string): string {
  // Several tables, and the vendor has not said which: "E01, E02 or E03, ask there" is the whole answer.
  const booth = cardTable(written);
  if (booth !== written && phase !== "past" && location !== "off_site" && !back) return `${phase === "upcoming" ? "Will be " : ""}${location === "on_floor" ? "at the table, booth" : "behind the case at booth"} ${booth}`.replace(/^[ab]/, (c) => c.toUpperCase());
  const at = booth ? `${location === "on_floor" ? ", booth" : " at booth"} ${booth}` : "";
  // Nobody can walk up to a table that is not there yet, or no longer.
  if (phase === "past") return location === "on_floor" ? `It was at the table${at}` : location === "behind_case" ? `It was behind the case${at}` : "It was not at the show";
  if (phase === "upcoming" && location === "on_floor") return `Will be at the table${at}`;
  if (phase === "upcoming" && location === "behind_case") return `Will be behind the case${at}: ask the vendor to see it`;
  if (back && isNotToday({ about: back }) && location !== "off_site") return `${booth ? `Booth ${booth}. ` : ""}${emptyWords(back)}`;
  if (back && location !== "off_site") return `${location === "on_floor" ? "At the table" : "Behind the case"}${at}. The vendor is back about ${back}`;
  if (location === "on_floor") return `At the table${at}: walk up and take a look`;
  if (location === "behind_case") return `Behind the case${at}: ask the vendor to see it`;
  return "Not at the show: available by arrangement";
}

/** For the vendor and whoever helps them: the number, and what everybody else reads. */
const ownCopies = ({ quantity, lent }: CaseEntry, shown?: CopiesShown) => (quantity < 2 || lent ? "" : `${quantity}. ${!shown ? "Visitors read nothing about it" : `Visitors read “${shown.n ?? "More than one"}”`}`);

/** What the shared screen shows of a card. Only what its page says anyway. */
const acrossCard = ({ name, category, set_name, card_number, year, variant, condition, grader, grade, image_url, intent }: CaseEntry) => ({ name, category, set_name, card_number, year, variant, condition, grader, grade, image_url, intent });

/** What to do about it. Never a price: that is named at the booth. */
function intentText({ intent, booth, show_card_id, lent }: CaseEntry, tradeable: boolean): ReactNode {
  const at = tablesOf(booth).length ? "at the table" : booth ? `at booth ${booth}` : "at the booth";
  switch (intent) {
    case "for_sale": return `Ask the vendor for their price ${at}`;
    case "for_trade": if (lent) return `For trade, not for cash: talk about it ${at}`; return "The vendor wants a trade, not cash: bring something to offer";
    case "sale_or_trade": return <>Ask for their price {at}, or {tradeable ? <Link href={`/trades/new?card=${show_card_id}`} prefetch={false} className="font-bold underline decoration-2 underline-offset-4">offer a trade</Link> : "offer a trade"}</>;
    case "pc": return "Not for sale, but the vendor is happy to show it";
  }
}
const INTENT_TONE: Record<Intent, BadgeTone> = { for_sale: "sale", for_trade: "trade", sale_or_trade: "both", pc: "pc" };

async function CardPage({ params, searchParams }: PageProps<"/shows/[slug]/cards/[showCardId]">) {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  const user = await getCurrentUser();
  if (!found) {
    const out = loadOut(slug, showCardId);
    if (!out) notFound();
    const { show, vendor } = out, own = user?.id === vendor.user_id;
    return (
      <div className="page" data-out>
        <h1 className="sr-only">Not in the case right now</h1>
        <EmptyState
          title={own ? "You took this card out of your case" : `This card is not in ${vendor.name}’s case right now`}
          action={own ? <Button href={`/my-shows/${show.slug}`}>Go to My case</Button> : <Button href={`/shows/${show.slug}/vendors/${vendor.id}`} className="wrap-anywhere">See {vendor.name}’s case</Button>}
        >
          {own ? "Put it back, and this page opens for visitors again. Whoever had it on their walk has it there again."
            : "They have taken it out. If they put it back, it is on this page again, and on your walk if you had it there. Ask them before you go over for it."}
        </EmptyState>
        <AutoRefresh everyMs={60_000} />
      </div>
    );
  }
  const { show, entry } = found;
  const vendor = getVendor(entry.show_vendor_id);
  const also = alsoListed([entry]).get(entry.show_card_id);
  const gone = entry.status === "sold" || entry.status === "traded";
  const grade = cardGradeLine(entry);
  const caseHref = `/shows/${show.slug}/vendors/${entry.show_vendor_id}`;
  const others = getCase(entry.show_vendor_id)
    .filter((e) => e.show_card_id !== entry.show_card_id && e.status !== "sold" && e.status !== "traded")
    .slice(0, 5);
  // Every quote for this card, and one bulk read for the tiles under it.
  const market = cardMarket(entry);
  const values = marketValues([entry.id, ...others.map((e) => e.id)]);
  // Check the sources after the page has gone out. Values that are still fresh are skipped.
  refreshPricesLater([entry.id, ...others.map((e) => e.id)]);
  // A card at its first show has no story to tell yet.
  const passport = publicPassport(entry.id, undefined, entry.lent > 0);
  const travelled = passport && (passport.shows > 1 || passport.moves > 0) ? passport : null;
  const called = calledIds(show), holds = myHolds(user?.id ?? null);
  // A card in a lot is neither held nor traded on its own: one panel says so instead.
  const lot = gone || showIsOver(show) ? null : lotTag(entry.show_card_id);
  // The one big button on the first screen: it goes to the form further down.
  const held = user ? getMyOpenReservation(user.id, entry.show_card_id) : null;
  const ended = user && !held && user.id !== entry.vendor_id ? myEndedHold(user.id, entry.show_card_id) : null;
  const spot = gone ? null : inCasePhoto(show, entry.show_vendor_id, [entry.show_card_id]);
  const canAct = !gone && !showIsOver(show);
  const phase = showPhase(show), live = phase === "live", own = user?.id === entry.vendor_id;
  const enough = user && canAct && !held && !own && entry.intent !== "pc" ? askedEnough(user.id, entry.show_card_id, entry.booth) : "";
  /** Shown for a collector, and that is who reads this. */
  const yours = entry.lent && user && !own ? whereLent(user.id, entry.id) : null;
  const open = live && entry.intent !== "pc" && user?.id !== entry.vendor_id;
  const copies = open ? copiesOf(entry, user?.id ?? null) : null;
  const away = gone || entry.location === "off_site" ? undefined : breakAt(show, entry.show_vendor_id) ?? undefined;
  const askFor = canAct ? buyerPlace(entry) : "";
  const todo = yours ? { label: "How it stands", href: yours.href }
    : user?.id === entry.vendor_id ? { label: "Manage this card", href: "#hold" }
    : lot ? { label: "See the lot it is in", href: "#lot" }
    : entry.location === "off_site" ? { label: "Ask for it to be brought", href: "#bring" }
    : entry.intent === "for_trade" && !entry.lent ? { label: "Offer a trade", href: "#trade" }
    : held ? { label: held.status === "confirmed" ? "See your hold" : "See your request", href: "#hold" }
    : enough ? { label: "Go over and talk", href: "#hold" }
    : ended && canAct ? { label: "See their answer", href: "#hold" }
    : onTrail(entry) ? { label: "Go and see it", href: `/shows/${show.slug}/trail/${entry.show_card_id}` }
    : { label: entry.status === "reserved" ? "Get in line for it" : "Ask them to hold it", href: user ? "#hold" : `/signup?next=${encodeURIComponent(`/shows/${show.slug}/cards/${entry.show_card_id}#hold`)}` };
  // "What do I say?": in sight for somebody who seems new, in the fold about prices for everybody else, never for who stands behind this table.
  const behind = own || Boolean(user && live && helpsAt(user.id, show).includes(entry.show_vendor_id)), coached = canAct && !behind;
  const threads = user && !own && !lot ? listThreads(user.id) : null;
  // A hold starts a conversation: one about this very card is the one they are in the middle of.
  const fresh = coached && newHere(user, Date.parse(nowIso())) && (!user || threads !== null && threads.every((t) => t.show_card_id === entry.show_card_id));
  // After asking for a hold it stands with the last step: going there.
  const atHold = fresh && live && held !== null && entry.location !== "off_site";
  const base = `/shows/${show.slug}`, eyes = gone ? null : eyesOnCard(user?.id ?? null, entry.show_card_id);
  const look = eyes && !eyes.why_not && !(eyes.mine && (eyes.mine.status === "open" || eyes.mine.answers > 0)) ? `${base}/cards/${entry.show_card_id}/eyes` : "";
  // Of a raw card people ask what shape it is in, at the table too: it stands with the message to the vendor.
  const raw = canAct && !entry.grader && !lot && !yours;
  // Whoever is at the table needs none of these, so they share one line.
  const other = [
    canAct && !lot && !entry.lent && openToTrade(entry.intent) && (entry.status === "available" || held?.status === "confirmed") && entry.location !== "off_site" && user?.id !== entry.vendor_id
      && { key: "up", short: "get it by trades", href: `${base}/trade-up?card=${entry.show_card_id}`, title: GET_IT_BY_TRADES, note: "From your cards to this one, one trade at a time" },
    look !== "" && !raw
      && { key: "eyes", short: "have somebody look at it", href: look, title: "Ask for a second pair of eyes", note: "Somebody passing the booth can look at it for you, whether you are at the show or not" },
  ].filter((o) => o !== false && o !== null);
  // Signed out, the button for it leads to an account: once on a page is enough.
  const askedAbove = !user && todo.href.startsWith("/signup");
  const several = gone ? undefined : copiesShown([entry]).get(entry.show_card_id);
  const facts = [
    ["Condition", entry.grader ? entry.condition : ""],
    ["Cert number", entry.grader ? "" : entry.cert_number],
    ["Copies", behind ? ownCopies(entry, several) : several ? several.n ?? "More than one" : ""],
  ].filter(([, value]) => value);
  // They may have bought it a moment ago: then nothing up here asks for its price or a hold.
  const buyer = { who: user?.id ?? 0, slug: show.slug, card: askedOf(entry, entry, lot?.size), taps: user ? boughtTaps(user.id, show.id, entry.show_card_id) : [] }, added = user ? addedBy(user.id, show.id) : undefined;
  /** Of one that they have, another copy can still be held or traded for. */
  const unlessLast = (panel: ReactNode) => (several ? panel : <UnlessBought {...buyer}>{panel}</UnlessBought>);

  return (
    <div className="page">
      {user && offlineEnabled() && <HoldSeen who={user.id} slug={show.slug} at={new Date().getTime()} card={entry.show_card_id} hold={held && { show_card_id: entry.show_card_id, confirmed: held.status === "confirmed", eta: held.eta, ...(held.asked_with && { with: held.asked_with }), ...(held.asks > 1 && { asks: held.asks, copies: held.copies }) }} />}
      <p className="mb-3">
        <Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">
          {show.name}
        </Link>
      </p>
      {/* On a phone the picture stands beside the name, so that where the card is and what to do about it are on the first screen. */}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-5 md:grid md:items-stretch md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:grid-rows-[auto_1fr] md:gap-x-10 md:gap-y-6">
        <div className="felt w-[min(7.5rem,32vw)] shrink-0 self-start rounded-xl border-4 border-line-strong p-2.5 shadow-case md:sticky md:w-auto md:top-20 md:row-span-2 md:px-6 md:py-10">
          <div className={cx("mx-auto max-w-52 md:max-w-80", gone && "opacity-40 grayscale")}><CardFace card={entry} /></div>
          <PhotoLink url={entry.image_url} className="mt-3 text-center text-white" />
        </div>
        <div className="words-beside">
            {entry.status !== "available" && <StatusBadge status={entry.status} mine={held?.status === "confirmed" ? "held" : undefined} className="mb-3 px-3! py-1! text-base! leading-6!" />}
            {held?.status === "pending" && !gone && <UnlessBought {...buyer}><p className="mb-2 font-bold" data-asked>{ASKED}</p></UnlessBought>}
            <h1 className="type-display text-2xl wrap-break-word md:text-5xl">{entry.name}</h1>
            <p className="mt-1.5 text-muted wrap-anywhere md:text-lg">{cardSetLine(entry)}</p>
            {/* A word such as LP is all there is about the shape of a raw card, unless the vendor wrote more. */}
            {grade && (entry.grader ? <p className="font-bold md:text-lg">{grade}</p>
              : <p className="leading-snug wrap-anywhere md:text-lg" data-condition><b>Condition {grade}</b>, given by the {entry.lent ? "owner" : "vendor"}.{!entry.notes.trim() && !own && canAct && <UnlessBought {...buyer}> Ask {entry.lent ? "the vendor" : "them"}: is it damaged?</UnlessBought>}</p>)}
            <MarketValue value={values[entry.id]} layout="block" note={<UnlessBought {...buyer} then="Not the price.">{notThePrice(entry.intent, gone || phase === "past" || entry.location === "off_site" || isNotToday(away) ? "" : askAt(entry.booth))}</UnlessBought>} scope={figureIsFor(entry)} sales={market.links.find((l) => l.source === "ebay")?.url} className="mt-3 md:mt-4" />
        </div>
        <div className="w-full min-w-0 space-y-6 md:w-auto md:col-span-1 md:col-start-2">

          {gone ? (
            <BoughtOnTop {...buyer} added={added}><p className="text-lg font-bold">This card was {entry.status} and is no longer available.</p></BoughtOnTop>
          ) : (
            <ul className="space-y-3 text-lg leading-snug">
              <li className="flex gap-3">
                <LocationDot location={entry.location} className="mt-1 size-4.5" />
                <span className="font-bold">{locationText(entry, showPhase(show), away?.about)}{askFor && <UnlessBought {...buyer}><span className="block font-normal" data-ask-for>{askFor}</span></UnlessBought>}</span>
              </li>
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <BoughtOnTop {...buyer} added={added}>
                  <Badge tone={INTENT_TONE[entry.intent]} className="text-sm!">{INTENT_LABEL[entry.intent]}</Badge>
                  {showPhase(show) !== "past" && <span>{intentText(entry, canAct && !lot && !own && !entry.lent)}</span>}
                  {fresh && !atHold && <SayLink />}
                </BoughtOnTop>
              </li>
              {entry.lent > 0 && <li data-lent>{yours ? <>This is your card. <span className="font-normal">Visitors read “Shown for a collector”.</span></> : own ? <>This card is not yours. <Link href={`${base}/lent`} className="font-bold underline decoration-2 underline-offset-4">Whose it is</Link></> : "Shown for a collector"}</li>}
              {called.has(entry.show_card_id) && <li><CallTag className="text-base! leading-6!" /></li>}
              {also && <li data-also-at>{alsoSays(also)}</li>}
              {entry.status === "reserved" && <UnlessBought {...buyer}><li>The vendor is holding it for {held?.status === "confirmed" ? "you" : "someone"} right now.</li></UnlessBought>}
            </ul>
          )}

          {canAct && entry.location !== "off_site" && <WayFrom entry={entry} from={parseId(one((await searchParams).from))} />}

          {canAct && (
            <UnlessBought {...buyer}><div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-act>
              <Button href={todo.href} size="lg" className="flex-1 basis-48 sm:flex-none">{todo.label}</Button>
              {entry.location !== "off_site" && user?.id !== entry.vendor_id && !yours && !isNotToday(away) && <ToWalk entry={entry} slug={show.slug} userId={user?.id} />}
              {askedAbove && <p className="w-full text-sm text-muted">{entry.status === "reserved" ? "They are holding it for someone else, who may not show up. " : ""}A hold takes a free account, so the vendor knows who is coming. You don’t have to buy the card.</p>}
            </div></UnlessBought>
          )}

          <UnlessBought {...buyer}><CardWords card={entry} at={{ location: entry.location, hold: !own && (held !== null || /(?:#|%23)hold$/.test(todo.href)), own: values[entry.id]?.source === "import" }} /></UnlessBought>

          {/* What the vendor said out loud. Written down on this phone, and never sent here: neither the owner nor a helper has the line. */}
          {entry.intent !== "pc" && !behind && (
            <Told taps={buyer.taps} who={user?.id ?? 0} slug={show.slug} show={{ name: show.name, timezone: show.timezone, ends_on: show.ends_on }} had={user ? boughtCards(user.id, show.id) : undefined} ticked={user ? tickedBy(user.id, show.id) : undefined} added={added} held={user ? heldForMe(user.id, show.id) : undefined} card={buyer.card}
              copies={copies && copies.map((c) => copyOf(c, held?.status === "confirmed" && c.show_card_id === entry.show_card_id))} wants={user && open && !gone ? { [entry.show_card_id]: wantsMet(user.id, entry) } : undefined} value={values[entry.id]} sales={market.links.find((l) => l.source === "ebay")?.url} can={open && !gone} />
          )}

          {/* For two people at the table who cannot talk: it is loud, or they share no language. */}
          {canAct && entry.location !== "off_site" && live && <Across slug={show.slug} line={user?.id === entry.vendor_id ? "vendor" : "visitor"} card={acrossCard(entry)} hold={held && { confirmed: held.status === "confirmed", name: user!.name }} />}

          {copies && <CopiesLine count={copyCount(entry, user?.id ?? null, copies)} slug={show.slug} />}

          {/* Only for a card that is not for sale: its owner's story, and the way to see it. */}
          <OnTrail entry={entry} show={show} userId={user?.id} />

          {entry.notes && !namesPrice(entry.notes) && (
            <div>
              <h2 className="text-sm font-bold">Vendor’s notes</h2>
              <p className="mt-1 whitespace-pre-line wrap-anywhere">{entry.notes}</p>
            </div>
          )}
          {entry.grader && entry.cert_number && <CertNumber grader={entry.grader} cert={entry.cert_number} />}
          {facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {facts.map(([label, value]) => (
                <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="font-bold wrap-anywhere">{value}</dd></div>
              ))}
            </dl>
          )}

          <h2 className="sr-only">Where to find it</h2>
          <VendorCard name={entry.vendor_name} booth={entry.booth} blurb={vendor?.blurb} href={caseHref} away={away} />
          {spot && (
            <figure data-in-case>
              <figcaption className="mb-2 font-bold">Here in the case</figcaption>
              <Link href={caseHref} className="block max-w-md"><Crop photo={spot.photo} spots={spot.dots} alt={`Part of the photo of ${entry.vendor_name}’s case, with a ring around ${entry.name}. Opens the whole photo`} /></Link>
            </figure>
          )}
          {!gone && entry.location !== "off_site" && <FindBooth map={getShowMap(show.id)} booth={entry.booth} slug={show.slug} />}

          {/* What can be done about it. */}
          <div id="bring" className="empty:hidden">{!gone && !yours && <BringIt entry={entry} show={show} user={user} />}</div>
          <div id="lot" className="empty:hidden">{lot && <LotPanel lot={lot} mine={user?.id === entry.vendor_id} vendorName={entry.vendor_name} />}</div>
          {entry.intent === "for_trade" && !lot && !entry.lent && <div id="trade" className="empty:hidden">{unlessLast(<ProposeTradePanel entry={entry} show={show} user={user} />)}</div>}
          <div id="hold" className="space-y-6 empty:hidden">{!lot && !yours && unlessLast(<CardActions several={several !== undefined} entry={entry} show={show} user={user} ended={ended} enough={enough} threads={threads} askedAbove={askedAbove} back={away?.about} quiet={vendor?.quiet} say={atHold} look={raw ? look : ""} />)}</div>
          {entry.intent !== "for_trade" && !lot && !entry.lent && <div id="trade" className="empty:hidden">{unlessLast(<ProposeTradePanel entry={entry} show={show} user={user} />)}</div>}
          <SecondEyes eyes={eyes} />

          {/* What there is to know about it, and what few people need. */}
          <div className="space-y-3">
            <MarketQuotes quotes={market.quotes} links={market.links} silent={market.silent} again={<TryPriceAgain showCardId={entry.show_card_id} />} now={nowIso()} fold fair={user?.id === entry.vendor_id}>{coached && !fresh && <p><SayLink /></p>}</MarketQuotes>
            {other.length === 1 && (
              <Link href={other[0].href} prefetch={false} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2 leading-snug hover:border-ink" data-other-ways>
                <span className="min-w-0"><b className="block">{other[0].title}</b><span className="block text-sm text-muted">{other[0].note}</span></span>
                <span aria-hidden="true" className="text-xl font-bold">→</span>
              </Link>
            )}
            {other.length > 1 && (
              <details className="group rounded-xl border border-line bg-surface" data-other-ways>
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 leading-snug [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0"><b className="block">Other ways to get to it</b><span className="block text-sm text-muted first-letter:uppercase">{other.map((o) => o.short).join(", or ")}</span></span>
                  <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
                </summary>
                <ul className="border-t border-line py-1">
                  {other.map((o) => <li key={o.key}><Link href={o.href} prefetch={false} className="flex min-h-14 flex-col justify-center px-4 py-2 leading-tight -outline-offset-3 hover:bg-sunken"><b>{o.title}</b><span className="text-sm text-muted">{o.note}</span></Link></li>)}
                </ul>
              </details>
            )}
          </div>
          {travelled && <Passport passport={travelled} recent={4} />}
          {user && user.id !== entry.vendor_id && <Reports entry={entry} userId={user.id} />}
        </div>
      </div>

      {others.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="type-title text-2xl">More from {entry.vendor_name}</h2>
            <Button href={caseHref} variant="secondary" size="sm">See the whole case</Button>
          </div>
          <div className="card-grid">
            {others.map((e, i) => (
              <CardTile
                key={e.show_card_id}
                card={e}
                value={values[e.id]}
                location={e.location}
                away={isNotToday(away) ? away : undefined}
                status={e.status}
                mine={holds.get(e.show_card_id)}
                href={`/shows/${show.slug}/cards/${e.show_card_id}`}
                called={called.has(e.show_card_id)}
                // One row on a phone: the whole case is one tap away.
                className={i > 1 ? "max-sm:hidden" : undefined}
              />
            ))}
          </div>
        </section>
      )}
      {coached && <Say slug={show.slug} live={live} soon={fresh} card={sayCard(entry, { hold: held?.status === "confirmed" ? "yes" : held ? "asked" : undefined, lot: lot?.size, away: away?.about })} />}
      {user && user.id !== entry.vendor_id && !showIsOver(show) && <LookBeacon showCardId={entry.show_card_id} />}
      {user && <AutoRefresh everyMs={held?.status === "pending" ? 20_000 : 60_000} />}
    </div>
  );
}

/** Somebody opened this from the phone of a vendor who did not have it (my-shows/[slug]/who): the way from that vendor's table. */
function WayFrom({ entry, from }: { entry: CaseEntry; from: number | null }) {
  const sender = from === null || from === entry.show_vendor_id ? null : getVendor(from);
  const map = sender?.show_id === entry.show_id ? getShowMap(entry.show_id) : null;
  const way = sender && map && waysFrom(map, sender.booth, [entry.booth], `booth ${sender.booth}`)[0];
  if (!way) return null;
  return (
    <div className="rounded-xl border-2 border-line-strong bg-surface px-4 py-3" data-way-from>
      <p className="text-sm text-muted wrap-anywhere">From {sender.name}{sender.booth && `, booth ${sender.booth}`}, facing the table</p>
      <p className="text-lg leading-snug font-bold">{way.say}</p>
      {way.paces !== null && <p className="text-sm">About {way.paces} steps.</p>}
    </div>
  );
}

/** The two things on this page that are the vendor's own words and picture. */
function Reports({ entry, userId }: { entry: CaseEntry; userId: number }) {
  const story = entry.lent ? undefined : getStories([entry.id]).get(entry.id);
  return (
    <div className="flex flex-wrap items-start gap-x-6 empty:hidden">
      {entry.image_url && <Report kind="photo" id={entry.id} label="Report the photo" reported={myOpenReports(userId, "photo").has(entry.id)} />}
      {entry.intent === "pc" && story && <Report kind="story" id={entry.id} label="Report the story" reported={myOpenReports(userId, "story").has(entry.id)} />}
    </div>
  );
}

/** One tap to pass by here on the way round. */
function ToWalk({ entry, slug, userId }: { entry: CaseEntry; slug: string; userId?: number }) {
  if (!userId) return <Button href={`/shows/${slug}/walk`} variant="secondary" size="sm">Add to my walk</Button>;
  const walk = walkOverview(userId, entry.show_id);
  const on = walk.cards[entry.show_card_id];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <WalkButton showCardId={entry.show_card_id} name={entry.name} slug={slug} on={on} />
      {on !== "listed" && walk.booths > 0 && (
        <Link href={`/shows/${slug}/walk`} className="inline-flex min-h-10 items-center text-sm font-bold underline decoration-2 underline-offset-4">
          My walk: {walk.booths} {walk.booths === 1 ? "booth" : "booths"}
        </Link>
      )}
    </div>
  );
}

export default withWord(CardPage);

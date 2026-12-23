import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { parseId } from "@/app/reservations/_lib/forms";
import { LocationDot, StatusBadge } from "@/components/badges";
import { CardFace } from "@/components/CardFace";
import { PhotoLink } from "@/components/PhotoLink";
import { CardTile } from "@/components/CardTile";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { CallTag } from "@/components/last-call/CallTag";
import { LookBeacon } from "@/components/last-call/LookBeacon";
import { MarketQuotes } from "@/components/MarketQuotes";
import { MarketValue } from "@/components/MarketValue";
import { Badge, Button, type BadgeTone } from "@/components/ui";
import { VendorCard } from "@/components/VendorCard";
import { WalkButton } from "@/components/walk/WalkButton";
import { LotPanel } from "@/components/lots/LotPanel";
import { OnTrail } from "@/components/trail/OnTrail";
import { Passport } from "@/components/passport/Passport";
import { SecondEyes } from "@/components/eyes/SecondEyes";
import { FindBooth } from "@/components/floormap/FindBooth";
import { getCurrentUser } from "@/lib/auth";
import { refreshPricesLater } from "@/app/_lib/prices";
import { calledIds, cardMarket, getCase, getCaseEntry, getPassport, getShowBySlug, getShowMap, getVendor, lotTag, marketValues, walkOverview } from "@/lib/data";
import { cardTitle, nowIso } from "@/lib/format";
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

export async function generateMetadata({ params }: PageProps<"/shows/[slug]/cards/[showCardId]">): Promise<Metadata> {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  if (!found) return { title: "Card not found" };
  const { entry, show } = found;
  return {
    title: `${cardTitle(entry)} at ${show.name}`,
    description: `${entry.vendor_name}${entry.booth && `, booth ${entry.booth}`}. ${locationText(entry)}.`,
  };
}

function locationText({ location, booth }: CaseEntry): string {
  const at = booth ? ` at booth ${booth}` : "";
  if (location === "on_floor") return `On the floor${at}: walk up and take a look`;
  if (location === "behind_case") return `Behind the case${at}: ask the vendor to see it`;
  return "Not at the show: available by arrangement";
}

/** What to do about it. Never a price: that is named at the booth. */
function intentText({ intent, booth }: CaseEntry): string {
  const at = booth ? `at booth ${booth}` : "at the booth";
  switch (intent) {
    case "for_sale": return `Ask the vendor for their price ${at}`;
    case "for_trade": return "The vendor wants a trade, not cash: bring something to offer";
    case "sale_or_trade": return `Ask for their price ${at}, or offer a trade`;
    case "pc": return "Not for sale, but the vendor is happy to show it";
  }
}
const INTENT_TONE: Record<Intent, BadgeTone> = { for_sale: "sale", for_trade: "trade", sale_or_trade: "both", pc: "pc" };

export default async function CardPage({ params }: PageProps<"/shows/[slug]/cards/[showCardId]">) {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  if (!found) notFound();
  const { show, entry } = found;
  const user = await getCurrentUser();
  const vendor = getVendor(entry.show_vendor_id);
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
  const passport = getPassport(entry.id);
  const travelled = passport && (passport.shows > 1 || passport.moves > 0) ? passport : null;
  const called = calledIds(show);
  // A card in a lot is neither held nor traded on its own: one panel says so instead.
  const lot = gone || showIsOver(show) ? null : lotTag(entry.show_card_id);
  const facts = [
    ["Condition", entry.grader ? entry.condition : ""],
    ["Cert number", entry.cert_number],
    ["Copies", entry.quantity > 1 ? String(entry.quantity) : ""],
  ].filter(([, value]) => value);

  return (
    <div className="page">
      <p className="mb-3">
        <Link href={`/shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">
          {show.name}
        </Link>
      </p>
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-10">
        <div className="felt self-start rounded-xl border-4 border-line-strong px-6 py-6 shadow-case md:sticky md:top-20 md:py-10">
          <div className={cx("mx-auto max-w-52 md:max-w-80", gone && "opacity-40 grayscale")}><CardFace card={entry} /></div>
          <PhotoLink url={entry.image_url} className="mt-3 text-center text-white" />
        </div>
        <div className="min-w-0 space-y-6">
          <div>
            {entry.status !== "available" && <StatusBadge status={entry.status} className="mb-3 px-3! py-1! text-base! leading-6!" />}
            <h1 className="type-display text-3xl wrap-anywhere md:text-5xl">{entry.name}</h1>
            <p className="mt-2 text-lg text-muted wrap-anywhere">{cardSetLine(entry)}</p>
            {grade && <p className="text-lg font-bold">{grade}</p>}
            <MarketValue value={values[entry.id]} layout="block" className="mt-4" />
          </div>

          {gone ? (
            <p className="text-lg font-bold">This card was {entry.status} and is no longer available.</p>
          ) : (
            <ul className="space-y-3 text-lg leading-snug">
              <li className="flex gap-3">
                <LocationDot location={entry.location} className="mt-1 size-4.5" />
                <span className="font-bold">{locationText(entry)}</span>
              </li>
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Badge tone={INTENT_TONE[entry.intent]} className="text-sm!">{INTENT_LABEL[entry.intent]}</Badge>
                <span>{intentText(entry)}</span>
              </li>
              {called.has(entry.show_card_id) && <li><CallTag className="text-base! leading-6!" /></li>}
              {entry.status === "reserved" && <li>The vendor is holding it for someone right now.</li>}
            </ul>
          )}

          <OnTrail entry={entry} show={show} userId={user?.id} />
          {travelled && <Passport passport={travelled} recent={4} />}
          {facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {facts.map(([label, value]) => (
                <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="font-bold wrap-anywhere">{value}</dd></div>
              ))}
            </dl>
          )}
          {entry.notes && (
            <div>
              <h2 className="text-sm font-bold">Vendor’s notes</h2>
              <p className="mt-1 whitespace-pre-line wrap-anywhere">{entry.notes}</p>
            </div>
          )}

          <MarketQuotes quotes={market.quotes} links={market.links} now={nowIso()} />

          <VendorCard name={entry.vendor_name} booth={entry.booth} blurb={vendor?.blurb} href={caseHref} />
          {!gone && entry.location !== "off_site" && <FindBooth map={getShowMap(show.id)} booth={entry.booth} slug={show.slug} />}
          {!gone && entry.location !== "off_site" && !showIsOver(show) && user?.id !== entry.vendor_id && (
            <ToWalk entry={entry} slug={show.slug} userId={user?.id} />
          )}
          {!gone && <SecondEyes entry={entry} slug={show.slug} userId={user?.id} />}
          {!gone && <BringIt entry={entry} show={show} user={user} />}
          {lot && <LotPanel lot={lot} mine={user?.id === entry.vendor_id} vendorName={entry.vendor_name} />}
          {entry.intent === "for_trade" && !lot && <ProposeTradePanel entry={entry} show={show} user={user} />}
          <div id="hold" className="scroll-mt-20 space-y-6 empty:hidden">{!lot && <CardActions entry={entry} show={show} user={user} />}</div>
          {entry.intent !== "for_trade" && !lot && <ProposeTradePanel entry={entry} show={show} user={user} />}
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
                status={e.status}
                href={`/shows/${show.slug}/cards/${e.show_card_id}`}
                called={called.has(e.show_card_id)}
                // Two across on a phone: the fifth would sit alone.
                className={i === 4 ? "max-sm:hidden" : undefined}
              />
            ))}
          </div>
        </section>
      )}
      {user && user.id !== entry.vendor_id && !showIsOver(show) && <LookBeacon showCardId={entry.show_card_id} />}
      {user && <AutoRefresh />}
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
          Your walk: {walk.booths} {walk.booths === 1 ? "booth" : "booths"}
        </Link>
      )}
    </div>
  );
}

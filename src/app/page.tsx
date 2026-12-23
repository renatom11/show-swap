import Link from "next/link";
import type { ReactNode } from "react";
import { CardFace } from "@/components/CardFace";
import { CardTile, type CardTileProps } from "@/components/CardTile";
import { DisplayCase } from "@/components/DisplayCase";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import { SearchForm } from "@/components/SearchForm";
import { ShowCard } from "@/components/ShowCard";
import { Button } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { listShows } from "@/lib/data";
import { showPhase, nowIso } from "@/lib/format";

const blank = { condition: "", image_url: "", variant: "", card_number: "", grader: "", grade: "" };

// Example cards only. No photos, so each one shows its printed face.
const HERO: Array<CardTileProps["card"] & { value: MarketValueData }> = [
  { ...blank, name: "Charizard", category: "Pokemon", set_name: "Base Set", year: 1999, card_number: "4/102", variant: "Holo", grader: "PSA", grade: "8", intent: "for_sale", value: { cents: 64000, source: "alt" } },
  { ...blank, name: "Cade Cunningham", category: "Basketball", set_name: "Prizm", year: 2021, card_number: "282", variant: "Silver", intent: "sale_or_trade", value: { cents: 8500, source: "ebay" } },
  { ...blank, name: "Ken Griffey Jr.", category: "Baseball", set_name: "Upper Deck", year: 1989, card_number: "1", grader: "SGC", grade: "9", intent: "for_sale", value: { cents: 14000, source: "ebay" } },
];
const CASE: Array<CardTileProps & { says: string }> = [
  {
    says: "In the case at the booth. Walk up and look.",
    location: "on_floor",
    card: { ...blank, name: "Umbreon VMAX", category: "Pokemon", set_name: "Evolving Skies", year: 2021, card_number: "215/203", variant: "Alt art", condition: "Near mint", intent: "for_sale" },
    value: { cents: 92500, source: "tcgplayer" },
  },
  {
    says: "At the show, in a box or a bag. Ask and they’ll pull it.",
    location: "behind_case",
    card: { ...blank, name: "Justin Jefferson", category: "Football", set_name: "Select", year: 2020, card_number: "46", variant: "Silver", grader: "PSA", grade: "10", intent: "sale_or_trade" },
    value: { cents: 31000, source: "ebay" },
  },
  {
    says: "At home, but available. Message them to set it up.",
    location: "off_site",
    card: { ...blank, name: "Connor Bedard", category: "Hockey", set_name: "Upper Deck Series 2", year: 2023, card_number: "451", grader: "BGS", grade: "9.5", intent: "for_trade" },
    value: { cents: 54000, source: "alt" },
  },
  {
    says: "Personal collection. Not for sale, but they’ll show it off.",
    location: "behind_case",
    card: { ...blank, name: "Lugia", category: "Pokemon", set_name: "Neo Genesis", year: 2000, card_number: "9/111", variant: "Holo", grader: "CGC", grade: "9", intent: "pc" },
    value: { cents: 118000, source: "alt" },
  },
];

function Audience({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <section className="grid gap-4 border-t-2 border-ink py-8 md:grid-cols-[1fr_1.4fr] md:gap-12 md:py-12">
      <h2 className="type-display text-3xl md:text-4xl">{title}</h2>
      <div>
        <div className="max-w-prose space-y-3 text-lg">{children}</div>
        <div className="mt-6 flex flex-wrap gap-3">{action}</div>
      </div>
    </section>
  );
}

export default async function Home() {
  const user = await getCurrentUser();
  const today = nowIso();
  const shows = listShows({ upcoming: true, today }).slice(0, 4);
  return (
    <>
      <section className="felt overflow-hidden">
        <div className="page-x grid items-center gap-10 py-10 md:grid-cols-[1.15fr_1fr] md:gap-12 md:py-20">
          <div className="min-w-0">
            <h1 className="type-display text-[2.6rem] md:text-6xl">Is that card at the show?</h1>
            <p className="mt-4 max-w-lg text-lg text-on-felt md:text-xl">
              Vendors put their cases on ShowSwap before the doors open. Look up a card, get the booth number, and ask them to hold it.
            </p>
            <SearchForm action="/shows" label="Find your show" placeholder="Show, city or venue" className="mt-7 max-w-xl" />
            <p className="mt-3">
              <Link href="/search" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
                Or search for a card
              </Link>
            </p>
          </div>
          <ul className="mx-auto grid w-full max-w-sm grid-cols-3 items-center gap-2 md:max-w-none md:gap-4" aria-label="Example cards">
            {HERO.map(({ value, ...card }, i) => (
              <li key={card.name} className={["-rotate-3", "z-10 scale-115", "rotate-3"][i]}>
                <CardFace card={card} />
                <span className="sr-only">{card.name}</span>
                <span className="relative z-10 -mt-3 flex justify-center">
                  <MarketValue value={value} layout="chip" className="shadow-md" />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="page">
        {shows.length > 0 && (
          <section className="mb-12 md:mb-16" aria-labelledby="home-shows">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h2 id="home-shows" className="type-display text-3xl md:text-4xl">Shows on ShowSwap</h2>
              <Link href="/shows" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See all shows</Link>
            </div>
            <ul className="panel-grid">
              {shows.map((s) => (
                <li key={s.id} className="flex">
                  <ShowCard show={s} phase={showPhase(s, today)} vendor_count={s.vendor_count} card_count={s.card_count} href={`/shows/${s.slug}`} className="flex-1" />
                </li>
              ))}
            </ul>
          </section>
        )}
        <h2 className="type-display max-w-3xl text-3xl md:text-4xl">Know where a card is before you cross the hall</h2>
        <p className="mt-3 mb-6 max-w-2xl text-lg text-muted">
          Vendors mark every card, so you know whether to walk over, ask, or send a message. The dollar figure is what the card is going for on the market, not a price tag: the price is between you and the vendor, at the booth.
        </p>
        <DisplayCase title="Example case" booth="B14">
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {CASE.map(({ says, ...tile }) => (
              <li key={tile.card.name} className="flex flex-col gap-3">
                <CardTile {...tile} className="flex-1" />
                <p className="min-h-15 text-sm leading-5 font-semibold">{says}</p>
              </li>
            ))}
          </ul>
        </DisplayCase>

        <div className="mt-14 md:mt-20">
          <Audience title="Looking for a card" action={<Button href="/search">Search for a card</Button>}>
            <p>Search a card and see which booth has it. Reserve it and tell the vendor when you’re coming by.</p>
            <p>Every card shows its market value from TCGplayer, eBay or Alt, so you walk up knowing the going rate.</p>
            <p>Got something to trade? Message them first and bring it with you.</p>
          </Audience>
          <Audience title="Working a booth" action={<Button href={user ? "/my-shows" : "/signup?next=/my-shows"}>Set up your case</Button>}>
            <p>
              Bring your collection over from <b>Collectr</b>, <b>Alt</b>, <b>Card Ladder</b> or <b>Rare Candy</b>. Import it once and it’s there for every show.
            </p>
            <p>Pick what’s coming, set what’s for sale and what’s PC, and publish your case. Mark cards sold as they go.</p>
            <p>There are no prices to type in. ShowSwap shows the market value next to each card, and you make the deal in person.</p>
          </Audience>
          <Audience title="Running a show" action={<><Button href={user ? "/shows/new" : "/signup?next=/shows/new"}>List your show</Button><Button href="/shows" variant="secondary">See shows</Button></>}>
            <p>Opt your show in and vendors sign up with their booth numbers. You get a page you can advertise that says which cards will be there.</p>
          </Audience>
        </div>
      </div>
    </>
  );
}

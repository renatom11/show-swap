import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { IntentBadge, LocationBadge, StatusBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { CardRow, CardTile, type CardTileProps } from "@/components/CardTile";
import { DisplayCase } from "@/components/DisplayCase";
import { MarketQuotes } from "@/components/MarketQuotes";
import { MarketValue } from "@/components/MarketValue";
import { SearchForm } from "@/components/SearchForm";
import { ShowCard } from "@/components/ShowCard";
import { SiteHeader } from "@/components/SiteHeader";
import { VendorCard } from "@/components/VendorCard";
import {
  Badge, Button, Checkbox, EmptyState, Input, Notice, PageHeader, Panel, Radio, Select, Stat, SubmitButton, Tabs, Textarea,
} from "@/components/ui";

export const metadata: Metadata = { title: "Components", robots: { index: false } };

const base = { condition: "", image_url: "", variant: "", card_number: "", grader: "", grade: "", year: null, intent: "for_sale" as const };
const PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500"><rect width="300" height="500" fill="#ddd"/><rect x="30" y="110" width="240" height="340" fill="#47a"/></svg>');

const TILES: CardTileProps[] = [
  { card: { ...base, name: "Charizard", category: "Pokemon", set_name: "Base Set", year: 1999, card_number: "4/102", variant: "Holo", grader: "PSA", grade: "10" }, value: { cents: 1250000, source: "alt" }, location: "on_floor", vendor_name: "Motor City Slabs", booth: "B14", href: "/shows" },
  { card: { ...base, name: "Pikachu Illustrator Promo with an unreasonably long card name", category: "Pokemon", set_name: "CoroCoro Comic Illustration Contest Promo", year: 1998, intent: "pc" }, value: { cents: 100, source: "import" }, location: "behind_case", vendor_name: "The Longest Vendor Name At This Show LLC", booth: "A3", href: "/shows" },
  { card: { ...base, name: "Cade Cunningham", category: "Basketball", set_name: "2021 Prizm", year: 2021, card_number: "282", variant: "Silver", intent: "sale_or_trade" }, value: { cents: 8550, source: "ebay" }, location: "on_floor", status: "reserved", vendor_name: "Corner Pull", booth: "", href: "/shows" },
  { card: { ...base, name: "Ken Griffey Jr.", category: "Baseball", set_name: "Upper Deck", year: 1989, card_number: "1", grader: "SGC", grade: "9" }, value: { cents: 14000, source: "ebay" }, location: "on_floor", status: "sold", vendor_name: "Corner Pull", booth: "C2" },
  { card: { ...base, name: "Black Lotus", category: "Magic: The Gathering", set_name: "Unlimited", year: 1993, condition: "Moderately played", intent: "for_trade" }, location: "off_site", vendor_name: "Corner Pull", booth: "C2" },
  { card: { ...base, name: "With a photo", category: "Football", set_name: "Select", year: 2020, image_url: PHOTO, condition: "Near mint" }, value: { cents: 2500, source: "tcgplayer" }, location: "on_floor" },
  { card: { ...base, name: "Photo that fails", category: "Hockey", set_name: "O-Pee-Chee", year: 1979, card_number: "18", image_url: "data:image/png;base64,AAAA", grader: "BGS", grade: "9.5" }, value: { cents: 45000, source: "alt" }, status: "traded" },
  { card: { ...base, name: "Blue-Eyes White Dragon", category: "Yu-Gi-Oh!", set_name: "Legend of Blue Eyes", year: 2002, card_number: "LOB-001", variant: "1st Edition", grader: "CGC", grade: "8" }, actions: <Button size="sm" block>Reserve</Button>, href: "/shows" },
];
// Read once when the module loads: a component must not read the clock while it renders.
const NOW = new Date();
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const TABS = [
  { key: "all", label: "All cards", href: "/dev/ui", count: 212 },
  { key: "floor", label: "At the table", href: "/dev/ui?t=floor", count: 140 },
  { key: "case", label: "Behind the case", href: "/dev/ui?t=case", count: 41 },
  { key: "off", label: "Not at the show", href: "/dev/ui?t=off", count: 31 },
];

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 space-y-4">
      <h2 className="type-title border-b-2 border-ink pb-1 text-xl">{title}</h2>
      {children}
    </section>
  );
}
async function pause() {
  "use server";
  await new Promise((r) => setTimeout(r, 800));
}

export default function Kitchen() {
  // A component gallery for development: not part of the product.
  // `return`, so that the build leaves the rest out.
  if (process.env.NODE_ENV === "production") return notFound();
  return (
    <div className="page">
      <PageHeader
        title="Component kitchen sink"
        subtitle="Every shared piece, with awkward data."
        actions={<><Button variant="secondary">Secondary</Button><Button>Primary</Button></>}
      />
      <Block title="Button">
        {(["sm", "md", "lg"] as const).map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-3">
            {(["primary", "secondary", "ghost", "danger"] as const).map((v) => <Button key={v} variant={v} size={size}>{v}</Button>)}
          </div>
        ))}
        <div className="flex flex-wrap gap-3">
          <Button disabled>Disabled</Button>
          <Button href="/shows">As a link</Button>
          <form action={pause}><SubmitButton pendingLabel="Saving…">SubmitButton</SubmitButton></form>
        </div>
      </Block>
      <Block title="Fields">
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Card name" name="name" placeholder="Charizard" hint="As it appears on the label." />
          <Input label="Year" name="year" defaultValue="abc" error="Year: use four digits, like 1999." />
          <Select label="Location" name="location" options={[{ value: "on_floor", label: "At the table" }, { value: "behind_case", label: "Behind the case" }]} />
          <Input label="Collection file" type="file" name="file" optional />
          <Textarea label="Note to the vendor" name="note" optional className="md:col-span-2" />
          <Checkbox label="Personal collection" hint="People can ask to see it. It is not for sale." name="pc" defaultChecked />
          <div><Radio label="Sale" name="kind" value="a" defaultChecked /><Radio label="Trade" name="kind" value="b" /></div>
        </div>
        <Notice>Your case is a draft.</Notice>
        <Notice tone="success">Imported 212 cards.</Notice>
        <Notice tone="error">That file has no card names in it.</Notice>
      </Block>
      <Block title="SearchForm"><SearchForm action="/search" label="Find a card" placeholder="Name, set or number" /></Block>
      <Block title="Badges and booth">
        <div className="flex flex-wrap items-center gap-3">
          <IntentBadge intent="for_sale" /><IntentBadge intent="for_trade" /><IntentBadge intent="sale_or_trade" /><IntentBadge intent="pc" />
          <LocationBadge location="on_floor" /><LocationBadge location="behind_case" /><LocationBadge location="off_site" />
          <StatusBadge status="available" /><StatusBadge status="reserved" /><StatusBadge status="sold" /><StatusBadge status="traded" /><Badge>Neutral</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <BoothTag booth="B14" /><BoothTag booth="B14" size="lg" /><BoothTag booth="" size="lg" />
        </div>
      </Block>
      <Block title="Market value (a reference with its source, never a price tag)">
        <div className="grid items-start gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start gap-4">
              <MarketValue layout="block" value={{ cents: 64000, source: "tcgplayer" }} />
              <MarketValue layout="block" value={null} />
            </div>
            <div className="w-44 overflow-hidden rounded-xl border border-line">
              <MarketValue value={{ cents: 12500000, source: "import" }} />
              <MarketValue value={{ cents: 4550, source: "ebay" }} />
              <MarketValue value={null} />
            </div>
            <div className="flex flex-wrap items-start gap-6">
              <MarketValue layout="stack" value={{ cents: 4500, source: "alt" }} />
              <MarketValue layout="stack" value={{ cents: 125000, source: "import" }} />
              <MarketValue layout="stack" value={null} />
            </div>
            <div className="felt flex flex-wrap items-center gap-3 rounded-lg p-3">
              <MarketValue layout="chip" value={{ cents: 64000, source: "alt" }} />
              <MarketValue layout="chip" value={null} />
            </div>
          </div>
          <div className="space-y-4">
            <MarketQuotes
              headingId="kitchen-quotes"
              now={NOW.toISOString()}
              quotes={[
                { card_id: 1, source: "tcgplayer", cents: 64000, basis: "Market price", url: "https://www.tcgplayer.com/", fetched_at: hoursAgo(2) },
                { card_id: 1, source: "ebay", cents: 61250, basis: "14 for sale now, the middle one asks this", url: "https://www.ebay.com/", fetched_at: hoursAgo(26) },
                { card_id: 1, source: "import", cents: 60000, basis: "Value in the vendor’s Collectr export", url: "", fetched_at: hoursAgo(9 * 24) },
              ]}
              links={[
                { source: "tcgplayer", label: "Search TCGplayer", url: "https://www.tcgplayer.com/" },
                { source: "ebay", label: "Sold listings on eBay", url: "https://www.ebay.com/" },
              ]}
            />
            <MarketQuotes headingId="kitchen-quotes-none" now={NOW.toISOString()} compact audience="vendor" quotes={[]} links={[{ source: "ebay", label: "Sold listings on eBay", url: "https://www.ebay.com/" }]} />
          </div>
        </div>
      </Block>
      <Block title="Tabs and stats">
        <Tabs items={TABS} current="floor" label="Card location" />
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Cards in your case" value="212" /><Stat label="At the table" value="140" hint="41 behind the case" />
          <Stat label="Market value" value="$18,240" /><Stat label="Reserved" value={6} />
        </dl>
      </Block>
      <Block title="CardTile"><div className="card-grid">{TILES.map((t) => <CardTile key={t.card.name} {...t} />)}</div></Block>
      <Block title="DisplayCase">
        <DisplayCase title="Motor City Slabs" booth="B14" aside="212 cards">
          <div className="card-grid">{TILES.slice(0, 5).map((t) => <CardTile key={t.card.name} {...t} booth={undefined} vendor_name={undefined} />)}</div>
        </DisplayCase>
      </Block>
      <Block title="CardRow">
        <Panel padded={false} title="Your case" actions={<Button size="sm">Add cards</Button>}>
          <ul className="divide-y divide-line">
            {TILES.map((t, i) => (
              <li key={t.card.name}>
                <CardRow
                  {...t}
                  leading={i < 2 ? <input type="checkbox" aria-label={`Select ${t.card.name}`} className="size-5 accent-primary" /> : undefined}
                  actions={i % 3 === 0 ? <><Button size="sm" variant="secondary">Mark sold</Button><Button size="sm" variant="ghost">Edit</Button></> : undefined}
                />
              </li>
            ))}
          </ul>
        </Panel>
      </Block>
      <Block title="ShowCard and VendorCard">
        <div className="panel-grid">
          <ShowCard show={{ name: "Motor City Card Show", venue: "Suburban Showplace", city: "Novi", region: "MI", starts_on: "2027-03-13", ends_on: "2027-03-14" }} phase="live" vendor_count={84} card_count={6120} href="/shows" />
          <ShowCard show={{ name: "Great Lakes Regional Sports Card and Pokemon Expo", venue: "", city: "Toledo", region: "OH", starts_on: "2027-04-30", ends_on: "2027-05-02" }} phase="upcoming" vendor_count={1} card_count={0} href="/shows" />
          <ShowCard show={{ name: "Fall Swap Night", venue: "VFW Hall", city: "Flint", region: "MI", starts_on: "2026-10-09", ends_on: "2026-10-09" }} phase="past" />
          <VendorCard name="Motor City Slabs" booth="B14" blurb="Vintage Pokemon, modern basketball slabs. Always buying collections." card_count={212} floor_count={140} href="/shows" />
          <VendorCard name="Corner Pull" booth="" card_count={1} actions={<Button size="sm" variant="secondary">Message</Button>} />
        </div>
      </Block>
      <Block title="EmptyState">
        <EmptyState title="Your case is empty" action={<Button href="/cards">Import a collection</Button>}>Import from Collectr, Alt, Card Ladder or Rare Candy, or add cards by hand.</EmptyState>
      </Block>
      <Block title="SiteHeader, signed in">
        {/* transform makes this box the containing block for the fixed tab bar */}
        <div className="relative h-52 translate-x-0 overflow-hidden rounded-xl border border-line"><SiteHeader user={{ name: "Motor City Slabs" }} unread={3} signOutAction={pause} /></div>
      </Block>
    </div>
  );
}

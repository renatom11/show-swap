import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { IntentBadge, LocationBadge, StatusBadge } from "@/components/badges";
import { BoothTag } from "@/components/BoothTag";
import { CardRow, CardTile, type CardTileProps } from "@/components/CardTile";
import { DisplayCase } from "@/components/DisplayCase";
import { PriceSticker } from "@/components/PriceSticker";
import { SearchForm } from "@/components/SearchForm";
import { ShowCard } from "@/components/ShowCard";
import { SiteHeader } from "@/components/SiteHeader";
import { VendorCard } from "@/components/VendorCard";
import {
  Badge, Button, Checkbox, EmptyState, Input, Notice, PageHeader, Panel, Radio, Select, Stat, SubmitButton, Tabs, Textarea,
} from "@/components/ui";

export const metadata: Metadata = { title: "Components", robots: { index: false } };

const base = { condition: "", image_url: "", variant: "", card_number: "", grader: "", grade: "", price_cents: null, year: null, intent: "for_sale" as const };
const PHOTO =
  "data:image/svg+xml," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500"><rect width="300" height="500" fill="#ddd"/><rect x="30" y="110" width="240" height="340" fill="#47a"/></svg>');

const TILES: CardTileProps[] = [
  { card: { ...base, name: "Charizard", category: "Pokemon", set_name: "Base Set", year: 1999, card_number: "4/102", variant: "Holo", grader: "PSA", grade: "10", price_cents: 1250000 }, location: "on_floor", vendor_name: "Motor City Slabs", booth: "B14", href: "/shows" },
  { card: { ...base, name: "Pikachu Illustrator Promo with an unreasonably long card name", category: "Pokemon", set_name: "CoroCoro Comic Illustration Contest Promo", year: 1998, intent: "pc", price_cents: 100 }, location: "behind_case", vendor_name: "The Longest Vendor Name At This Show LLC", booth: "A3", href: "/shows" },
  { card: { ...base, name: "Cade Cunningham", category: "Basketball", set_name: "2021 Prizm", year: 2021, card_number: "282", variant: "Silver", intent: "sale_or_trade", price_cents: 8550 }, location: "on_floor", status: "reserved", vendor_name: "Corner Pull", booth: "", href: "/shows" },
  { card: { ...base, name: "Ken Griffey Jr.", category: "Baseball", set_name: "Upper Deck", year: 1989, card_number: "1", grader: "SGC", grade: "9", price_cents: 14000 }, location: "on_floor", status: "sold", vendor_name: "Corner Pull", booth: "C2" },
  { card: { ...base, name: "Black Lotus", category: "Magic: The Gathering", set_name: "Unlimited", year: 1993, condition: "Moderately played", intent: "for_trade" }, location: "off_site", vendor_name: "Corner Pull", booth: "C2" },
  { card: { ...base, name: "With a photo", category: "Football", set_name: "Select", year: 2020, image_url: PHOTO, condition: "Near mint", price_cents: 2500 }, location: "on_floor" },
  { card: { ...base, name: "Photo that fails", category: "Hockey", set_name: "O-Pee-Chee", year: 1979, card_number: "18", image_url: "/missing.png", grader: "BGS", grade: "9.5", price_cents: 45000 }, status: "traded" },
  { card: { ...base, name: "Blue-Eyes White Dragon", category: "Yu-Gi-Oh!", set_name: "Legend of Blue Eyes", year: 2002, card_number: "LOB-001", variant: "1st Edition", grader: "CGC", grade: "8" }, actions: <Button size="sm" block>Reserve</Button>, href: "/shows" },
];
const TABS = [
  { key: "all", label: "All cards", href: "/dev/ui", count: 212 },
  { key: "floor", label: "On the floor", href: "/dev/ui?t=floor", count: 140 },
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
  if (process.env.NODE_ENV === "production") notFound();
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
          <Input label="Price" name="price" defaultValue="abc" error="Enter a price in dollars, like 45 or 45.50." />
          <Select label="Location" name="location" options={[{ value: "on_floor", label: "On the floor" }, { value: "behind_case", label: "Behind the case" }]} />
          <Input label="Collection file" type="file" name="file" optional />
          <Textarea label="Note to the vendor" name="note" optional className="md:col-span-2" />
          <Checkbox label="Personal collection" hint="People can ask to see it. It won’t show a price." name="pc" defaultChecked />
          <div><Radio label="Sale" name="kind" value="a" defaultChecked /><Radio label="Trade" name="kind" value="b" /></div>
        </div>
        <Notice>Your case is a draft.</Notice>
        <Notice tone="success">Imported 212 cards.</Notice>
        <Notice tone="error">That file has no card names in it.</Notice>
      </Block>
      <Block title="SearchForm"><SearchForm action="/search" label="Find a card" placeholder="Name, set or number" /></Block>
      <Block title="Badges, booth, price">
        <div className="flex flex-wrap items-center gap-3">
          <IntentBadge intent="for_sale" /><IntentBadge intent="for_trade" /><IntentBadge intent="sale_or_trade" /><IntentBadge intent="pc" />
          <LocationBadge location="on_floor" /><LocationBadge location="behind_case" /><LocationBadge location="off_site" />
          <StatusBadge status="available" /><StatusBadge status="reserved" /><StatusBadge status="sold" /><StatusBadge status="traded" /><Badge>Neutral</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <BoothTag booth="B14" /><BoothTag booth="B14" size="lg" /><BoothTag booth="" size="lg" />
          <PriceSticker cents={4500} size="sm" /><PriceSticker cents={4550} /><PriceSticker cents={125000} size="lg" /><PriceSticker cents={null} /><PriceSticker cents={1} intent="pc" />
        </div>
      </Block>
      <Block title="Tabs and stats">
        <Tabs items={TABS} current="floor" label="Card location" />
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Cards in your case" value="212" /><Stat label="On the floor" value="140" hint="41 behind the case" />
          <Stat label="Asking total" value="$18,240" /><Stat label="Reserved" value={6} />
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

// The way to one booth, or to a place like the restrooms, as a line on the map and in words: from the entrance, or from the booth they stand at. No account.
import type { Metadata } from "next";
import Form from "next/form";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { Button, EmptyState, Input } from "@/components/ui";
import { breaksAt, getShowBySlug, getShowMap, listVendors } from "@/lib/data";
import { WayTo } from "@/components/floormap/WayTo";
import { withWord } from "@/components/word/with-word";
import { boothIndex, matchBooths } from "@/lib/floormap";
import { readSpot, spotParam } from "@/lib/search/place";
import { one } from "../../../_lib/form";

export const metadata: Metadata = { title: "How to walk there", robots: { index: false } };
const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

async function WayPage({ params, searchParams }: PageProps<"/shows/[slug]/way">) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, sp = await searchParams, map = getShowMap(show.id), top = <p className="mb-3"><Link href={base} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>;
  const to = map ? readSpot(one(sp.to).slice(0, 40), map) : "";
  if (!map || !to) {
    return (
      <div className="page-narrow">
        {top}
        <EmptyState title={map ? "That booth is not on the map" : "No floor map for this show"} action={<Button href={map ? `${base}/map` : base}>{map ? "Open the floor map" : "See the vendors"}</Button>}>{map ? "Look at the number once more, or find the table on the map." : "So there are no directions here. Booth numbers are on every card and vendor."}</EmptyState>
      </div>
    );
  }
  const index = boothIndex(map.booths.map((b) => b.label));
  const here = listVendors(show.id).filter((v) => matchBooths(v.booth, index).includes(to)), who = here.map((v) => v.name).join(" and "), breaks = breaksAt(show);
  return (
    <div className="page-narrow">
      {top}
      <WayTo map={map} slug={show.slug} to={to} asked={one(sp.from).trim().slice(0, 40)} who={who} away={here.flatMap((v) => { const away = breaks.get(v.id); return away ? [{ name: here.length > 1 ? v.name : "", away: { about: away.about, until: away.until } }] : []; })} form={(label, value) => (
        // A new key empties the field once it has been answered.
        <Form key={one(sp.from)} action={`${base}/way`} className="mt-6 flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <input type="hidden" name="to" value={spotParam(to)} />
          <Input label={label} name="from" defaultValue={value} placeholder="C12" maxLength={40} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" required className="grow basis-40" />
          <Button type="submit" className="grow">Start from there</Button>
        </Form>
      )} />
    </div>
  );
}

export default withWord(WayPage);

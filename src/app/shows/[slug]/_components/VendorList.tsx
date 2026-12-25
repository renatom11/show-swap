import type { Away } from "@/components/away/AwayTag";
import { VendorCard } from "@/components/VendorCard";
import { StaysOpen } from "./StaysOpen";

const FIRST = 6;
/** One tap to see three more is no help. */
const FEWEST_HIDDEN = 4;

export interface ListedVendor { id: number; name: string; booth: string; blurb?: string; card_count: number; all_gone?: boolean; partial?: number; floor_count?: number; away?: Away }

/** Everybody at the show: the first few, and the rest behind one tap. All of them are in the page, so that tap needs no signal and no script. */
export function VendorList({ slug, vendors, first, why }: {
  slug: string;
  /** By booth. */
  vendors: readonly ListedVendor[];
  /** The ids of those with something for this visitor, the best first. */
  first: readonly number[];
  /** What put them first. */
  why: string;
}) {
  const item = (v: ListedVendor) => (
    <li key={v.id} className="flex">
      <VendorCard {...v} href={`/shows/${slug}/vendors/${v.id}`} className="flex-1" />
    </li>
  );
  if (vendors.length < FIRST + FEWEST_HIDDEN) return <ul className="panel-grid">{vendors.map(item)}</ul>;

  const place = new Map(first.map((id, i) => [id, i]));
  const ahead = vendors.filter((v) => place.has(v.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!).slice(0, FIRST);
  const others = vendors.filter((v) => !ahead.includes(v));
  const shown = [...ahead, ...others.slice(0, FIRST - ahead.length)];
  return (
    <>
      {ahead.length > 0 && <p className="-mt-2 mb-3 text-muted">{why}</p>}
      <ul className="panel-grid">{shown.map(item)}</ul>
      <StaysOpen name={`vendors:${slug}`} className="group mt-3 md:mt-4">
        <summary className="flex min-h-12 list-none items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-2 text-center font-bold hover:bg-sunken [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Show all {vendors.length} vendors</span>
          <span className="hidden group-open:inline">Show fewer vendors</span>
        </summary>
        <ul className="panel-grid mt-3 md:mt-4">{others.slice(FIRST - ahead.length).map(item)}</ul>
      </StaysOpen>
    </>
  );
}

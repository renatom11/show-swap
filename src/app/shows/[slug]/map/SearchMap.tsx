import Link from "@/components/Link";
import { AwayTag } from "@/components/away/AwayTag";
import { FloorMapView } from "@/components/floormap/FloorMapView";
import { MapFold } from "./MapFold";
import { mapVendors } from "@/components/floormap/vendors";
import { isNotToday } from "@/lib/away";
import { plural } from "@/components/format";
import { getShowMap, listVendors, searchShowBooths, type BoothBreak, type ShowSearch } from "@/lib/data";

const LISTED = 6;

/** On the show page while a search is active: the booths that have matching cards. Nothing without a map or a match on it. */
export function SearchMap({ showId, slug, filters, away }: { showId: number; slug: string; filters: ShowSearch; away: ReadonlyMap<number, BoothBreak> }) {
  const map = getShowMap(showId);
  if (!map) return null;
  const { booths, elsewhere } = searchShowBooths(showId, map, filters);
  const hits = map.booths.filter((b) => booths[b.label]).sort((a, b) => booths[b.label] - booths[a.label]);
  if (!hits.length) return null;
  const { byBooth } = mapVendors(map, listVendors(showId), away);
  const base = `/shows/${slug}`;
  return (
    <section aria-labelledby="where-title" className="mb-6">
      <h3 id="where-title" className="type-title text-lg">{plural(hits.length, "booth")} to walk to</h3>
      <p className="hidden text-sm text-muted md:block">
        The number on a booth is how many matching cards are there. Sold cards and cards not at the show are left out.
        {elsewhere > 0 && ` ${plural(elsewhere, "more matching card")} ${elsewhere === 1 ? "is" : "are"} with vendors whose booth isn’t on the map.`}
      </p>
      <ul className="relative -mx-4 my-2 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:my-3 md:flex-wrap md:overflow-visible md:p-0">
        {hits.slice(0, LISTED).flatMap((b) => byBooth[b.label].filter((v) => !isNotToday(v.away)).map((v) => (
          <li key={`${b.label}-${v.id}`} className="shrink-0 md:min-w-0 md:shrink">
            <Link href={`${base}/vendors/${v.id}`} className="flex min-h-11 items-center gap-2 rounded-lg border-2 border-line-strong bg-surface px-3 py-1 text-sm font-bold hover:border-ink">
              <span className="type-number text-base">{b.label}</span>
              <span className="min-w-0 max-md:whitespace-nowrap md:wrap-anywhere">{v.name}</span>
              <AwayTag away={v.away} />
              <span className="type-number rounded-full bg-[#171500] px-2 leading-5 text-[#ffe23d]">{plural(booths[b.label], "card")}<span className="sr-only"> matching</span></span>
            </Link>
          </li>
        )))}
        {hits.length > LISTED && <li className="flex min-h-11 shrink-0 items-center px-1 text-sm text-muted">and {hits.length - LISTED} more on the map</li>}
      </ul>
      <MapFold>
        <FloorMapView
          // A new search starts the map over at its first match.
          key={JSON.stringify(booths)}
          map={map} vendors={byBooth} matches={booths} base={base} maxHeight="max-h-72 md:max-h-96"
        />
      </MapFold>
    </section>
  );
}

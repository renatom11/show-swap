import Link from "@/components/Link";
import { AwayTag } from "@/components/away/AwayTag";
import { FloorMapView } from "@/components/floormap/FloorMapView";
import { MapFold } from "./MapFold";
import { mapVendors } from "@/components/floormap/vendors";
import { deskOnMap } from "@/components/desk";
import { isNoBooth } from "@/lib/floormap";
import { isNotToday } from "@/lib/away";
import { plural } from "@/components/format";
import { getShow, getShowMap, listVendors, searchShowTables, type BoothBreak, type ShowSearch } from "@/lib/data";

const LISTED = 6;
const list = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** On the show page while a search is active: every table that has matching cards, also one whose number the map does not have. Nothing without a map or a match. */
export function SearchMap({ showId, slug, filters, away, word = "card" }: { showId: number; slug: string; filters: ShowSearch; away: ReadonlyMap<number, BoothBreak>; /** What they are: "pack". */ word?: string }) {
  const map = getShowMap(showId);
  if (!map) return null;
  const { booths, off } = searchShowTables(showId, map, filters);
  const hits = map.booths.filter((b) => booths[b.label]).sort((a, b) => booths[b.label] - booths[a.label]);
  if (!hits.length && !off.length) return null;
  const vendors = listVendors(showId), { byBooth } = mapVendors(map, vendors, away), names = new Map(vendors.map((v) => [v.id, v.name]));
  const base = `/shows/${slug}`, noNumber = off.filter((o) => isNoBooth(o.booth)), wrong = [...new Set(off.map((o) => o.booth).filter((b) => !isNoBooth(b)))], desk = off.length > 0 && (getShow(showId)?.help_desk || deskOnMap(showId).drawn);
  return (
    <section aria-labelledby="where-title" className="mb-6">
      <h3 id="where-title" className="type-title text-lg">{plural(hits.length + off.length, off.some((o) => isNoBooth(o.booth)) ? "table" : "booth")} to walk to</h3>
      <p className="hidden text-sm text-muted md:block">
        The number on a booth is how many matching cards are there. Sold cards and cards not at the show are left out.
      </p>
      <ul className="relative -mx-4 my-2 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:my-3 md:flex-wrap md:overflow-visible md:p-0">
        {hits.slice(0, LISTED).flatMap((b) => byBooth[b.label].filter((v) => !isNotToday(v.away)).map((v) => (
          <li key={`${b.label}-${v.id}`} className="shrink-0 md:min-w-0 md:shrink">
            <Link href={`${base}/vendors/${v.id}`} className="flex min-h-11 items-center gap-2 rounded-lg border-2 border-line-strong bg-surface px-3 py-1 text-sm font-bold hover:border-ink">
              <span className="type-number text-base">{b.label}</span>
              <span className="min-w-0 max-md:whitespace-nowrap md:wrap-anywhere">{v.name}</span>
              <AwayTag away={v.away} />
              <span className="type-number rounded-full bg-[#171500] px-2 leading-5 text-[#ffe23d]">{plural(booths[b.label], word)}<span className="sr-only"> matching</span></span>
            </Link>
          </li>
        )))}
        {off.map((o) => (
          <li key={`off-${o.id}-${o.booth}`} className="shrink-0 md:min-w-0 md:shrink">
            <Link href={`${base}/vendors/${o.id}`} className="flex min-h-11 items-center gap-2 rounded-lg border-2 border-dashed border-line-strong bg-surface px-3 py-1 text-sm font-bold hover:border-ink">
              {!isNoBooth(o.booth) && <span className="type-number text-base">{o.booth}</span>}
              <span className="min-w-0 max-md:whitespace-nowrap md:wrap-anywhere">{names.get(o.id)}</span>
              <AwayTag away={away.get(o.id)} />
              <span className="type-number rounded-full bg-[#171500] px-2 leading-5 text-[#ffe23d]">{plural(o.count, word)}<span className="sr-only"> matching</span></span>
            </Link>
          </li>
        ))}
        {hits.length > LISTED && <li className="flex min-h-11 shrink-0 items-center px-1 text-sm text-muted">and {hits.length - LISTED} more on the map</li>}
      </ul>
      {off.length > 0 && (
        <p className="mb-2 leading-snug wrap-anywhere">
          {noNumber.length > 0 && <>{list(noNumber.map((o) => names.get(o.id)!))} {noNumber.length === 1 ? "has" : "have"} not given a booth number. </>}
          {wrong.length > 0 && <>{list(wrong)} {wrong.length === 1 ? "is" : "are"} not on the map. </>}
          Ask at the {desk ? "help desk" : "entrance"}.
        </p>
      )}
      {hits.length > 0 && <MapFold>
        <FloorMapView
          // A new search starts the map over at its first match.
          key={JSON.stringify(booths)}
          map={map} vendors={byBooth} matches={booths} base={base} maxHeight="max-h-72 md:max-h-96"
        />
      </MapFold>}
    </section>
  );
}

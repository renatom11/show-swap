// Above the cards of a search at a show: the booth, the vendor or the place that the words name (src/lib/search/place.ts). Small, so that the
// number of cards under it is still on the first screen. The show page and the copy on a phone draw the same.
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { cx } from "@/components/cx";
import { HOW_TO_WALK, wayHref } from "@/components/floormap/way";
import Link from "@/components/Link";
import { isNotToday } from "@/lib/away";
import { LANDMARK_LABEL, boothIndex, boothKey, matchBooths, type FloorMap } from "@/lib/floormap";
import type { KindTable } from "@/lib/kids/types";
import type { Place, PlaceVendor } from "@/lib/search/place";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const NAMED = 6;

export interface PlaceAnswerProps {
  place: Place;
  map: FloorMap | null;
  slug: string;
  away: (v: PlaceVendor) => Away | undefined;
  /** Asked for when the words were about kids. */
  kids: () => readonly KindTable[];
  /** There is no signal: the help page cannot be opened. */
  saved?: boolean;
  className?: string;
}
export function PlaceAnswer({ place: p, map, slug, away, kids, saved, className }: PlaceAnswerProps) {
  const base = `/shows/${slug}`, index = boothIndex(map?.booths.map((b) => b.label) ?? []);
  const has = p.mark && map?.landmarks.some((m) => m.kind === p.mark), glad = p.kids ? kids() : [];
  const walk = (to: string) => <Link href={wayHref(slug, to)} className={LINK}>{HOW_TO_WALK}</Link>;
  return (
    <section id="in-the-hall" aria-label="In the hall" className={cx("max-w-2xl divide-y divide-line rounded-xl border-2 border-line-strong bg-surface px-4 py-1", className)} data-place>
      {p.mark && (
        <div className="flex flex-wrap items-center gap-x-4 py-1">
          <p className="min-w-0"><b className="text-lg">{p.exit ? "Exit" : LANDMARK_LABEL[p.mark]}</b>{p.exit && has && " The map only shows the entrance."}{!has && ` ${map ? "Not on this show’s map" : "This show has no floor map here"}. Ask at the entrance.`}</p>
          {has && walk(p.mark)}
        </div>
      )}
      {p.kids && (
        <div className="py-1">
          <p className="leading-snug"><b>{glad.length ? `${glad.length === 1 ? "One table is" : `${glad.length} tables are`} glad to see kids` : "No table here has said yet that it is glad to see kids"}</b>{glad.length > 0 && `: ${glad.slice(0, NAMED).map((t) => t.booth || t.name).join(", ")}${glad.length > NAMED ? " and more" : ""}`}</p>
          {glad.length > 0 && <Link href={`${base}/kids?tables=1`} className={LINK}>See them, and who trades</Link>}
        </div>
      )}
      {p.help && (saved ? <p className="py-2 leading-snug"><b>Lost something, or a problem?</b> Ask at the entrance.</p> : <Link href={`${base}/help`} className={LINK}>Lost something, or a problem? What to do</Link>)}
      {p.booth && !p.vendors.length && (
        <div className="flex flex-wrap items-center gap-x-4 py-1"><p><b className="type-number mr-2 text-xl"><span className="sr-only">Booth </span>{p.booth}</b> Not on ShowSwap yet</p>{walk(p.booth)}</div>
      )}
      {p.vendors.map((v) => {
        // A vendor with two tables is asked for at the one that was typed.
        const to = p.booth && index.has(boothKey(p.booth)) ? p.booth : matchBooths(v.booth, index)[0], gone = away(v);
        return (
          <div key={v.id} className="py-1">
            <p className="flex flex-wrap items-center gap-x-3">
              <span className="type-number text-xl"><span className="sr-only">Booth </span>{p.booth || v.booth || "TBA"}</span>
              <Link href={`${base}/vendors/${v.id}`} className={cx(LINK, "min-w-0 text-lg")}><span className="min-w-0 wrap-anywhere">{v.name}</span></Link>
              <AwayTag away={gone} />
              {to && !isNotToday(gone) && walk(to)}
            </p>
          </div>
        );
      })}
    </section>
  );
}

/** The same in one sentence, for whoever hears the page. */
export const placeSays = (p: Place): string =>
  p.vendors.length ? p.vendors.map((v) => `${v.name}, booth ${p.booth || v.booth || "to be announced"}`).join("; ") : p.booth ? `Booth ${p.booth}` : p.mark ? (p.exit ? "Exit" : LANDMARK_LABEL[p.mark]) : p.kids ? "Tables glad to see kids" : "Lost something, or a problem?";

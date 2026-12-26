// The way to one place, drawn as on My walk and in words, from the entrance or from wherever somebody says they are. The page with signal (src/app/shows/[slug]/way) and the
// copy on a phone draw the same.
import type { ReactNode } from "react";
import { describeBooth, type FloorMap } from "@/lib/floormap";
import { wayTo } from "@/lib/route/say";
import { kindOf, spotName, spotOf } from "@/lib/route/spot";
import { NOT_THIS_WAY, readSpot, spotParam } from "@/lib/search/place";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { SayAloud } from "@/components/aloud";
import { AwayLine, type Away } from "@/components/away/AwayTag";
import { backWords } from "@/lib/away";
import Link from "@/components/Link";
import { LINK, PlaceLinks } from "./PlaceLinks";

const DOOR = spotOf("entrance");
/** `to`: as readSpot() gives it. `asked`: what they typed as where they are. `form`: gets the label and the start of its field. */
export function WayTo({ map, slug, to, asked, who, away, form }: { map: FloorMap; slug: string; to: string; asked: string; who: string; /** The tables there that nobody is at now. A name only where another table is there as well. */ away: readonly { name: string; away: Away }[]; form: (label: string, value: string) => ReactNode }) {
  const read = asked ? readSpot(asked, map) : "", at = read || (to === DOOR ? "" : DOOR), there = at === to;
  // From the entrance is what a route does by itself.
  const way = at && !there ? wayTo(map, at === DOOR ? "" : at, to) : null, place = kindOf(to), name = spotName(to);
  return (
    <>
      <h1 className="type-display text-heading wrap-anywhere">To {place ? name : `booth ${to}`}</h1>
      {to === DOOR && <p className="mt-2 text-lg leading-snug font-bold">{NOT_THIS_WAY}</p>}
      {away.map((v) => <AwayLine key={v.name} {...v} />)}
      {who && <p className="mt-1 text-lg leading-snug wrap-anywhere">{who}</p>}
      {asked && <SayAloud at="way-answer" text={`${away.map((v) => `${v.name && `${v.name}: `}${backWords(v.away.about)}. `).join("")}${read ? `You are at ${spotName(read)}.` : `There is no booth “${asked}” on the map.${at ? " This is the way from the entrance:" : ""}`} ${there ? place ? "This is the place." : "This is the table." : way?.steps[0] ?? ""}`.trim()} />}
      {way && <div className="mt-4"><WalkMap showId={0} map={map} live={false} done={[]} start={way.start && { ...way.start, label: spotName(way.start.label) }} only={place ? "" : to} stops={[{ number: 1, booth: to, path: way.path }]} /></div>}
      <div id="way-answer" className="mt-4 text-lg leading-snug" data-way>
        {read && <p className="font-bold">You are at {spotName(read)}.</p>}
        {asked && !read && <p className="font-bold text-danger-text wrap-anywhere">There is no booth “{asked}” on the map.{at && " This is the way from the entrance:"}</p>}
        {there ? <p>{place ? "This is the place." : "This is the table."}</p>
          : !at ? <p>Type the number on a table near you, and you get the way back.</p>
          : way ? <ol className="mt-2 list-decimal space-y-2 pl-[1.4em]" data-directions>{way.steps.map((s, i) => <li key={i} className="wrap-anywhere">{s}</li>)}</ol>
          : <p>{read ? "The map shows no way to walk there from here." : "The map does not show where people come in. Type a booth you stand at."}</p>}
        {/* One stretch has said it already. */}
        {way?.paces && way.steps.length > 2 ? <p className="mt-2 text-muted">About {way.paces} steps in all.</p> : null}
      </div>
      {form(`${read ? "Somewhere else now" : "Already inside"}? Type the number on a table near you${map.landmarks.some((m) => m.kind !== "entrance") ? ", or a place like “food”" : ""}`, read ? "" : asked)}
      {!place && <p className="mt-4 text-muted">{describeBooth(map, to)}</p>}
      <PlaceLinks map={map} slug={slug} not={place} from={read ? spotParam(read) : ""} title="Ways to other places" className="mt-4" />
      <p><Link href={`/shows/${slug}/map${place ? "" : `?booth=${encodeURIComponent(to)}`}`} className={LINK}>Open the floor map</Link></p>
    </>
  );
}

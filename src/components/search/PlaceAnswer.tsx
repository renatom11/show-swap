// Above the cards of a search at a show: the booth, the vendor or the place that the words name (src/lib/search/place.ts). Small, so that the
// number of cards under it is still on the first screen. The show page and the copy on a phone draw the same.
import { AwayTag, type Away } from "@/components/away/AwayTag";
import { cx } from "@/components/cx";
import { HOW_TO_WALK, wayHref } from "@/components/floormap/way";
import Link from "@/components/Link";
import { isNotToday } from "@/lib/away";
import { LANDMARK_LABEL, boothIndex, boothKey, matchBooths, type FloorMap } from "@/lib/floormap";
import { FairNumber } from "@/components/FairNumber";
import { NamesASum } from "@/components/NamesASum";
import { SoldCards } from "@/components/search/SoldLately";
import type { KindTable } from "@/lib/kids/types";
import { SHOW_STAFF, STAFF_HASH } from "@/lib/across/cant-talk";
import { BOTHERED, LEAVE, LEAVING, NOT_THIS_WAY, SORRY, TOGETHER, URGENT, serves, urgentOf, type Place, type PlaceVendor } from "@/lib/search/place";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const NAMED = 6;

export interface PlaceAnswerProps {
  place: Place;
  map: FloorMap | null;
  slug: string;
  away: (v: PlaceVendor) => Away | undefined;
  /** Asked for when the words were about kids. */
  kids: () => readonly KindTable[];
  /** Tables with boxes, when the words were about those. */
  boxes: () => readonly PlaceVendor[];
  /** When the doors open and close, in words. "" when nobody has said. */
  hours?: string;
  /** There is no signal: the help page cannot be opened. */
  saved?: boolean;
  className?: string;
}
export function PlaceAnswer({ place: p, map, slug, away, kids, boxes, hours, saved, className }: PlaceAnswerProps) {
  const now = p.child || p.hurt || p.bothered ? URGENT[urgentOf(p)] : null;
  const base = `/shows/${slug}`, index = boothIndex(map?.booths.map((b) => b.label) ?? []);
  const has = p.mark && map?.landmarks.some((m) => m.kind === p.mark), glad = p.kids ? kids() : [], dig = p.boxes ? boxes() : [];
  const walk = (to: string) => <Link href={wayHref(slug, to)} className={LINK}>{HOW_TO_WALK}</Link>;
  const digAt = (t: PlaceVendor) => <li key={t.id}><Link href={saved ? `${base}/vendors/${t.id}` : `${base}/dig/${t.id}`} className={LINK}><span className="min-w-0 wrap-anywhere">{t.booth && `${t.booth}: `}{t.name}</span></Link></li>;
  return (
    <section id="in-the-hall" aria-label="In the hall" className={cx("max-w-2xl divide-y divide-line rounded-xl border-2 border-line-strong bg-surface px-4 py-1", className)} data-place>
      {now && (
        <div className="py-2 text-lg leading-snug" data-child>
          <h2 className="type-title text-xl">{now.title}</h2>
          <p className="mt-1"><b>{now.first}{p.foundChild ? "." : ","}</b>{!p.foundChild && ` or to the ${map?.landmarks.some((m) => m.kind === "help") ? "help desk" : "entrance"}.`} {now.then}</p>
          {now.more && <p className="mt-1">{now.more}</p>}
        </div>
      )}
      {p.leave && (
        <div className="py-2 text-lg leading-snug" data-leave>
          <h2 className="type-title text-xl">{LEAVE.title}</h2>
          {LEAVE.lines.map((l) => <p key={l} className="mt-1">{l}</p>)}
          <p className="mt-1 font-bold">{LEAVE.last}</p>
        </div>
      )}
      {p.exit && <p className="py-2 text-lg leading-snug font-bold">{NOT_THIS_WAY}</p>}
      {p.mark && (
        <div className="flex flex-wrap items-center gap-x-4 py-1">
          <p className="min-w-0"><b className="text-lg">{p.exit ? "The way out" : LANDMARK_LABEL[p.mark]}</b>{p.exit && has && " is the entrance."}{!has && ` ${map ? "Not on this show’s map" : "This show has no floor map here"}. Ask at the entrance.`}</p>
          {has && walk(p.mark)}
        </div>
      )}
      {p.kids && (
        <div className="py-1">
          <p className="leading-snug"><b>{glad.length ? `${glad.length === 1 ? "One table is" : `${glad.length} tables are`} glad to see kids` : "No table here has said yet that it is glad to see kids"}</b>{glad.length > 0 && `: ${glad.slice(0, NAMED).map((t) => t.booth || t.name).join(", ")}${glad.length > NAMED ? " and more" : ""}`}</p>
          {glad.length > 0 && <Link href={`${base}/kids?tables=1`} className={LINK}>See them, and who trades</Link>}
        </div>
      )}
      {p.help && !((now || p.leave) && saved) && (saved ? <p className="py-2 leading-snug"><b>{p.sorry ? "Sorry about a trade?" : "Lost something, or a problem?"}</b> Ask at the {p.sorry ? "table" : "entrance"}.</p> : <Link href={`${base}/help${p.bothered ? `#${BOTHERED}` : p.leave ? `#${LEAVING}` : p.sorry ? `#${SORRY}` : ""}`} className={LINK}>{now ? "More, and where the help desk is" : p.leave ? "The same on the help page" : p.sorry ? "Sorry about a trade? What to do" : "Lost something, or a problem? What to do"}</Link>)}
      {/* The help page is not in the copy; the screen for the staff is. */}
      {saved && p.help && !p.leave && !p.sorry && <a href={STAFF_HASH} className={LINK}>{SHOW_STAFF}</a>}
      {p.meet && (saved ? <p className="py-2 leading-snug"><b>Here together?</b> To split the hall you need signal. The place where you meet is on your saved walk.</p> : <Link href={`${base}/together`} className={LINK}>{TOGETHER}</Link>)}
      {p.hours && <p className="py-2 leading-snug"><b>Door times:</b> {hours || (saved ? "not in this saved copy. Ask at the entrance." : "the organizer has not said. Ask at the entrance.")}</p>}
      {p.worth && <div className="py-2 leading-snug">{p.sum && <NamesASum open />}<b className="block text-lg">What is a card worth?</b><FairNumber className="mt-1" />{!saved && <SoldCards className="mt-1" />}{!p.sum && <NamesASum className="mt-1" />}</div>}
      {p.gift && (
        <div className="py-1">
          <p className="leading-snug"><b>A present?</b> Add a name to your search, or what you want to spend: “Pikachu under $40”.</p>
          <Link href={`${base}?q=under+40+dollars`} className={LINK}>See what goes for $40 or less</Link>
        </div>
      )}
      {p.sell && (saved ? <p className="py-2 leading-snug"><b>Found a box of cards, or selling yours?</b> The page that says who to show them to needs signal.</p> : (
        <div className="py-1">
          <p className="leading-snug"><b>Found a box of cards, or selling yours?</b> A few plain questions, and the tables to show them to. No account needed.</p>
          <p className="flex flex-wrap gap-x-4"><Link href={`${base}/sell/box`} className={LINK}>I found a box</Link><Link href={`${base}/sell`} className={LINK}>Sell or trade my cards</Link></p>
        </div>
      ))}
      {p.boxes && (
        <div className="py-1">
          <p className="leading-snug">{dig.length ? <><b>Boxes to dig through.</b> These tables say what is in theirs. Prices are not on ShowSwap: ask at the table.</> : <><b>No table here has said yet what is in its boxes.</b> Many bring some all the same: ask when you walk past.</>}</p>
          {dig.length > 0 && <ul>{dig.slice(0, NAMED).map(digAt)}</ul>}
          {dig.length > NAMED && <details><summary className="w-fit min-h-11 content-center font-bold underline decoration-2 underline-offset-4">{dig.length - NAMED} more</summary><ul>{dig.slice(NAMED).map(digAt)}</ul></details>}
        </div>
      )}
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
            {serves(v) && <p className="pb-2 leading-snug wrap-anywhere">“{serves(v)}”</p>}
          </div>
        );
      })}
    </section>
  );
}

/** The same in one sentence, for whoever hears the page. */
export const placeSays = (p: Place): string =>
  p.child || p.hurt || p.bothered ? `${URGENT[urgentOf(p)].title} ${URGENT[urgentOf(p)].first}` : p.leave ? `${LEAVE.title}. ${LEAVE.lines.join(" ")} ${LEAVE.last}` : p.mark || p.help ? (p.exit ? `${NOT_THIS_WAY} Going home, the way out is the entrance` : p.mark ? [LANDMARK_LABEL[p.mark], ...p.vendors.filter(serves).map((v) => `${v.name}, booth ${v.booth}`)].join("; ") : p.sorry ? "Sorry about a trade?" : "Lost something, or a problem?") : p.vendors.length ? (p.boxes ? "Boxes to dig through; " : "") + p.vendors.map((v) => `${v.name}, booth ${p.booth || v.booth || "to be announced"}`).join("; ") : p.booth ? `Booth ${p.booth}` : p.kids ? "Tables glad to see kids" : p.worth ? "What is a card worth? Look at what the same card sold for lately" : p.gift ? "A present? Add a name, or what you want to spend" : p.sell ? "Found a box of cards, or selling yours?" : p.boxes ? "Boxes to dig through" : p.meet ? TOGETHER : p.hours ? "Door times" : "";

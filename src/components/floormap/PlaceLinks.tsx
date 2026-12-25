import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { LANDMARKS, type FloorMap, type LandmarkKind } from "@/lib/floormap";
import { wayHref } from "./way";

export const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

/** The restrooms, the food and the other places on a map, each a link to the way there in words. */
export function PlaceLinks({ map, slug, title, not, from = "", className }: { map: FloorMap; slug: string; title: string; not?: LandmarkKind | null; /** Where they are. "": the entrance. */ from?: string; className?: string }) {
  const places = LANDMARKS.filter((l) => l.kind !== not && map.landmarks.some((m) => m.kind === l.kind));
  if (!places.length) return null;
  return (
    <nav aria-label={title} className={cx("flex flex-wrap items-center gap-x-4", className)} data-places>
      <span className="text-muted">{title}:</span>
      {places.map((l) => <Link key={l.kind} href={`${wayHref(slug, l.kind)}${from && `&from=${encodeURIComponent(from)}`}`} className={LINK}>{l.label}</Link>)}
    </nav>
  );
}

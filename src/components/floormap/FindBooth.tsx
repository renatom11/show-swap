import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { boothIndex, describeBooth, matchBooths, type FloorMap } from "@/lib/floormap";
import { BoothShape, HallShape, UNIT } from "./shapes";
import { HOW_TO_WALK, wayHref } from "./way";

export interface FindBoothProps {
  /** Null: the show has no map, and nothing is shown. */
  map: FloorMap | null;
  /** What the vendor typed as their booth. Nothing is shown when it is not on the map. */
  booth: string;
  slug: string;
  /** Words beside the picture on a wide screen. */
  wide?: boolean;
  className?: string;
}

/** A small picture of the whole hall with one vendor's booth marked, linking to the full map. */
export function FindBooth({ map, booth, slug, wide, className }: FindBoothProps) {
  if (!map) return null;
  const labels = matchBooths(booth, boothIndex(map.booths.map((b) => b.label)));
  if (!labels.length) return null;
  const mine = map.booths.filter((b) => labels.includes(b.label));
  const name = labels.length === 1 ? `booth ${labels[0]}` : `booths ${labels.join(", ")}`;
  const href = `/shows/${slug}/map?booth=${encodeURIComponent(labels[0])}`;
  const W = map.cols * UNIT;
  // The marker is a share of the drawing's width, so it reads the same in a hall of any size.
  const size = W / 13;
  const at = { x: mine.reduce((n, b) => n + b.x + 0.5, 0) / mine.length * UNIT, y: Math.min(...mine.map((b) => b.y)) * UNIT };
  const text = labels.length === 1 ? labels[0] : `${labels[0]} +${labels.length - 1}`;
  const w = size * (0.9 + text.length * 0.56);
  const h = size * 1.5;
  const above = at.y > h + size * 0.5;
  const x = Math.min(Math.max(at.x, w / 2 + 2), W - w / 2 - 2);
  const boxY = above ? at.y - h - size * 0.4 : at.y + UNIT + size * 0.4;
  const tip = above ? at.y : at.y + UNIT;
  const base = above ? boxY + h - 1 : boxY + 1;
  return (
    <section className={cx("rounded-xl border border-line bg-surface p-4", wide && "md:flex md:items-center md:gap-8", className)}>
      <div className={wide ? "md:w-64 md:shrink-0" : undefined}>
      <h2 className="type-title text-lg">Find {name}</h2>
      {labels.length === 1 && <p className="mt-0.5 text-sm text-muted">{describeBooth(map, labels[0])}</p>}
        <p className="flex flex-wrap gap-x-5 text-sm">
          <Link href={wayHref(slug, labels[0])} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{HOW_TO_WALK}</Link>
          <Link href={href} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Open the floor map</Link>
        </p>
      </div>
      {/* The same link again, as a big target. */}
      <Link href={href} tabIndex={-1} aria-hidden="true" className={cx("mt-1 block min-w-0 rounded-lg", wide && "md:mt-0 md:flex-1")}>
        <svg viewBox={`0 0 ${W} ${map.rows * UNIT}`} className="mx-auto max-h-64 w-full" aria-hidden="true">
          <HallShape map={map} big />
          {map.booths.map((b) => (
            <rect
              key={b.label} x={b.x * UNIT + 1} y={b.y * UNIT + 1} width={UNIT - 2} height={UNIT - 2} rx={2.5}
              className="fill-surface stroke-line-strong" strokeWidth={1}
            />
          ))}
          {mine.map((b) => (
            <g key={b.label} transform={`translate(${b.x * UNIT} ${b.y * UNIT})`}><BoothShape label="" tone="hit" /></g>
          ))}
          <g className="fill-ink">
            <path d={`M${at.x} ${tip}L${at.x - size * 0.4} ${base}H${at.x + size * 0.4}Z`} />
            <rect x={x - w / 2} y={boxY} width={w} height={h} rx={size * 0.3} />
          </g>
          <text x={x} y={boxY + h / 2} dy={size * 0.38} textAnchor="middle" fontSize={size * 1.1} className="type-number fill-bg">{text}</text>
        </svg>
      </Link>
    </section>
  );
}

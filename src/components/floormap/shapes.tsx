import { cx } from "@/components/cx";
import { LANDMARK_LABEL, type FloorMap, type Landmark } from "@/lib/floormap";

/** Drawing units per square of the hall. */
export const UNIT = 20;

export type BoothTone = "plain" | "vendor" | "hit" | "away" | "next" | "after";

const TONE: Record<BoothTone, { box: string; text: string }> = {
  plain: { box: "fill-surface stroke-line-strong", text: "fill-muted" },
  vendor: { box: "fill-primary stroke-primary", text: "fill-on-primary" },
  // The same yellow in both themes, always with a dark edge.
  hit: { box: "fill-[#ffe23d] stroke-[#171500]", text: "fill-[#171500]" },
  // Told apart without any colour: an outline with nothing in it, and a thick edge.
  away: { box: "fill-transparent stroke-ink", text: "fill-ink" },
  next: { box: "fill-[#ffe23d] stroke-[#171500]", text: "fill-[#171500]" },
  // Not the first to go to: the other way round, as the later stops on the map of the walk.
  after: { box: "fill-[#171500] stroke-[#ffe23d]", text: "fill-[#ffe23d]" },
};

const WIDTH: Partial<Record<BoothTone, number>> = { hit: 2, away: 1.5, next: 3, after: 2 };
/** One booth square, drawn at the origin of the group it is put in. */
export function BoothShape({ label, tone, count, dashed }: { label: string; tone: BoothTone; count?: number; dashed?: boolean }) {
  const t = TONE[tone];
  const size = Math.min(8.5, 30 / Math.max(3, label.length));
  const counted = count !== undefined;
  return (
    <>
      <rect
        x={1} y={1} width={UNIT - 2} height={UNIT - 2} rx={2.5}
        className={t.box} strokeWidth={WIDTH[tone] ?? 1} strokeDasharray={dashed ? "2.5 2" : undefined}
      />
      <text x={UNIT / 2} y={UNIT / 2 + size * 0.36 + (counted ? 2.5 : 0)} textAnchor="middle" fontSize={size} className={cx("type-number", t.text)}>
        {label}
      </text>
      {counted && (
        <g transform={`translate(${UNIT - 3} 3)`}>
          <circle r={6} className="fill-[#171500] stroke-[#ffe23d]" strokeWidth={1} />
          <text y={2.7} textAnchor="middle" fontSize={count > 99 ? 5.5 : 7.5} className="type-number fill-[#ffe23d]">{count > 99 ? "99+" : count}</text>
        </g>
      )}
    </>
  );
}

/** A landmark, drawn at the origin of the group it is put in. Its name is turned when the shape is taller than wide. */
export function LandmarkShape({ mark, big, selected }: { mark: Pick<Landmark, "kind" | "w" | "h">; big?: boolean; selected?: boolean }) {
  const w = mark.w * UNIT;
  const h = mark.h * UNIT;
  const name = LANDMARK_LABEL[mark.kind];
  const along = Math.max(w, h);
  const across = Math.min(w, h);
  const size = Math.min(big ? 16 : 11, across * 0.62, (along - 4) / (name.length * 0.58));
  return (
    <>
      <rect
        x={1} y={1} width={w - 2} height={h - 2} rx={4} strokeWidth={selected ? 2 : 1}
        className={selected ? "fill-[#ffe23d] stroke-[#171500]" : "fill-pc-bg stroke-pc-fg/40"}
      />
      <text
        x={w / 2} y={h / 2} dy={size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700}
        transform={h > w ? `rotate(-90 ${w / 2} ${h / 2})` : undefined}
        className={selected ? "fill-[#171500]" : "fill-pc-fg"}
      >
        {name}
      </text>
    </>
  );
}

/** The floor of the hall, its walls and its landmarks. */
export function HallShape({ map, big }: { map: FloorMap; big?: boolean }) {
  return (
    <>
      <rect width={map.cols * UNIT} height={map.rows * UNIT} rx={6} className="fill-sunken" />
      {map.landmarks.map((m, i) => (
        <g key={i} transform={`translate(${m.x * UNIT} ${m.y * UNIT})`}><LandmarkShape mark={m} big={big} /></g>
      ))}
    </>
  );
}

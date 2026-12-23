import { LEVEL_WORD, type CrowdLevel } from "@/lib/crowd";
import { UNIT } from "./shapes";

/** One stretch of aisle and how full it is, as crowdOn() in the data layer gives it. */
export interface CrowdSpot { cells: readonly (readonly [x: number, y: number])[]; level: CrowdLevel }

/** Dots on one square, in units of it: a few, more, and shoulder to shoulder. The number says it, so the color does not have to. */
const DOTS: Record<CrowdLevel, readonly (readonly [number, number])[]> = {
  1: [[0.5, 0.5]],
  2: [[0.25, 0.3], [0.7, 0.28], [0.32, 0.74], [0.77, 0.72]],
  3: [0.17, 0.5, 0.83].flatMap((y) => [0.17, 0.5, 0.83].map((x) => [x, y] as const)),
};
const SIZE: Record<CrowdLevel, number> = { 1: 0.09, 2: 0.1, 3: 0.11 };
const FLOOR: Record<CrowdLevel, string> = { 1: "fill-reserved-bg/25", 2: "fill-reserved-bg/50", 3: "fill-reserved-bg/80" };

function Dots({ level, x, y }: { level: CrowdLevel; x: number; y: number }) {
  return DOTS[level].map(([dx, dy]) => <circle key={`${dx}-${dy}`} cx={(x + dx) * UNIT} cy={(y + dy) * UNIT} r={SIZE[level] * UNIT} />);
}

/** Crowds on the floor of the hall. Goes under booths and routes. `cols`: seen whole on a phone, a wide hall needs bigger words. */
export function CrowdShape({ areas, cols, words = true }: { areas: readonly CrowdSpot[]; cols: number; words?: boolean }) {
  const size = Math.max(9, Math.min(13, cols * 0.42));
  return (
    <g aria-hidden="true" data-crowd>
      {areas.map((a, i) => (
        <g key={i} data-level={a.level}>
          {a.cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x * UNIT} y={y * UNIT} width={UNIT} height={UNIT} className={FLOOR[a.level]} />)}
          <g className="fill-reserved-fg/55">{a.cells.map(([x, y]) => <Dots key={`${x}-${y}`} level={a.level} x={x} y={y} />)}</g>
        </g>
      ))}
      {words && areas.filter((a) => a.level === 3).map((a, i) => {
        const xs = a.cells.map(([x]) => x), ys = a.cells.map(([, y]) => y);
        const [x, y] = [((Math.min(...xs) + Math.max(...xs) + 1) / 2) * UNIT, ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * UNIT];
        const word = LEVEL_WORD[3];
        const upright = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
        const w = word.length * size * 0.62 + 8;
        return (
          <g key={i} transform={`translate(${x} ${y})${upright ? " rotate(-90)" : ""}`}>
            <rect x={-w / 2} y={-size * 0.7} width={w} height={size * 1.4} rx={size * 0.7} className="fill-reserved-fg" />
            <text y={size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700} className="fill-reserved-bg">{word}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Lines for the key of a map: only the levels that are on it. */
export function CrowdKey({ areas }: { areas: readonly CrowdSpot[] }) {
  return ([1, 2, 3] as const).filter((l) => areas.some((a) => a.level === l)).map((l) => (
    <li key={l} className="flex items-center gap-1.5">
      <svg aria-hidden="true" viewBox={`0 0 ${UNIT} ${UNIT}`} className="size-4 rounded-sm bg-sunken">
        <rect width={UNIT} height={UNIT} className={FLOOR[l]} />
        <g className="fill-reserved-fg/55"><Dots level={l} x={0} y={0} /></g>
      </svg>
      {LEVEL_WORD[l]}
    </li>
  ));
}

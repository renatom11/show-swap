// The hall from above with the lights down: the same drawing in both themes. Tables on ShowSwap have cards in them; a table that is
// asked about lights up. No hooks in here, so the server draws it too.
import { memo, type CSSProperties } from "react";
import { cx } from "@/components/cx";
import { LANDMARK_LABEL } from "@/lib/floormap";
import { UNIT, pathD, pathLength, type Point, type Scene } from "@/lib/home/scene";

type Hallway = Pick<Scene, "cols" | "rows" | "landmarks" | "plain" | "tables">;

const square = (x: number, y: number, inset: number) => {
  const s = UNIT - inset * 2;
  return `M${x * UNIT + inset} ${y * UNIT + inset}h${s}v${s}h${-s}z`;
};

/** Everything that never changes, as a few long paths: a hall can have hundreds of tables. */
export const Floor = memo(function Floor({ hall }: { hall: Hallway }) {
  const { cols, rows, landmarks, plain, tables } = hall;
  const W = cols * UNIT, H = rows * UNIT;
  let others = "";
  for (let i = 0; i < plain.length; i += 2) others += square(plain[i], plain[i + 1], 2);
  const size = W / 34;
  return (
    <>
      <rect width={W} height={H} rx={8} fill="#08271c" />
      <path d={others} fill="#ffffff" fillOpacity={0.05} stroke="#ffffff" strokeOpacity={0.24} />
      {landmarks.map((m, i) => {
        const [w, h, x, y] = [m.w * UNIT, m.h * UNIT, m.x * UNIT, m.y * UNIT];
        const door = m.kind === "entrance";
        const name = door ? "Door" : LANDMARK_LABEL[m.kind];
        // The way in starts in the middle of the door, so its name stands beside that.
        const beside = Math.floor((m.w - 1) / 2) * UNIT;
        const room = door ? beside - 2 : Math.max(w, h) - 4;
        const fits = Math.max(0, Math.min(size, room / (name.length * 0.6)));
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect x={2} y={2} width={w - 4} height={h - 4} rx={3} fill="#ffffff" fillOpacity={door ? 0.92 : 0.1} />
            <text
              x={door ? beside / 2 + 2 : w / 2} y={h / 2} dy={fits * 0.35} textAnchor="middle" fontSize={fits} fontWeight={700} fill={door ? "#08271c" : "#b9d3c5"}
              transform={h > w && !door ? `rotate(-90 ${w / 2} ${h / 2})` : undefined}
            >
              {name}
            </text>
          </g>
        );
      })}
      <path d={tables.map((t) => square(t.x, t.y, 1)).join("")} fill="#2f8a68" />
      <path d={tables.map((t) => [0, 1, 2].map((i) => `M${t.x * UNIT + 4 + i * 4.4} ${t.y * UNIT + 6}h3.2v8h-3.2z`).join("")).join("")} fill="#d9efe4" />
    </>
  );
});

/** A line from the door that draws itself, with somebody at the end of it. Drawn in CSS, so it needs no script and stands still when motion is reduced. */
export function Way({ path, booth }: { path: readonly Point[]; /** Where it ends, to stop at the edge of the table. */ booth?: { x: number; y: number } }) {
  const d = pathD(path);
  const seconds = Math.min(2.2, 0.5 + pathLength(path) * 0.045);
  const time = { "--walk": `${seconds.toFixed(2)}s` } as CSSProperties;
  const [x, y] = path[path.length - 1];
  const tip = booth ? `L${((x + booth.x) / 2 + 0.5) * UNIT} ${((y + booth.y) / 2 + 0.5) * UNIT}` : "";
  return (
    <g style={time}>
      <path d={d + tip} pathLength={1} className="hall-way" fill="none" stroke="#08271c" strokeWidth={9} strokeLinejoin="round" />
      <path d={d + tip} pathLength={1} className="hall-way" fill="none" stroke="#ffe23d" strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />
      <g className="hall-walker" style={{ offsetPath: `path("${d}")` }}>
        <circle r={7} fill="#ffffff" stroke="#08271c" strokeWidth={2.5} />
      </g>
    </g>
  );
}

/** A stop of a walk: its number stands on the table itself, so that two tables across an aisle do not cover each other. */
export function Stop({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g transform={`translate(${(x + 0.5) * UNIT} ${(y + 0.5) * UNIT})`}>
      <circle r={17} fill="#ffe23d" stroke="#08271c" strokeWidth={3} />
      <text dy={8} textAnchor="middle" fontSize={23} className="type-number" fill="#171500">{n}</text>
    </g>
  );
}

export function Lit({ x, y }: { x: number; y: number }) {
  return (
    <>
      <rect x={x * UNIT - 5} y={y * UNIT - 5} width={UNIT + 10} height={UNIT + 10} rx={7} fill="#ffe23d" fillOpacity={0.28} />
      <rect x={x * UNIT - 1} y={y * UNIT - 1} width={UNIT + 2} height={UNIT + 2} rx={3} fill="#ffe23d" />
    </>
  );
}

/** The number of a table, big enough to read across the hall. A share of the drawing's width, so it is the same in every hall. */
export function Flag({ hall, at, text, from }: { hall: Hallway; at: { x: number; y: number }; text: string; /** The square the way comes from: the flag leans to the other side. */ from?: Point }) {
  const W = hall.cols * UNIT;
  const size = W / 21;
  const w = size * (0.8 + text.length * 0.56), h = size * 1.35;
  const cx0 = (at.x + 0.5) * UNIT;
  const lean = from ? Math.sign(at.x - from[0]) * (w / 2 - UNIT * 0.6) : 0;
  const x = Math.min(Math.max(cx0 + lean, w / 2 + 3), W - w / 2 - 3);
  // Above the table, unless that is outside the hall or on top of the name of something.
  const covers = (top: number) => hall.landmarks.some((m) => m.x * UNIT < x + w / 2 && (m.x + m.w) * UNIT > x - w / 2 && m.y * UNIT < top + h && (m.y + m.h) * UNIT > top);
  const over = at.y * UNIT - h - size * 0.4, under = (at.y + 1) * UNIT + size * 0.4;
  const above = over > 0 && (!covers(over) || covers(under) || under + h > hall.rows * UNIT);
  const y = above ? over : under;
  const [tip, base] = above ? [at.y * UNIT - 1, y + h - 1] : [(at.y + 1) * UNIT + 1, y + 1];
  return (
    <g>
      <path d={`M${cx0} ${tip}L${cx0 - size * 0.35} ${base}H${cx0 + size * 0.35}Z`} fill="#ffffff" />
      <rect x={x - w / 2} y={y} width={w} height={h} rx={size * 0.25} fill="#ffffff" />
      <text x={x} y={y + h / 2} dy={size * 0.36} textAnchor="middle" fontSize={size} className="type-number" fill="#08271c">{text}</text>
    </g>
  );
}

export function HallFrame({ hall, className, children }: { hall: Hallway; className?: string; children: React.ReactNode }) {
  const [W, H] = [hall.cols * UNIT, hall.rows * UNIT];
  return (
    // A deep hall does not push everything else off the screen.
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ maxWidth: `min(100%, calc(70vh * ${(W / H).toFixed(3)}))` }} className={cx("mx-auto block h-auto w-full select-none", className)} aria-hidden="true">
      {children}
    </svg>
  );
}

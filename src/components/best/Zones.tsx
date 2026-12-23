import { cx } from "@/components/cx";
import { ZONES, isCorner, markAt, nextLevel, type Level, type Side } from "@/lib/best/look";

const SAID: Record<Level, string> = { 0: "clean", 1: "a little", 2: "clearly marked" };
const TONE: Record<Level, string> = { 0: "bg-surface", 1: "bg-reserved-bg text-reserved-fg", 2: "bg-danger text-on-danger" };

/** One stroke for a little, a cross for clearly: the color is never the only thing that says it. */
function Mark({ level }: { level: Level }) {
  if (!level) return null;
  return (
    <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" aria-hidden="true">
      <path d={level === 1 ? "M6 18 18 6" : "M6 18 18 6M6 6l12 12"} />
    </svg>
  );
}

/** The card as nine places to tap, laid out like the card in the other hand. */
export function ZonePad({ side, onTap }: { side: Side; onTap: (zone: number, level: Level) => void }) {
  return (
    <div className="mx-auto grid h-[320px] max-h-[46dvh] min-h-[240px] w-full max-w-[272px] grid-cols-[64px_minmax(0,1fr)_64px] grid-rows-[64px_minmax(0,1fr)_64px] gap-1 rounded-2xl border-2 border-line-strong bg-line-strong p-1" data-zones>
      {ZONES.map((name, i) => {
        const level = markAt(side, i);
        return (
          <button
            key={name} type="button" onClick={() => onTap(i, nextLevel(level))} data-zone={i} data-level={level}
            className={cx("grid min-h-0 min-w-0 touch-manipulation place-items-center select-none active:opacity-70", TONE[level], isCorner(i) && ["rounded-tl-xl", "", "rounded-tr-xl", "", "", "", "rounded-bl-xl", "", "rounded-br-xl"][i])}
          >
            <Mark level={level} />
            <span className="sr-only">{name}: {SAID[level]}</span>
          </button>
        );
      })}
    </div>
  );
}

const BOX: [number, number, number, number][] = [
  [0, 0, 16, 16], [17, 0, 26, 16], [44, 0, 16, 16], [0, 17, 16, 50], [17, 17, 26, 50], [44, 17, 16, 50], [0, 68, 16, 16], [17, 68, 26, 16], [44, 68, 16, 16],
];
/** The same, small, for comparing. The words are next to it. */
export function MiniSide({ side, label }: { side: Side | null; label: string }) {
  return (
    <figure className="min-w-0">
      <svg viewBox="-1 -1 62 86" className="block h-auto w-full max-w-16" aria-hidden="true">
        <rect x="-1" y="-1" width="62" height="86" rx="5" className="fill-line-strong" />
        {BOX.map(([x, y, w, h], i) => {
          const level = side ? markAt(side, i) : 0;
          return (
            <g key={i}>
              <rect x={x} y={y} width={w} height={h} rx="2" className={!side ? "fill-sunken" : level === 2 ? "fill-danger" : level === 1 ? "fill-reserved-bg" : "fill-surface"} />
              {level > 0 && <path d={`M${x + w / 2 - 4} ${y + h / 2 + 4}l8 -8${level === 2 ? "m-8 0l8 8" : ""}`} className={level === 2 ? "stroke-on-danger" : "stroke-reserved-fg"} strokeWidth="2.4" strokeLinecap="round" />}
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted">{label}</figcaption>
    </figure>
  );
}

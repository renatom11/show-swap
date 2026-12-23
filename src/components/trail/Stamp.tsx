import { useId, type CSSProperties } from "react";
import { cx } from "@/components/cx";
import { STAMP_PAPER, layerPath, perforated, stampArt, starPath, type StampSubject } from "@/lib/stamp-art";

const W = 100, H = 124;
const EDGE = perforated(W, H, 16, 20);
/** Middle of the picture. */
const CX = 50, CY = 47;

export interface Postmark {
  show: string;
  /** "Dec 23" and "2026". */
  day: string;
  year: string;
  booth: string;
}
export interface StampProps {
  card: StampSubject;
  /** Struck over the stamp once it has been collected. */
  postmark?: Postmark;
  /** Drops onto the page, once. */
  landing?: boolean;
  className?: string;
  style?: CSSProperties;
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * A card's stamp: paper, engraving and postmark, the same in both themes because it is a printed thing.
 * Decorative: put the card's name in text beside it.
 */
export function Stamp({ card, postmark, landing, className, style }: StampProps) {
  const id = useId();
  const art = stampArt(card);
  const name = cut(card.name, 28);
  const under = cut([card.year && !card.set_name.includes(String(card.year)) ? card.year : "", card.set_name].filter(Boolean).join(" "), 34);
  return (
    <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} aria-hidden="true" className={cx("block w-full overflow-visible drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.4)]", landing && "stamp-land", className)} style={style}>
      <path d={EDGE} fill={STAMP_PAPER} />
      <clipPath id={`${id}p`}><rect x={8} y={8} width={84} height={78} /></clipPath>
      <rect x={8} y={8} width={84} height={78} fill={art.tint} />
      <g clipPath={`url(#${id}p)`}>
        <g transform={`translate(${CX} ${CY}) rotate(${art.turn})`}>
          {art.layers.map((l, i) => <path key={i} d={layerPath(l)} fill="none" stroke={l.color === "ink" ? art.ink : art.accent} strokeWidth={l.width} />)}
          <circle r={art.star.r * 1.35} fill={art.ink} />
          <path d={starPath(art.star)} fill={art.tint} />
        </g>
      </g>
      <rect x={8} y={8} width={84} height={78} fill="none" stroke={art.ink} strokeWidth={1.4} />
      <text x={8} y={100} fontSize={Math.max(5.2, Math.min(11, 84 / (name.length * 0.56)))} fill={art.ink} className="type-number">{name}</text>
      <text x={8} y={109.5} fontSize={Math.max(3.6, Math.min(5.6, 84 / (under.length * 0.53)))} fill={art.ink} fontWeight={600}>{under}</text>
      <path d="M8 114.5h84" stroke={art.accent} strokeWidth={1.6} />
      {postmark && <Struck id={`${id}m`} mark={postmark} slant={art.slant} />}
    </svg>
  );
}

function Struck({ id, mark, slant }: { id: string; mark: Postmark; slant: number }) {
  const show = cut(mark.show.toUpperCase(), 30);
  return (
    <g transform={`translate(76 22) rotate(${slant}) scale(0.88)`} fill="none" stroke="#15171c" opacity={0.88}>
      <circle r={23} fill={STAMP_PAPER} stroke="none" opacity={0.7} />
      <circle r={23} strokeWidth={1.3} />
      <circle r={15.2} strokeWidth={0.7} />
      {[-7.5, 0, 7.5].map((y) => <path key={y} d={`M-24 ${y}q-4 -3.4 -8 0t-8 0t-8 0t-8 0`} strokeWidth={1.2} />)}
      <path id={id} d="M0 17.3A17.3 17.3 0 1 1 .01 17.3" stroke="none" />
      <g fill="#15171c" stroke="none" className="type-number" textAnchor="middle">
        <text fontSize={5.6} letterSpacing={0.35}><textPath href={`#${id}`} startOffset="50%">{show}</textPath></text>
        <text y={-1.2} fontSize={8.6}>{mark.day.toUpperCase()}</text>
        <text y={5.4} fontSize={6}>{mark.year}</text>
        {mark.booth && <text y={11} fontSize={4.6}>{cut(mark.booth, 8)}</text>}
      </g>
    </g>
  );
}

/** The empty place a stamp goes. */
export function StampGap({ number, className }: { number?: number; className?: string }) {
  return (
    <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} aria-hidden="true" className={cx("block w-full", className)}>
      <path d={EDGE} fill="currentColor" fillOpacity={0.07} stroke="currentColor" strokeWidth={1} strokeOpacity={0.55} />
      {number !== undefined && <text x={50} y={62} dy="0.36em" fontSize={34} textAnchor="middle" fill="currentColor" fillOpacity={0.75} className="type-number">{number}</text>}
    </svg>
  );
}

const DAY = { month: "short", day: "numeric" } as const;
/** Dated where the show was. */
export function postmark(s: { show_name: string; seen_at: string; booth: string; timezone?: string | null }): Postmark {
  const at = new Date(s.seen_at);
  const timeZone = s.timezone || "America/New_York";
  return {
    show: s.show_name, booth: s.booth, day: new Intl.DateTimeFormat("en-US", { ...DAY, timeZone }).format(at),
    year: new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(at),
  };
}

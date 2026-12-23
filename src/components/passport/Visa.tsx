import { useId } from "react";
import { cx } from "@/components/cx";
import { layerPath, starPath, stampArt } from "@/lib/stamp-art";

export interface VisaProps { show: string; /** "Dec 23" and "2026". */ day: string; year: string; booth: string; className?: string }

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
/** Two lines at most, broken between words. */
function lines(name: string): string[] {
  const words = name.toUpperCase().split(/\s+/);
  if (name.length <= 14 || words.length < 2) return [cut(name.toUpperCase(), 17)];
  let best = 1;
  const width = (i: number) => Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length);
  for (let i = 2; i < words.length; i++) if (width(i) < width(best)) best = i;
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")].map((l) => cut(l, 17));
}

/** Outer edges, 100 by 84, from the middle. */
const FRAMES = [
  "M0 -40a49 40 0 1 1 -.01 0",
  "M-40 -36h80q8 0 8 8v56q0 8 -8 8h-80q-8 0 -8 -8v-56q0 -8 8 -8",
  "M-34 -39h68l14 14v50l-14 14h-68l-14 -14v-50z",
  "M-48 -34h96v22a10 10 0 0 0 0 24v22h-96v-22a10 10 0 0 0 0 -24z",
];

/**
 * A show's entry stamp in a card's passport. The same show always stamps the same mark: its frame, ink and rosette come from
 * its name, drawn with the engraving of the trail's stamps. Decorative: the show, day and booth stand in text beside it.
 */
export function Visa({ show, day, year, booth, className }: VisaProps) {
  const art = stampArt({ name: show, set_name: "", card_number: "", year: null, variant: "", grader: "", grade: "" });
  const id = useId();
  const frame = FRAMES[show.length % FRAMES.length];
  const text = lines(show);
  const size = Math.min(10.5, 74 / (Math.max(...text.map((l) => l.length)) * 0.56));
  return (
    <svg viewBox="-54 -46 108 92" aria-hidden="true" className={cx("block w-full overflow-visible", className)} style={{ rotate: `${art.slant * 0.45}deg` }}>
      <g fill="none" stroke={art.ink}>
        <path d={frame} strokeWidth={2.2} />
        <path d={frame} strokeWidth={0.8} transform="scale(0.915 0.9)" />
        <clipPath id={id}><path d={frame} transform="scale(0.9 0.88)" /></clipPath>
        <g clipPath={`url(#${id})`} opacity={0.22}>
          <g transform={`rotate(${art.turn}) scale(1.1)`}>{art.layers.map((l, i) => <path key={i} d={layerPath(l)} strokeWidth={l.width} />)}</g>
        </g>
      </g>
      <g fill={art.ink} textAnchor="middle" className="type-number">
        {text.map((l, i) => <text key={i} y={(text.length === 1 ? -14 : -19) + i * (size + 1)} fontSize={size}>{l}</text>)}
        <text y={9} fontSize={17} letterSpacing={0.4}>{day.toUpperCase()}</text>
        <text y={21} fontSize={8.5} letterSpacing={1}>{year}{booth && ` · ${cut(booth, 6)}`}</text>
      </g>
      <path d={starPath({ ...art.star, r: 3.4 })} transform="translate(0 28)" fill={art.ink} />
    </svg>
  );
}

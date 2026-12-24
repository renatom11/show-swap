import { cx } from "@/components/cx";
import { cropAt, type CasePhoto, type Spot } from "@/lib/casephoto/spot";

/** The photo around one card, or all of it for several, with a ring on each. The same picture as on the case's page, laid out bigger: nothing more is loaded. */
export function Crop({ photo, spots, ratio = 1.6, alt, className }: { photo: Pick<CasePhoto, "src" | "width" | "height" | "dots">; spots: readonly Spot[]; /** Width to height, around one card. */ ratio?: number; alt: string; className?: string }) {
  const whole = spots.length > 1, wide = whole ? photo.width / photo.height : ratio;
  const { scale, left, top } = whole ? { scale: 100, left: 0, top: 0 } : cropAt(spots[0], photo, wide, photo.dots), high = (scale * wide * photo.height) / photo.width;
  return (
    <span className={cx("relative block overflow-hidden rounded-lg border border-line-strong bg-sunken", className)} style={{ aspectRatio: wide }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt={alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" className="absolute max-w-none" style={{ width: `${scale}%`, height: "auto", left: `${left}%`, top: `${top}%` }} />
      {spots.map((s) => <span key={`${s.x}:${s.y}`} aria-hidden="true" className={cx("absolute -translate-1/2 rounded-full border-[3px] border-[#ffe23d] shadow-[0_0_0_2px_#171500,inset_0_0_0_2px_#171500]", whole ? "size-[36px]" : "aspect-square w-[27%]")} style={{ left: `${left + (s.x / 10_000) * scale}%`, top: `${top + (s.y / 10_000) * high}%` }} />)}
    </span>
  );
}

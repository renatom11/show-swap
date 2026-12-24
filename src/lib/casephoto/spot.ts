// Places in a photo of a case. No database and no browser: the phone and the server have to agree on which card a finger meant.

/** Across and down, in ten thousandths of the photo. */
export interface Spot { x: number; y: number }
/** One card marked in the photo. Both numbers, because the number of a deleted case entry is given to the next one. */
export interface Dot extends Spot { show_card_id: number; card_id: number }
/** What a vendor says about a card they do not list. */
export type Say = "nfs" | "come";
/** `card`: it turned out to be a listed one. */
export type SpotStatus = "open" | "card" | Say;
export interface CasePhoto { id: number; src: string; width: number; height: number; dots: Dot[]; /** Taken again since the dots were set, and nobody has looked whether they still fit. */ check: boolean; /** Answers without a listed card. */ said: (Spot & { say: Say })[] }

/** Which picture it is: a new one in its place has the same id and another address. */
export const pictureOf = (p: Pick<CasePhoto, "src">) => p.src.slice(p.src.lastIndexOf("-") + 1);

export const MAX_CASE_PHOTOS = 4;
export const MAX_DOTS = 200;
export const FULL = 10_000;
/** A card is taller than wide, so up and down counts for less. */
const TALL = 1.4;
type Size = Pick<CasePhoto, "width" | "height">;

/** How far apart, as a part of the photo's longer side. */
export const apart = (a: Spot, b: Spot, { width, height }: Size) => Math.hypot((a.x - b.x) * width, ((a.y - b.y) * height) / TALL) / FULL / Math.max(width, height, 1);

/** From one card to the next, as far as the dots tell: the middle one of the distances to the nearest other dot. */
export function pitch(dots: readonly Spot[], size: Size): number {
  if (dots.length < 3) return 0.12;
  // Every mark of a full photo is held against every question about it, and each time this is the same answer.
  const had = pitches.get(dots);
  if (had && had.n === dots.length && had.of === size) return had.is;
  const near = dots.map((d, i) => Math.min(...dots.map((o, j) => (i === j ? Infinity : apart(d, o, size))))).sort((a, b) => a - b);
  const is = Math.min(0.2, Math.max(0.03, near[near.length >> 1]));
  pitches.set(dots, { n: dots.length, of: size, is });
  return is;
}
const pitches = new WeakMap<readonly Spot[], { n: number; of: Size; is: number }>();
/** A little over half way to the next card: nobody sets a dot exactly in the middle. */
const SAME = 0.6;
/** The dot a tap is on. `least`: 22 pixels on the screen, in the same measure, so that every dot is 44 wide. */
export function dotAt<T extends Spot>(dots: readonly T[], tap: Spot, size: Size, least = 0): T | null {
  const reach = Math.max(least, pitch(dots, size) * SAME);
  let best: T | null = null, far = reach;
  for (const d of dots) { const n = apart(d, tap, size); if (n <= far) { best = d; far = n; } }
  return best;
}
/** Two people who mean the same card do not tap the same point. */
export const sameSpot = (a: Spot, b: Spot, dots: readonly Spot[], size: Size) => apart(a, b, size) <= pitch(dots, size) * SAME;

/** A dot goes on. A card with one copy is in one place, so an older dot of it goes: `many` is how many copies there are. */
export function withDot(photos: readonly { id: number; dots: readonly Dot[] }[], photoId: number, dot: Dot, many = 1): Map<number, Dot[]> {
  const same = (d: Dot) => d.show_card_id === dot.show_card_id;
  let extra = photos.reduce((n, p) => n + p.dots.filter(same).length, 0) + 1 - Math.max(1, many);
  const out = new Map<number, Dot[]>();
  for (const p of photos) {
    const dots = p.dots.filter((d) => !(same(d) && (extra > 0 ? extra-- > 0 : false)));
    if (p.id === photoId) dots.push(dot);
    if (p.id === photoId || dots.length !== p.dots.length) out.set(p.id, dots);
  }
  return out;
}

/** All marks of one photo in one go. A card with one copy that was marked in another photo is not there any more. Only the photos that change. */
export function withDots(photos: readonly { id: number; dots: readonly Dot[] }[], photoId: number, dots: readonly Dot[], many: (showCardId: number) => number): Map<number, Dot[]> {
  let now = photos.map((p) => (p.id === photoId ? { id: p.id, dots: [] as readonly Dot[] } : p));
  for (const d of dots) { const next = withDot(now, photoId, d, many(d.show_card_id)); now = now.map((p) => ({ id: p.id, dots: next.get(p.id) ?? p.dots })); }
  return new Map(now.filter((p) => p.id === photoId || p.dots.length !== photos.find((o) => o.id === p.id)!.dots.length).map((p) => [p.id, [...p.dots]]));
}

/** One sentence each, after "<vendor> says:". */
export const SAYS: Record<Say, string> = { nfs: "Not for sale.", come: "Come and look." };

export interface Crop { left: number; top: number; scale: number }
/** For a frame `ratio` wide to 1 high: how the photo has to lie in it for the card to be in the middle. In percent of the frame. */
export function cropAt(spot: Spot, { width, height }: Size, ratio: number, dots: readonly Spot[] = []): Crop {
  // About three cards across, and never more than the photo has.
  const seen = Math.min(1, Math.max(0.16, (pitch(dots, { width, height }) * 3.4 * Math.max(width, height)) / width));
  const scale = Math.max(1 / seen, width / height / ratio > 1 ? (width / height) / ratio : 1), high = (scale * ratio * height) / width;
  const keep = (at: number, size: number) => Math.min(0, Math.max(1 - size, 0.5 - at * size));
  return { scale: scale * 100, left: keep(spot.x / FULL, scale) * 100, top: keep(spot.y / FULL, high) * 100 };
}

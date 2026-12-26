// What stays under the header while the page scrolls: "Your turn", what became of a tap, the bar of the saved copy, and the organizer's words on a phone that asked for them.
// Together they never take more than a third of the screen, however large the letters are. "Your turn" gets its place first and always stays; the
// others share what it leaves, in this order. Whatever does not fit scrolls with the page. src/components/height.ts measures, this decides.
export const STRIPS = ["--call-h", "--notes-h", "--pocket-h", "--word-h"] as const;
export type Strip = (typeof STRIPS)[number];

/** Pixels for this strip. `taken`: what each of the others has now. */
export function roomFor(strip: Strip, screen: number, taken: (of: Strip) => number): number {
  return Math.max(0, STRIPS.slice(0, STRIPS.indexOf(strip)).reduce((left, s) => left - taken(s), Math.floor(screen / 3)));
}

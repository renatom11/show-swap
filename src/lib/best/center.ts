// How a card is centered, from eight lines somebody laid over their own photo. Pure arithmetic: positions are parts of the picture, 0 to 1.
/** Edge of the card, edge of the print; edge of the print, edge of the card. Left to right, or top to bottom. */
export type Lines = [card1: number, print1: number, print2: number, card2: number];
export const START: Lines = [0.12, 0.2, 0.8, 0.88];
const GAP = 0.002;

/** The share of the border on the first side, in percent. Null: there is no border to speak of. */
export function shareOf([card1, print1, print2, card2]: Lines): number | null {
  const a = print1 - card1, b = card2 - print2;
  return !(a >= 0) || !(b >= 0) || a + b < 0.004 ? null : Math.round((a / (a + b)) * 100);
}
/** One line moved. Lines never cross. */
export function moveLine(lines: Lines, i: number, to: number): Lines {
  const lo = i === 0 ? 0 : lines[i - 1] + GAP, hi = i === 3 ? 1 : lines[i + 1] - GAP;
  const out: Lines = [...lines];
  out[i] = Math.min(Math.max(to, lo), Math.max(lo, hi));
  return out;
}
/** "55/45", in the order they are on the card: left/right or top/bottom. */
export const ratioText = (share: number) => `${share}/${100 - share}`;
/** The larger side of the worse direction: 50 is dead center. */
export const worst = (...shares: (number | undefined)[]) => Math.max(50, ...shares.flatMap((s) => (s === undefined ? [] : [Math.max(s, 100 - s)])));

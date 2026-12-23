// The picture on a stamp, worked out from the card's own details: the same card always prints the same stamp, and no two
// cards print the same one. It is line engraving, the way banknotes and old stamps are drawn: one plain shape, turned
// around the middle many times over. Abstract on purpose: nothing here depicts a character, a player or a logo.
import type { Card } from "@/lib/types";

export type StampSubject = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade">;

/** Printing inks. The paper is always the same. */
export interface StampInk { ink: string; tint: string; accent: string }
const INKS: readonly StampInk[] = [
  { ink: "#0f4a37", tint: "#cfe8da", accent: "#f0b429" },
  { ink: "#4f2069", tint: "#ebd9f5", accent: "#e8743b" },
  { ink: "#7b1a2b", tint: "#f8dcd7", accent: "#d99a1c" },
  { ink: "#17407a", tint: "#d5e4fb", accent: "#e4633f" },
  { ink: "#0b505a", tint: "#c9eaec", accent: "#e39a1f" },
  { ink: "#84390f", tint: "#fde2c8", accent: "#16867c" },
  { ink: "#8a1f55", tint: "#fad9e8", accent: "#1f8a70" },
  { ink: "#312e81", tint: "#dcdbfa", accent: "#d9822b" },
  { ink: "#4b4f12", tint: "#e9ebc2", accent: "#b8452e" },
  { ink: "#24302b", tint: "#dbe3dd", accent: "#c2410c" },
];
export const STAMP_PAPER = "#fcf8ec";

export type StampShape =
  | { kind: "ellipse"; rx: number; ry: number }
  | { kind: "ring"; off: number; r: number }
  | { kind: "box"; s: number; round: number }
  | { kind: "petal"; from: number; to: number; bulge: number }
  | { kind: "string"; r: number; skip: number };
/** `shape`, drawn `turns` times, evenly, around the middle. */
export interface StampLayer { shape: StampShape; turns: number; span: number; width: number; color: "ink" | "accent" }
export interface StampArt extends StampInk {
  layers: StampLayer[];
  /** The solid star in the middle: points, and how deep they are cut. */
  star: { points: number; inner: number; r: number };
  /** Degrees the whole engraving is turned by. */
  turn: number;
  /** Degrees the postmark lands at. */
  slant: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** mulberry32: a small, well-spread sequence from one number. */
function sequence(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Everything is measured from the middle of the picture, which is 84 wide and 78 high. */
export function stampArt(card: StampSubject): StampArt {
  const key = [card.name, card.set_name, card.card_number, card.year ?? "", card.variant, card.grader, card.grade];
  const next = sequence(hash(key.map((s) => String(s).trim().toLowerCase()).join("|")));
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const round = (n: number) => Math.round(n * 10) / 10;

  const shape = (r: number): { shape: StampShape; turns: number; span: number } => {
    switch (int(0, 4)) {
      case 0: return { shape: { kind: "ellipse", rx: r, ry: round(r * (0.3 + next() * 0.4)) }, turns: int(12, 20), span: 180 };
      case 1: { const off = round(r * (0.38 + next() * 0.2)); return { shape: { kind: "ring", off, r: round(r - off) }, turns: int(16, 26), span: 360 }; }
      case 2: return { shape: { kind: "box", s: round(r * 1.42), round: int(0, 3) * 4 }, turns: int(10, 15), span: 90 };
      case 3: return { shape: { kind: "petal", from: round(r * 0.2), to: r, bulge: round(r * (0.35 + next() * 0.35)) }, turns: int(12, 22), span: 360 };
      default: { const turns = int(19, 31); return { shape: { kind: "string", r, skip: int(Math.floor(turns / 4), Math.floor(turns / 2) - 1) }, turns, span: 360 }; }
    }
  };
  const inner = int(17, 22);
  return {
    ...INKS[int(0, INKS.length - 1)],
    layers: [
      { ...shape(int(34, 37)), width: 0.55, color: "ink" },
      { ...shape(inner), width: 0.6, color: "accent" },
    ],
    star: { points: int(5, 12), inner: round(0.45 + next() * 0.35), r: round(inner * 0.45) },
    turn: int(0, 89),
    slant: int(-24, 24),
  };
}

const f = (n: number) => String(Math.round(n * 100) / 100);

export function starPath({ points, inner, r }: StampArt["star"]): string {
  return Array.from({ length: points * 2 }, (_, i) => {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const d = i % 2 ? r * inner : r;
    return `${i ? "L" : "M"}${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)}`;
  }).join("") + "z";
}
/** A layer as one path: every turn of its shape. One element, however many lines. */
export function layerPath({ shape: s, turns, span }: StampLayer): string {
  let d = "";
  for (let i = 0; i < turns; i++) {
    const deg = (i * span) / turns;
    const a = (deg * Math.PI) / 180;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    /** A point of the shape, turned. */
    const at = (x: number, y: number) => `${f(x * cos - y * sin)} ${f(x * sin + y * cos)}`;
    switch (s.kind) {
      case "ellipse":
        d += `M${at(s.rx, 0)}A${s.rx} ${s.ry} ${f(deg)} 1 0 ${at(-s.rx, 0)}A${s.rx} ${s.ry} ${f(deg)} 1 0 ${at(s.rx, 0)}`;
        break;
      case "ring":
        d += `M${at(0, -s.off - s.r)}A${s.r} ${s.r} 0 1 0 ${at(0, s.r - s.off)}A${s.r} ${s.r} 0 1 0 ${at(0, -s.off - s.r)}`;
        break;
      case "box": {
        const h = s.s / 2, c = h - s.round;
        const corners = [[c, -h, h, -c], [h, c, c, h], [-c, h, -h, c], [-h, -c, -c, -h]] as const;
        d += corners.map(([x1, y1, x2, y2], k) => `${k ? "L" : "M"}${at(x1, y1)}${s.round ? `A${s.round} ${s.round} 0 0 1 ${at(x2, y2)}` : ""}`).join("") + "z";
        break;
      }
      case "petal": {
        const mid = -(s.from + s.to) / 2;
        d += `M${at(0, -s.from)}Q${at(s.bulge, mid)} ${at(0, -s.to)}Q${at(-s.bulge, mid)} ${at(0, -s.from)}`;
        break;
      }
      case "string": {
        // One pin to the pin `skip` places on.
        const to = (2 * Math.PI * s.skip) / turns;
        d += `M${at(0, -s.r)}L${at(Math.sin(to) * s.r, -Math.cos(to) * s.r)}`;
      }
    }
  }
  return d;
}

/** The torn edge: half-circles bitten out of a sheet `w` by `h`. */
export function perforated(w: number, h: number, across: number, down: number, bite = 1.75): string {
  const side = (length: number, n: number, dx: number, dy: number) => {
    const flat = (length / n - bite * 2) / 2;
    const line = (k: number) => `l${f(dx * flat * k)} ${f(dy * flat * k)}`;
    return line(1) + Array.from({ length: n }, () => `a${bite} ${bite} 0 0 0 ${f(dx * bite * 2)} ${f(dy * bite * 2)}`).join(line(2)) + line(1);
  };
  return `M0 0${side(w, across, 1, 0)}${side(h, down, 0, 1)}${side(w, across, -1, 0)}${side(h, down, 0, -1)}z`;
}

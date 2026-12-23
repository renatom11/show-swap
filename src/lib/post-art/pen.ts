// What a picture is drawn with. The same drawing code runs in two places: on the vendor's phone (./canvas.ts), for the post, and on the
// server (./raster.ts), for the small pictures that links show in messages. So it uses only what both can do: filled shapes and text.
// A shape is a list of closed outlines, each a flat row of numbers x0, y0, x1, y1, ... Curves are short straight lines.

export type Cut = "display" | "body" | "narrow";
export type Outline = number[];
export type Shape = Outline[];
/** "#rrggbb", "#rrggbbaa", or a run of colors from one point to another. */
export type Paint = string | { from: readonly [number, number]; to: readonly [number, number]; stops: readonly (readonly [number, string])[] };

export interface TextStyle { cut: Cut; size: number; fill: string; anchor?: "start" | "middle" | "end"; tracking?: number; alpha?: number }

export interface Pen {
  /** Outlines may lie on top of each other: a point inside any of them is filled. */
  fill(shape: Shape, paint: Paint, alpha?: number): void;
  /** `y` is the baseline. */
  text(x: number, y: number, text: string, style: TextStyle): void;
  measure(text: string, cut: Cut, size: number, tracking?: number): number;
  /** Everything drawn by `draw` is moved, then turned (radians), then scaled. */
  at(x: number, y: number, turn: number, scale: number, draw: () => void): void;
  /** Everything drawn by `draw` stays inside. Not inside another one. */
  inside(shape: Shape, draw: () => void): void;
  /** What a flat thing with rounded corners throws on the ground. */
  shadow(x: number, y: number, w: number, h: number, round: number, reach: number, alpha: number): void;
  /** A photo of the vendor's own, filling the box. Only on the phone. */
  photo?(image: unknown, x: number, y: number, w: number, h: number): void;
  /** Which characters can be written. The server knows Archivo's; a phone finds the rest in its own fonts. */
  writes(char: string): boolean;
}

// ---- Shapes ----

export const rect = (x: number, y: number, w: number, h: number): Shape => [[x, y, x + w, y, x + w, y + h, x, y + h]];
export function round(x: number, y: number, w: number, h: number, r: number): Shape {
  const k = Math.min(r, w / 2, h / 2);
  if (k <= 0.2) return rect(x, y, w, h);
  const n = Math.max(3, Math.min(14, Math.ceil(k / 2.5)));
  const out: Outline = [];
  for (const [cx, cy, from] of [[x + w - k, y + k, -90], [x + w - k, y + h - k, 0], [x + k, y + h - k, 90], [x + k, y + k, 180]]) {
    for (let i = 0; i <= n; i++) {
      const a = ((from + (90 * i) / n) * Math.PI) / 180;
      out.push(cx + Math.cos(a) * k, cy + Math.sin(a) * k);
    }
  }
  return [out];
}
export function circle(cx: number, cy: number, r: number): Outline {
  const n = Math.max(8, Math.min(72, Math.ceil(r * 1.2)));
  const out: Outline = [];
  for (let i = 0; i < n; i++) out.push(cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r);
  return out;
}
/** The points of an arc, in degrees. */
export function arc(cx: number, cy: number, r: number, from: number, to: number, n = Math.max(6, Math.ceil((Math.abs(to - from) / 360) * Math.min(72, r)))): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}
/** Part of a ring. */
export const band = (cx: number, cy: number, inner: number, outer: number, from: number, to: number): Outline => {
  const back = arc(cx, cy, inner, to, from);
  return [...arc(cx, cy, outer, from, to), ...back];
};
/** A line with a width, its ends and corners round. `width` may change along the way. */
export function line(points: readonly number[], width: number | ((t: number) => number), closed = false): Shape {
  const out: Shape = [];
  const n = points.length / 2;
  const w = (i: number) => (typeof width === "number" ? width : width(i / Math.max(1, n - 1))) / 2;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    const [x0, y0, x1, y1] = [points[i * 2], points[i * 2 + 1], points[j * 2], points[j * 2 + 1]];
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (!l) continue;
    const [nx, ny] = [-(y1 - y0) / l, (x1 - x0) / l];
    const [a, b] = [w(i), w(j)];
    out.push([x0 - nx * a, y0 - ny * a, x1 - nx * b, y1 - ny * b, x1 + nx * b, y1 + ny * b, x0 + nx * a, y0 + ny * a]);
  }
  for (let i = 0; i < n; i++) out.push(circle(points[i * 2], points[i * 2 + 1], w(i)));
  return out;
}

// ---- Colors ----

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** What oklch(l c h) is in CSS, as #rrggbb. Card faces choose their colors that way (src/lib/card-face.ts). */
export function oklch(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const gamma = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  return `#${[4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S].map((x) => hex2(gamma(Math.max(0, x)))).join("")}`;
}

// ---- Chance that is always the same ----

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Numbers from 0 to 1, always the same ones for the same seed. */
export function sequence(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Text that fits ----

/**
 * What of this text the pen can write. Letters with marks it does not have lose the mark; emoji go. "" when hardly anything is left:
 * better no name on a picture than half of one, since the title beside it has it in full.
 */
export function writable(pen: Pen, text: string): string {
  const clean = text.normalize("NFC").replace(/\s+/g, " ").trim();
  let out = "", lost = 0, all = 0;
  for (const c of clean) {
    if (/[\p{Extended_Pictographic}\p{M}\u200d\ufe0f]/u.test(c) && !pen.writes(c)) continue;
    if (/[\p{L}\p{N}]/u.test(c)) all++;
    const plain = pen.writes(c) ? c : c.normalize("NFD")[0];
    if (pen.writes(plain)) out += plain;
    else if (/[\p{L}\p{N}]/u.test(c)) lost++;
  }
  return lost && lost * 5 > all ? "" : out.replace(/\s+/g, " ").trim();
}

/** Shortened to fit, with "…". */
export function short(pen: Pen, text: string, cut: Cut, size: number, width: number): string {
  if (pen.measure(text, cut, size) <= width) return text;
  const chars = [...text];
  while (chars.length > 1 && pen.measure(`${chars.join("").trimEnd()}…`, cut, size) > width) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
const spaced = (s: string) => s.replace(/\u00a0/g, " ");
/** Lines no wider than `width`, about equally long. Null when it takes more than `most` of them or a word is too long. */
export function wrap(pen: Pen, text: string, cut: Cut, size: number, width: number, most: number): string[] | null {
  const words = text.split(" ").filter(Boolean).map(spaced);
  const w = (from: number, to: number) => pen.measure(words.slice(from, to).join(" "), cut, size);
  if (words.some((_, i) => w(i, i + 1) > width)) return null;
  for (let n = 1; n <= Math.min(most, words.length); n++) {
    let best: { long: number; lines: string[] } | null = null;
    const walk = (from: number, left: number, lines: string[], long: number) => {
      if (left === 1) {
        const last = w(from, words.length);
        if (last <= width && (!best || Math.max(long, last) < best.long)) best = { long: Math.max(long, last), lines: [...lines, words.slice(from).join(" ")] };
        return;
      }
      for (let to = from + 1; to <= words.length - left + 1; to++) {
        const wide = w(from, to);
        if (wide > width || (best && wide >= best.long)) break;
        walk(to, left - 1, [...lines, words.slice(from, to).join(" ")], Math.max(long, wide));
      }
    };
    walk(0, n, [], 0);
    if (best) return (best as { lines: string[] }).lines;
  }
  return null;
}
/** The largest size at which it fits, from `most` down to `least`; shortened when it does not fit even then. */
export function fit(pen: Pen, text: string, cut: Cut, room: { width: number; lines: number; most: number; least: number }): { size: number; lines: string[] } {
  const step = Math.max(1, (room.most - room.least) / 24);
  for (let size = room.most; size >= room.least; size -= step) {
    const lines = wrap(pen, text, cut, size, room.width, room.lines);
    if (lines) return { size, lines };
  }
  const size = room.least;
  // Word by word, the last line shortened.
  const out: string[] = [];
  let rest = text.split(" ").map(spaced);
  while (rest.length && out.length < room.lines) {
    if (out.length === room.lines - 1) { out.push(short(pen, rest.join(" "), cut, size, room.width)); break; }
    let n = 1;
    while (n < rest.length && pen.measure(rest.slice(0, n + 1).join(" "), cut, size) <= room.width) n++;
    out.push(short(pen, rest.slice(0, n).join(" "), cut, size, room.width));
    rest = rest.slice(n);
  }
  return { size, lines: out };
}

/** Two things on one line with a dot between them, or one under the other. */
export function pair(pen: Pen, a: string, b: string, cut: Cut, room: { width: number; most: number; least: number }): { size: number; lines: string[] } {
  if (!b || !a) return fit(pen, a || b, cut, { ...room, lines: 2 });
  const one = fit(pen, `${a} · ${b}`, cut, { ...room, lines: 1 });
  if (!one.lines[0].endsWith("…")) return one;
  const [x, y] = [a, b].map((t) => fit(pen, t, cut, { ...room, lines: 1 }));
  const size = Math.min(x.size, y.size);
  return { size, lines: [x.lines[0], y.lines[0]] };
}

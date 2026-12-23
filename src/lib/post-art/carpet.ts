// The floor of the hall. Convention centers have carpets nobody would put at home, and everybody who does shows has photographed cards on
// them. Every show gets one of its own, from its address, so the pictures of one weekend belong together wherever they turn up.
import { band, circle, hash, line, sequence, type Pen, type Shape } from "./pen";

export interface Carpet { ground: string; deep: string; tones: readonly [string, string, string]; kind: number; seed: number }

const COLORS: readonly Pick<Carpet, "ground" | "deep" | "tones">[] = [
  { ground: "#124534", deep: "#0c3427", tones: ["#1c5b45", "#2a7257", "#c9a24a"] }, // felt
  { ground: "#5a1a26", deep: "#43111b", tones: ["#742a35", "#8e3b41", "#d9a066"] }, // wine
  { ground: "#1b2b57", deep: "#131f42", tones: ["#293d73", "#3a5290", "#d98d5f"] }, // navy
  { ground: "#432250", deep: "#32183d", tones: ["#5a3169", "#724383", "#5fb0a4"] }, // plum
  { ground: "#0f4650", deep: "#0a343c", tones: ["#1a5c67", "#2a7580", "#e0a458"] }, // petrol
  { ground: "#5a3417", deep: "#43260f", tones: ["#744824", "#8c5a30", "#6fa39a"] }, // tobacco
];
const KINDS = 4;

export function carpetOf(show: string): Carpet {
  const h = hash(`carpet ${show}`);
  return { ...COLORS[h % COLORS.length], kind: (h >>> 9) % KINDS, seed: h };
}

/** Covers w by h. `unit`: the size of the pattern. */
export function drawCarpet(pen: Pen, c: Carpet, w: number, h: number, unit: number): void {
  const next = sequence(c.seed);
  pen.fill([[0, 0, w, 0, w, h, 0, h]], c.ground);
  const layers: [Shape, Shape, Shape, Shape] = [[], [], [], []];
  const colors = [c.deep, ...c.tones];
  const cols = Math.ceil(w / unit) + 1, rows = Math.ceil(h / unit) + 1;
  if (c.kind === 0) {
    // Quarter circles that meet at the edges of their tiles and wander off together.
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const [px, py] = [x * unit, y * unit], flip = next() < 0.5;
      for (const [cx, cy, a] of flip ? [[px, py, 0], [px + unit, py + unit, 180]] : [[px + unit, py, 90], [px, py + unit, 270]]) {
        layers[0].push(band(cx, cy, unit * 0.14, unit * 0.86, a, a + 90));
        layers[1].push(band(cx, cy, unit * 0.26, unit * 0.38, a, a + 90), band(cx, cy, unit * 0.62, unit * 0.74, a, a + 90));
        layers[2].push(band(cx, cy, unit * 0.47, unit * 0.53, a, a + 90));
      }
    }
  } else if (c.kind === 1) {
    // Fish scales.
    const r = unit * 0.62, step = r * 0.56;
    for (let y = -1; y * step < h + r * 2; y++) for (let x = 0; x * r * 2 < w + r * 3; x++) {
      const [cx, cy] = [x * r * 2 + (y % 2 ? r : 0), y * step];
      layers[0].push(band(cx, cy, r * 0.78, r * 0.94, 32, 148));
      layers[1].push(band(cx, cy, r * 0.5, r * 0.62, 24, 156));
      layers[2].push(band(cx, cy, r * 0.24, r * 0.31, 0, 180));
    }
  } else if (c.kind === 2) {
    // What bowling alleys have, too.
    for (let y = -1; y < rows; y++) for (let x = -1; x < cols; x++) {
      const [px, py] = [(x + 0.2 + next() * 0.6) * unit, (y + 0.2 + next() * 0.6) * unit], turn = next() * Math.PI, at = Math.floor(next() * 3), size = unit * (0.2 + next() * 0.16);
      const to = (u: number, v: number) => [px + Math.cos(turn) * u - Math.sin(turn) * v, py + Math.sin(turn) * u + Math.cos(turn) * v];
      const what = Math.floor(next() * 4), layer = layers[at];
      if (what === 0) layer.push(...line(Array.from({ length: 19 }, (_, i) => to((i / 18 - 0.5) * size * 3, Math.sin((i / 18) * Math.PI * 3) * size * 0.4)).flat(), unit * 0.07));
      else if (what === 1) layer.push([...to(-size, size * 0.8), ...to(0, -size), ...to(size, size * 0.8)]);
      else if (what === 2) layer.push(band(px, py, size * 0.62, size, 0, 360));
      else for (const i of [-1, 0, 1]) layer.push(...line([...to(-size, i * size * 0.5), ...to(size, i * size * 0.5)], unit * 0.055));
      if (next() < 0.35) layers[3].push(circle(px + unit * 0.45, py - unit * 0.3, unit * 0.055));
    }
  } else {
    // Ovals in a lattice.
    const u = unit * 1.1;
    for (let y = -1; y * u * 0.5 < h + u; y++) for (let x = -1; x * u < w + u; x++) {
      const [cx, cy] = [x * u + (y % 2 ? u / 2 : 0), y * u * 0.5];
      const leaf = (a: number, b: number) => Array.from({ length: 32 }, (_, i) => { const t = (i / 32) * Math.PI * 2, k = Math.abs(Math.cos(t)) ** 0.75 * Math.sign(Math.cos(t)); return [cx + k * a, cy + Math.sin(t) * b * (1 - 0.25 * Math.abs(k))]; }).flat();
      layers[0].push(leaf(u * 0.47, u * 0.235));
      layers[1].push(leaf(u * 0.3, u * 0.15));
      layers[0].push(); layers[2].push(leaf(u * 0.13, u * 0.065));
    }
  }
  layers.forEach((shape, i) => { if (shape.length) pen.fill(shape, colors[i], i === 3 ? 0.55 : [0.8, 0.62, 0.4][i]); });
}

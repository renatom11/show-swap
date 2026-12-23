// The night-before picture: what somebody sees who looks down at the hotel carpet the evening before a show. The slabs are laid out, the
// name is above them, and the floor plan the organizer handed out lies next to them with the booth circled.
import { LANDMARK_LABEL, type LandmarkKind } from "@/lib/floormap";
import { carpetOf, drawCarpet } from "./carpet";
import { drawFace, faceShape, type FaceCard } from "./face";
import { fit, hash, line, pair, rect, round, sequence, short, writable, type Pen } from "./pen";

export interface PlanMap { cols: number; rows: number; booths: readonly (readonly [number, number])[]; mine: readonly (readonly [number, number])[]; marks: readonly { kind: LandmarkKind; x: number; y: number; w: number; h: number }[] }
export interface SheetCard extends FaceCard { /** On a small label at its foot: "behind the case", "just to see". */ tag?: string }
export interface SheetFacts {
  vendor: string;
  /** "A12", or "" when there is none yet. */
  booth: string;
  show: { name: string; /** "Sat, Jan 16 and Sun, Jan 17" */ when: string; place: string; key: string };
  map: PlanMap | null;
  cards: readonly SheetCard[];
  /** More of the case, laid out behind when there is a lot of it. */
  field?: readonly FaceCard[];
}
export const SIZES = { post: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 }, link: { width: 1200, height: 630 } } as const;
export type Format = keyof typeof SIZES;

export const INK = "#1b2420", PAPER = "#f7f2e4", YELLOW = "#ffe23d", MARKER = "#d8231f";
interface Box { x: number; y: number; w: number; h: number }

/** Where each card lies: middle, height, turn. The first is the one that makes people stop. */
export interface Spot { x: number; y: number; h: number; turn: number }
/** Width by height of what drawSheet draws for a card. */
export const faceShapeOf = faceShape;
export function layOut(cards: readonly SheetCard[], box: Box, seed: number, photos: ReadonlySet<number> = new Set()): Spot[] {
  const next = sequence(seed);
  const shape = cards.map((c, i) => faceShape(c, photos.has(i)));
  const gap = Math.min(box.w, box.h) * 0.035;
  const n = cards.length;
  if (!n) return [];
  // Columns of cards: the first card alone, the others in pairs. A few cards lie in one row.
  const cols: number[][] = n <= 3 ? cards.map((_, i) => [i]) : n === 4 ? [[0], [1, 2], [3]] : [[0]];
  if (n > 4) for (let i = 1; i < n; i += 2) cols.push([i, i + 1].filter((k) => k < n));
  // With the same height for every column, how wide is it all?
  const wide = (h: number) => cols.map((c) => Math.max(...c.map((k) => shape[k] * ((h - gap * (c.length - 1)) / c.length))));
  let h = box.h;
  for (let i = 0; i < 30; i++) { const w = wide(h).reduce((a, b) => a + b, 0) + gap * (cols.length - 1); if (w <= box.w) break; h *= Math.max(0.9, box.w / w); }
  const widths = wide(h), total = widths.reduce((a, b) => a + b, 0) + gap * (cols.length - 1);
  const out: Spot[] = [];
  let x = box.x + (box.w - total) / 2;
  const top = box.y + (box.h - h) / 2;
  cols.forEach((c, i) => {
    const each = (h - gap * (c.length - 1)) / c.length;
    c.forEach((k, j) => {
      const loose = gap * 0.3;
      out[k] = { x: x + widths[i] / 2 + (next() - 0.5) * loose, y: top + each / 2 + j * (each + gap) + (next() - 0.5) * loose, h: each, turn: ((next() - 0.5) * (k ? 3.4 : 2.4) * Math.PI) / 180 };
    });
    x += widths[i] + gap;
  });
  return out;
}

function tag(pen: Pen, text: string, x: number, y: number, size: number, turn: number): void {
  const w = pen.measure(text, "narrow", size) + size * 1.1, h = size * 1.6;
  pen.at(x, y, turn, 1, () => {
    pen.shadow(-w / 2, -h / 2, w, h, 3, 6, 0.4);
    pen.fill(rect(-w / 2, -h / 2, w, h), PAPER);
    pen.text(0, size * 0.35, text, { cut: "narrow", size, fill: INK, anchor: "middle" });
  });
}

/** A ring drawn by hand with a marker: a turn and a bit, not quite meeting itself. */
function marker(cx: number, cy: number, rx: number, ry: number, width: number, seed: number): number[] {
  const next = sequence(seed), from = -2.5 + next() * 0.5, turns = 1.13;
  void width;
  return Array.from({ length: 56 }, (_, i) => {
    const t = i / 55, a = from + t * Math.PI * 2 * turns, k = 1 + (t - 0.5) * 0.16;
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k + Math.sin(a * 2) * ry * 0.04];
  }).flat();
}

/** The hall on paper, our booth circled. `box` is on the paper. */
export function drawPlan(pen: Pen, map: PlanMap, box: Box, seed: number): void {
  const k = Math.min(box.w / map.cols, box.h / map.rows);
  const left = box.x + (box.w - k * map.cols) / 2, top = box.y + (box.h - k * map.rows) / 2;
  const edge = Math.max(2, k * 0.12);
  pen.fill(round(left - edge, top - edge, k * map.cols + edge * 2, k * map.rows + edge * 2, k * 0.3), INK);
  pen.fill(round(left, top, k * map.cols, k * map.rows, k * 0.2), "#fffdf6");
  for (const m of map.marks) {
    pen.fill(round(left + m.x * k + 1, top + m.y * k + 1, m.w * k - 2, m.h * k - 2, k * 0.2), "#e4dcc6");
    const size = Math.min(k * 0.8, m.h * k * 0.6, (m.w * k * 0.86) / pen.measure(LANDMARK_LABEL[m.kind], "narrow", 1));
    if (size > 8) pen.text(left + (m.x + m.w / 2) * k, top + (m.y + m.h / 2) * k + size * 0.35, LANDMARK_LABEL[m.kind], { cut: "narrow", size, fill: "#6d6650", anchor: "middle" });
  }
  const g = k * 0.09;
  pen.fill(map.booths.map(([x, y]) => rect(left + x * k + g, top + y * k + g, k - g * 2, k - g * 2)[0]), "#bdb79f");
  if (!map.mine.length) return;
  pen.fill(map.mine.map(([x, y]) => rect(left + x * k, top + y * k, k, k)[0]), INK);
  pen.fill(map.mine.map(([x, y]) => rect(left + x * k + k * 0.13, top + y * k + k * 0.13, k * 0.74, k * 0.74)[0]), YELLOW);
  const xs = map.mine.map(([x]) => x), ys = map.mine.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1];
  const [cx, cy] = [left + ((x0 + x1) / 2) * k, top + ((y0 + y1) / 2) * k];
  const rx = Math.max(((x1 - x0) / 2) * k * 1.7, 30), ry = Math.max(((y1 - y0) / 2) * k * 1.6, 25), pen2 = Math.max(6, box.h * 0.02);
  // "here" goes where there is room, with a short stroke to the ring.
  const right = cx < left + (k * map.cols) / 2, down = cy < top + (k * map.rows) * 0.45;
  const size = Math.max(46, box.h * 0.17), word = pen.measure("here", "display", size);
  const tx = Math.max(left + word / 2 + 10, Math.min(left + k * map.cols - word / 2 - 10, cx + (right ? 1 : -1) * (rx + word * 0.72)));
  const ty = cy + (down ? 1 : -1) * (ry + size * 0.62);
  const wx = word / 2 + size * 0.2;
  pen.at(tx, ty, (right === down ? 1 : -1) * 0.05, 1, () => {
    pen.fill(round(-wx, -size * 0.56, wx * 2, size * 1.06, size * 0.14), "#fffdf6", 0.93);
    pen.text(0, size * 0.27, "here", { cut: "display", size, fill: MARKER, anchor: "middle" });
  });
  pen.fill(line(marker(cx, cy, rx, ry, pen2, seed), (t) => pen2 * (0.8 + Math.sin(t * Math.PI) * 0.45)), MARKER);
}

const PER_LINE = 1.16;
/** The sheet itself, folded once, as it was in somebody's pocket. `draw` gets the inside, from the sheet's middle. */
export function paper(pen: Pen, box: Box, turn: number, draw: (x: number, y: number, w: number, h: number) => void, fold = true): void {
  pen.at(box.x + box.w / 2, box.y + box.h / 2, turn, 1, () => {
    const [w, h] = [box.w, box.h], [x, y] = [-w / 2, -h / 2];
    pen.shadow(x, y, w, h, 2, 24, 0.5);
    pen.fill(rect(x, y, w, h), PAPER);
    if (fold) {
      pen.fill(rect(-1, y, 2, h), "#b9af93", 0.4);
      pen.fill(rect(1, y, 26, h), { from: [1, 0], to: [27, 0], stops: [[0, "#8a7f6018"], [1, "#8a7f6000"]] });
    }
    draw(x, y, w, h);
  });
}
/** "Booth" and its number, as large as the box allows. */
function boothMark(pen: Pen, booth: string, x: number, y: number, w: number, h: number): void {
  const label = h * 0.17;
  pen.text(x, y + label * 0.76, "Booth", { cut: "body", size: label, fill: INK });
  const room = h - label * 1.15, size = Math.min(room / 0.7, (w * 0.99) / pen.measure(booth, "narrow", 1)), least = Math.max(size, h * 0.24);
  pen.text(x - least * 0.03, y + label * 1.15 + least * 0.7 + Math.max(0, (room - least * 0.7) / 2), short(pen, booth, "narrow", least, w), { cut: "narrow", size: least, fill: INK });
}
/** The show and its days, standing on `base`. Returns where they begin. */
function showLines(pen: Pen, f: Pick<SheetFacts, "show">, x: number, base: number, w: number, name: { most: number; least: number; lines: number }, when: number, place: boolean): number {
  const where = place ? writable(pen, f.show.place) : "";
  const days = pair(pen, f.show.when, where, "body", { width: w, most: when, least: when * (where ? 0.94 : 0.7) });
  const title = fit(pen, writable(pen, f.show.name) || "The show", "display", { width: w, ...name });
  let y = base;
  for (const l of [...days.lines].reverse()) { pen.text(x, y - days.size * 0.1, l, { cut: "body", size: days.size, fill: INK }); y -= days.size * PER_LINE; }
  y -= when * 0.16;
  for (const l of [...title.lines].reverse()) { pen.text(x, y - title.size * 0.06, l, { cut: "display", size: title.size, fill: INK }); y -= title.size * 1.02; }
  return y;
}

/** The show's floor plan: what, when and where on the left, the hall on the right. */
function planSheet(pen: Pen, f: SheetFacts, box: Box, turn: number): void {
  const booth = writable(pen, f.booth);
  paper(pen, box, turn, (x, y, w, h) => {
    const pad = Math.min(h * 0.1, 30), base = y + h - pad;
    if (!f.map) {
      // The organizer has drawn no hall: the booth and the show, side by side.
      const side = booth ? w * 0.34 : 0;
      if (booth) boothMark(pen, booth, x + pad, y + pad, side - pad, h - pad * 2);
      const from = x + pad + side, wide = w - pad * 2 - side;
      const size = h * (booth ? 0.2 : 0.27);
      showLines(pen, f, from, base - h * 0.03, wide, { most: size, least: h * 0.12, lines: 2 }, h * 0.12, true);
      return;
    }
    const side = w * 0.37, wide = side - pad * 1.6;
    const top = showLines(pen, f, x + pad, base, wide, { most: h * (booth ? 0.092 : 0.15), least: h * 0.055, lines: 3 }, h * 0.072, false);
    if (booth) boothMark(pen, booth, x + pad, y + pad, wide, top - y - pad - h * 0.05);
    drawPlan(pen, f.map, { x: x + side, y: y + pad, w: w - side - pad, h: h - pad * 2 }, hash(f.vendor));
  });
}

/** The floor, and the lamp next to the bed. */
export function ground(pen: Pen, show: string, W: number, H: number): void {
  drawCarpet(pen, carpetOf(show), W, H, Math.min(W, H) * 0.14);
  if (W > H) return; // a link's picture has to be a small file, and shading makes it a large one
  pen.fill(rect(0, 0, W, H), { from: [0, 0], to: [W * 0.5, H], stops: [[0, "#ffe9b81f"], [0.45, "#00000000"], [1, "#00000059"]] });
}
/** A name on the carpet, in one line if it can be read so. Returns the foot of the last line. */
export function banner(pen: Pen, text: string, x: number, y: number, w: number, most: number): number {
  const one = fit(pen, text, "display", { width: w, lines: 1, most, least: most * 0.52 });
  const name = one.lines[0]?.endsWith("…") ? fit(pen, text, "display", { width: w, lines: 2, most: most * 0.64, least: most * 0.36 }) : one;
  let at = y;
  for (const l of name.lines) { at += name.size * 0.98; pen.text(x - name.size * 0.04, at - name.size * 0.2, l, { cut: "display", size: name.size, fill: PAPER }); }
  return at;
}

/** Rows and rows of cards, running off the picture: what a table with hundreds of them looks like. They end before `foot`. */
function sea(pen: Pen, cards: readonly FaceCard[], top: number, foot: number, W: number): void {
  const h = 208, turn = -0.03, step = h * 0.66, per = Math.ceil(W / step) + 1;
  for (let row = 0; top + row * h * 1.03 < foot; row++) for (let i = 0; i < per; i++) {
    const x = (i + (row % 2) * 0.4) * step;
    drawFace(pen, cards[(row * per + i) % cards.length], x, top + (row + 0.5) * h * 1.03 + (W - x) * -turn, h, turn);
  }
  const mid = "#00000085";
  pen.fill(rect(0, top - 30, W, foot - top + 260), { from: [0, top - 30], to: [0, foot], stops: [[0, "#00000000"], [0.12, mid], [1, mid]] });
}

/** `photos`: by place in the picture, the vendor's own. */
export function drawSheet(pen: Pen, f: SheetFacts, format: Format, photos: ReadonlyMap<number, unknown> = new Map()): Spot[] {
  const { width: W, height: H } = SIZES[format];
  const seed = hash(`${f.vendor}${f.show.key}`), vendor = writable(pen, f.vendor) || "Laid out for you";
  const turn = ((seed % 9) - 4) / 400 || -0.006;
  ground(pen, f.show.key, W, H);
  const lay = (cards: readonly SheetCard[], box: Box): Spot[] => {
    const spots = layOut(cards, box, seed, new Set(photos.keys()));
    cards.forEach((c, i) => {
      const s = spots[i];
      drawFace(pen, c, s.x, s.y, s.h, s.turn, photos.get(i));
      if (c.tag) tag(pen, c.tag, s.x, s.y + s.h / 2 + 7, Math.max(W * 0.0185, s.h * 0.045), s.turn * 0.5);
    });
    return spots;
  };
  if (format === "link") {
    const y = banner(pen, vendor, 44, 26, W - 88, 112);
    const box = { x: 520, y: y + 26, w: W - 520 - 36, h: H - y - 26 - 34 };
    const tall = f.booth ? H - y - 72 : 250;
    paper(pen, { x: 36, y: H - 42 - tall, w: 440, h: tall }, turn, (px, py, w, h) => {
      const booth = writable(pen, f.booth), pad = 28;
      const top = showLines(pen, f, px + pad, py + h - pad, w - pad * 2, { most: booth ? 40 : 46, least: 24, lines: 3 }, 27, !booth);
      if (booth) boothMark(pen, booth, px + pad, py + pad, w - pad * 2, top - py - pad - 20);
    }, false);
    return lay(f.cards.slice(0, 5), box);
  }
  const story = format === "story", edge = 54;
  const y = banner(pen, vendor, edge, story ? 250 : 50, W - edge * 2, 150);
  const planH = (story ? 430 : 356) * (f.map ? 1 : 0.68);
  const planY = story ? H - 340 - planH : H - planH - 62;
  const box = { x: edge, y: y + 34, w: W - edge * 2, h: planY - y - 34 - 34 };
  const lots = (f.field?.length ?? 0) >= 12;
  if (lots) sea(pen, f.field!, y + 14, planY + 40, W);
  planSheet(pen, f, { x: 40, y: planY, w: W - 80, h: planH }, turn);
  const spots = lay(f.cards, box);
  const foot = story ? planY + planH + 52 : H - 21;
  pen.text(edge, foot, "Something gone? The link says so.", { cut: "body", size: 25, fill: PAPER, alpha: 0.85 });
  pen.text(W - edge, foot, "ShowSwap", { cut: "display", size: 25, fill: PAPER, anchor: "end", alpha: 0.85 });
  return spots;
}

/** One card, for a link to it. */
export interface CardFacts { card: FaceCard; vendor: string; booth: string; show: SheetFacts["show"]; /** Under the name: "Sold", "Behind the case, ask to see it" */ line: string; gone: boolean }
export function drawCardLink(pen: Pen, f: CardFacts): void {
  const { width: W, height: H } = SIZES.link;
  ground(pen, f.show.key, W, H);
  const h = 548, wide = h * faceShape(f.card, false), x = 60 + wide + 56, w = W - x - 52;
  drawFace(pen, f.card, 60 + wide / 2, H / 2, h, -0.022);
  let y = banner(pen, writable(pen, f.card.name) || "One card", x, 34, w, 100) + 8;
  const set = [f.card.year && !f.card.set_name.includes(String(f.card.year)) ? f.card.year : "", f.card.set_name, f.card.variant].filter(Boolean).join(" ");
  for (const l of fit(pen, writable(pen, set), "body", { width: w, lines: 2, most: 32, least: 26 }).lines) { y += 38; pen.text(x, y - 6, l, { cut: "body", size: 32, fill: PAPER }); }
  const top = Math.max(y + 26, f.gone ? 340 : 262);
  paper(pen, { x, y: top, w, h: H - top - 48 }, 0.008, (px, py, pw, ph) => {
    const booth = f.gone ? "" : writable(pen, f.booth), pad = 26;
    const side = booth ? Math.min(230, pw * 0.4) : 0;
    if (booth) boothMark(pen, booth, px + pad, py + pad, side - 14, ph - pad * 2);
    const tx = px + pad + side, tw = pw - pad * 2 - side;
    const head = writable(pen, f.gone ? f.line : f.vendor) || "A vendor";
    const from = showLines(pen, f, tx, py + ph - pad, tw, { most: 27, least: 22, lines: 2 }, 24, false);
    const name = fit(pen, head, "display", { width: tw, lines: 2, most: 50, least: 26 });
    let at = py + pad;
    for (const l of name.lines) { at += name.size * 1.02; if (at < from - 20) pen.text(tx, at - name.size * 0.24, l, { cut: "display", size: name.size, fill: INK }); }
    const under = f.gone ? `See what ${writable(pen, f.vendor) || "the vendor"} still has` : f.line;
    if (under && at + 34 < from - 8) pen.text(tx, at + 26, short(pen, under, "body", 26, tw), { cut: "body", size: 26, fill: "#5d5642" });
  }, false);
}

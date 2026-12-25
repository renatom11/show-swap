// The organizer's picture: the floor plan on the carpet, filling up. Every table that has posted its cards is colored by what it mostly
// brings, and the numbers are the ones of that moment, which it says. A table that is not on ShowSwap is a table all the same: nothing here
// knows whether one is free, so none is drawn or called that. While only a few have joined it is their names, not a hall that looks empty.
import { LANDMARK_LABEL, type LandmarkKind } from "@/lib/floormap";
import { circle, fit, oklch, pair, round, short, writable, type Pen } from "./pen";
import { INK, PAPER, SIZES, banner, ground, paper, type Format, type SheetFacts } from "./sheet";

export interface HallKind { label: string; tables: number }
export interface HallFacts {
  show: SheetFacts["show"];
  vendors: number;
  cards: number;
  /** Some of the cards that were here are sold. `cards` leaves those out, and the picture says "still there". */
  sold: boolean;
  /** Before the first vendor: the doors and the entry, in place of the numbers. */
  about: readonly string[];
  /** The organizer called the show off: then that is all the picture says, with the name, the day and the place. */
  off?: true;
  /** It was called off, and takes place after all: that is what the sheet says. */
  back?: true;
  /** The show is still to come: under a short list of names. */
  early: boolean;
  /** "Friday, Jan 15, 6 PM" */
  asOf: string;
  /** What the tables mostly bring, most tables first. What is left over is "Other". */
  kinds: readonly HallKind[];
  /** kind: place in `kinds`; -1 is somebody without cards yet; null is a table that is not on ShowSwap. */
  map: { cols: number; rows: number; booths: readonly { x: number; y: number; label: string; kind: number | null }[]; marks: readonly { kind: LandmarkKind; x: number; y: number; w: number; h: number }[] } | null;
  /** Without a map: who is coming. */
  names: readonly string[];
}

/** Told apart by lightness too, for those who do not see the hues. */
const COLORS = [oklch(0.55, 0.19, 27), oklch(0.48, 0.13, 255), oklch(0.8, 0.16, 88), oklch(0.6, 0.12, 165), oklch(0.42, 0.14, 310)] as const;
/** Joined, no cards yet. One that sells none. And a table nobody has said anything about: solid like the others, only quiet. */
const JOINED = "#7d755d", NONE = "#a4987a", QUIET = "#d3cab0";
/** Of a booth whose table sells no cards. */
export const NO_CARDS_KIND = -2;
const colorOf = (kind: number) => (kind < 0 ? (kind === NO_CARDS_KIND ? NONE : JOINED) : COLORS[kind % COLORS.length]);
export const MAX_KINDS = COLORS.length;

function plan(pen: Pen, map: NonNullable<HallFacts["map"]>, x: number, y: number, w: number, h: number): void {
  const k = Math.min(w / map.cols, h / map.rows), left = x + (w - k * map.cols) / 2, top = y + (h - k * map.rows) / 2;
  const edge = Math.max(2.5, k * 0.09);
  pen.fill(round(left - edge, top - edge, k * map.cols + edge * 2, k * map.rows + edge * 2, k * 0.25), INK);
  pen.fill(round(left, top, k * map.cols, k * map.rows, k * 0.18), "#fffdf6");
  for (const m of map.marks) {
    pen.fill(round(left + m.x * k + 1, top + m.y * k + 1, m.w * k - 2, m.h * k - 2, k * 0.2), "#ebe3cd");
    const size = Math.min(k * 0.72, m.h * k * 0.55, (m.w * k * 0.84) / pen.measure(LANDMARK_LABEL[m.kind], "narrow", 1));
    if (size > 9) pen.text(left + (m.x + m.w / 2) * k, top + (m.y + m.h / 2) * k + size * 0.35, LANDMARK_LABEL[m.kind], { cut: "narrow", size, fill: "#6d6650", anchor: "middle" });
  }
  const g = k * 0.07;
  const box = (b: { x: number; y: number }, by: number) => round(left + b.x * k + by, top + b.y * k + by, k - by * 2, k - by * 2, k * 0.1)[0];
  pen.fill(map.booths.filter((b) => b.kind === null).map((b) => box(b, g * 0.6)), QUIET);
  for (let kind = NO_CARDS_KIND; kind < MAX_KINDS; kind++) {
    const own = map.booths.filter((b) => b.kind === kind);
    if (own.length) pen.fill(own.map((b) => box(b, g * 0.6)), colorOf(kind));
  }
  if (k >= 30) for (const b of map.booths) {
    const size = Math.min(k * 0.4, (k * 0.78) / pen.measure(b.label, "narrow", 1));
    pen.text(left + (b.x + 0.5) * k, top + (b.y + 0.5) * k + size * 0.35, b.label, { cut: "narrow", size, fill: b.kind === null ? "#6d6650" : b.kind === 2 ? INK : "#ffffff", anchor: "middle" });
  }
}
/** Colors and what they are, in as many lines as it takes. Returns the height; `draw` false only works that out. */
function legend(pen: Pen, f: HallFacts, x: number, y: number, w: number, size: number, draw = true): number {
  const has = (kind: number | null) => f.map?.booths.some((b) => b.kind === kind);
  const items = [
    ...f.kinds.map((k, i) => ({ label: `${short(pen, writable(pen, k.label) || "Other", "body", size, w * 0.5)} ${k.tables}`, color: colorOf(i) })),
    ...(has(-1) ? [{ label: "Cards to come", color: JOINED }] : []), ...(has(NO_CARDS_KIND) ? [{ label: "No cards for sale", color: NONE }] : []), ...(has(null) ? [{ label: "Not on ShowSwap yet", color: QUIET }] : []),
  ];
  let at = x, row = y + size * 0.8;
  for (const i of items) {
    const wide = pen.measure(i.label, "body", size) + size * 1.15;
    if (at > x && at + wide > x + w) { at = x; row += size * 1.5; }
    const b = round(at, row - size * 0.74, size * 0.8, size * 0.8, size * 0.12);
    if (!draw) { at += wide + size * 0.9; continue; }
    pen.fill(b, i.color);
    pen.text(at + size * 1.12, row, i.label, { cut: "body", size, fill: INK });
    at += wide + size * 0.9;
  }
  return row - y + size * 0.35;
}
/** No map: the vendors' names, set like the names on a concert poster. `more`: a last line, smaller. */
function roll(pen: Pen, names: readonly string[], more: string, x: number, y: number, w: number, h: number): void {
  const all = names.map((n) => writable(pen, n)).filter(Boolean);
  if (!all.length) return;
  for (let size = Math.min(84, h * 0.2); ; size -= 2) {
    const lines: string[][] = [[]];
    const gap = size * 0.7, last = size <= 20;
    const wide = (l: string[]) => l.reduce((n, t) => n + pen.measure(t, "narrow", size), 0) + gap * Math.max(0, l.length - 1);
    const names2 = all.map((n) => short(pen, n, "narrow", size, w));
    if (!last && names2.some((n, i) => n !== all[i])) continue;
    for (const n of names2) if (!lines[lines.length - 1].length || wide([...lines[lines.length - 1], n]) <= w) lines[lines.length - 1].push(n); else lines.push([n]);
    const fits = Math.floor(h / (size * 1.24));
    if (lines.length + (more ? 1 : 0) > fits && !last) continue;
    let at = y + Math.max(0, (h - (lines.length + (more ? 1 : 0)) * size * 1.24) / 2) + size * 0.95;
    for (const l of lines.slice(0, fits)) {
      let left = x + (w - wide(l)) / 2;
      l.forEach((t, i) => {
        if (i) { pen.fill([circle(left - gap / 2, at - size * 0.34, size * 0.07)], "#b3421f"); }
        pen.text(left, at, t, { cut: "narrow", size, fill: INK });
        left += pen.measure(t, "narrow", size) + gap;
      });
      at += size * 1.24;
    }
    if (more) pen.text(x + w / 2, at, more, { cut: "body", size: size * 0.7, fill: "#6d6650", anchor: "middle" });
    return;
  }
}

/** What the whole sheet says when there is no show to come to, or when there is one after all. */
function says(pen: Pen, words: string, most: number, fill: string, x: number, y: number, w: number, h: number): void {
  const { size, lines } = fit(pen, words, "display", { width: w, lines: most, most: Math.min(h * 0.42, 260), least: 40 });
  const top = y + (h - lines.length * size) / 2;
  lines.forEach((l, i) => pen.text(x + w / 2, top + size * (0.82 + i), l, { cut: "display", size, fill, anchor: "middle" }));
}

const number = (n: number) => n.toLocaleString("en-US");
/** "41 vendors", large, with the word under the number. */
function count(pen: Pen, n: number, word: string, x: number, y: number, size: number, w: number): void {
  const big = Math.min(size, w / Math.max(0.1, pen.measure(number(n), "narrow", 1)));
  pen.text(x, y + big * 0.7, number(n), { cut: "narrow", size: big, fill: PAPER });
  pen.text(x, y + size * 0.7 + size * 0.34, word, { cut: "display", size: size * 0.25, fill: PAPER });
}

export function drawHall(pen: Pen, f: HallFacts, format: Format): void {
  const { width: W, height: H } = SIZES[format];
  ground(pen, f.show.key, W, H);
  const title = writable(pen, f.show.name) || "The show";
  const where = (width: number, most: number) => pair(pen, f.show.when, writable(pen, f.show.place), "body", { width, most, least: most * 0.8 });
  const words: [string, string] = [f.vendors === 1 ? "vendor" : "vendors", `${f.cards === 1 ? "card" : "cards"} ${f.sold ? "still there" : "to look up"}`];
  const left = f.vendors - f.names.length, more = !f.vendors ? "" : left > 0 ? `and ${left} more` : f.early ? "and more to come" : "";
  const sheet = (x: number, y: number, w: number, h: number, size: number) => paper(pen, { x, y, w, h }, -0.006, (px, py, pw, ph) => {
    const pad = size * 1.1;
    if (f.off || f.back) { const w = pw - pad * 2, h = ph - pad * 2, wide = w > h * 1.6; says(pen, f.off ? "Called off" : "It takes place after all", f.off ? (wide ? 1 : 2) : wide ? 2 : 3, f.off ? "#b3421f" : INK, px + pad, py + pad, w, h); return; }
    if (!f.map) { roll(pen, f.names, more, px + pad, py + pad, pw - pad * 2, ph - pad * 2); return; }
    const foot = f.vendors ? legend(pen, f, px + pad, 0, pw - pad * 2, size, false) : 0;
    if (foot) legend(pen, f, px + pad, py + ph - pad * 0.8 - foot, pw - pad * 2, size);
    plan(pen, f.map, px + pad, py + pad, pw - pad * 2, ph - pad * 2 - (foot ? foot + size * 0.8 : 0));
  });
  /** Before anybody has joined: nothing to count, so what is known about the day. */
  const said = (x: number, y: number, w: number, size: number) => f.about.forEach((l, i) => pen.text(x, y + size * (0.9 + i * 1.35), short(pen, writable(pen, l), "body", size, w), { cut: "body", size, fill: PAPER }));
  if (format === "link") {
    const side = 400;
    const y = banner(pen, title, 44, 26, W - 88, 92);
    const { size, lines } = where(side - 40, 28);
    lines.forEach((l, i) => pen.text(46, y + 46 + i * 35, l, { cut: "body", size, fill: PAPER }));
    if (!f.vendors) said(46, H - 250, side - 40, 27);
    else {
      count(pen, f.vendors, words[0], 46, H - 322, 128, 300);
      if (f.cards) count(pen, f.cards, words[1], 46, H - 168, 112, 330);
    }
    sheet(side + 24, y + 24, W - side - 60, H - y - 60, 22);
    return;
  }
  const story = format === "story", edge = 54;
  let y = banner(pen, title, edge, story ? 250 : 46, W - edge * 2, 132);
  const days = where(W - edge * 2, 36);
  for (const l of days.lines) { y += 44; pen.text(edge, y, l, { cut: "body", size: days.size, fill: PAPER }); }
  const foot = story ? H - 340 : H - 62, big = 190;
  const counts = foot - (f.vendors ? big * 1.12 : f.about.length * 57 + 10);
  sheet(40, y + 40, W - 80, counts - y - 40 - 46, 27);
  if (!f.vendors) said(edge, counts, W - edge * 2, 42);
  else {
    count(pen, f.vendors, words[0], edge, counts, big, W * 0.4);
    if (f.cards) count(pen, f.cards, words[1], edge + W * 0.42, counts, big, W * 0.5);
  }
  if (f.vendors) pen.text(edge, foot + 41, `As of ${f.asOf}`, { cut: "body", size: 25, fill: PAPER, alpha: 0.85 });
  pen.text(W - edge, foot + 41, "ShowSwap", { cut: "display", size: 25, fill: PAPER, anchor: "end", alpha: 0.85 });
}

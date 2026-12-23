// A card as the app draws it (src/components/CardFace.tsx), for pictures: printed from its details, in a slab when it is graded.
import { GRADERS, faceLook, type Lch } from "@/lib/card-face";
import type { Card } from "@/lib/types";
import { band, circle, fit, hash, line, oklch, rect, round, short, writable, type Pen, type Shape } from "./pen";

export type FaceCard = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category">;

const color = (c: Lch) => oklch(...c);

/** The app's six patterns, in a box of w by h. */
function pattern(kind: number, w: number, h: number): Shape {
  const out: Shape = [];
  const reach = Math.hypot(w, h);
  if (kind === 0) for (let a = 5; a < 365; a += 18) out.push(band(w / 2, h * 0.6, 0.1, reach, a - 90, a - 81));
  if (kind === 1) for (let y = 4.5; y < h + 4; y += 9) for (let x = 4.5; x < w + 4; x += 9) out.push(circle(x, y, 2.7));
  if (kind === 2) for (let d = -h; d < w + h; d += 15) out.push([d, h, d + h * 0.62, 0, d + 8 + h * 0.62, 0, d + 8, h]);
  if (kind === 3) for (let r = 0; r < reach / 2 + 8; r += 11) out.push(r ? band(w / 2, h / 2, r, r + 5, 0, 360) : circle(w / 2, h / 2, 5));
  if (kind === 4) for (let d = -h; d < w + h; d += 14) out.push(...line([d, h, d + h, 0], 1.5), ...line([d, 0, d + h, h], 1.5));
  if (kind === 5) out.push([0, 0, w * 0.62, 0, 0, h * 0.52], [w, h * 0.42, w, h, w * 0.3, h]);
  return out;
}

/** The name as large as the card allows, every line as wide as the others: read from across a feed, where a small title is not. */
function lettering(pen: Pen, name: string, width: number, height: number): { text: string; size: number }[] {
  const words = name.toUpperCase().split(" ").filter(Boolean);
  const cap = height * 0.4, gap = 0.12;
  const sized = (lines: string[]) => lines.map((text) => ({ text, size: Math.min(cap, width / Math.max(0.1, pen.measure(text, "narrow", 1))) }));
  let best: { text: string; size: number }[] = [], score = -1;
  const walk = (from: number, lines: string[]) => {
    if (from === words.length) {
      let out = sized(lines);
      const tall = out.reduce((n, l) => n + l.size * (0.7 + gap), 0);
      if (tall > height) out = out.map((l) => ({ ...l, size: (l.size * height) / tall }));
      // The smallest line has to be read. After that, fewer lines.
      const now = Math.min(...out.map((l) => l.size)) - lines.length * 0.4;
      if (now > score) { score = now; best = out; }
      return;
    }
    if (lines.length === 4) return;
    for (let to = from + 1; to <= words.length; to++) walk(to, [...lines, words.slice(from, to).join(" ")]);
  };
  walk(0, []);
  return best.length ? best : sized([short(pen, name, "narrow", 11, width)]);
}

/** Printed on a card 100 wide and 140 high, corner at 0, 0. The app's colors and patterns; the name takes the place of the initials. */
function printed(pen: Pen, card: FaceCard): void {
  const look = faceLook(card);
  pen.fill(round(0, 0, 100, 140, 4.6), look.border);
  const e = 4.2, w = 100 - e * 2;
  const deep = color(look.dark);
  pen.fill(round(e, e, w, 140 - e * 2, 1.6), deep);
  const number = writable(pen, card.card_number.replace(/^#/, ""));
  const set = writable(pen, `${card.year && !card.set_name.includes(String(card.year)) ? `${card.year} ` : ""}${card.set_name}`);
  const size = 7.6, room = w - 8 - (number ? pen.measure(number, "narrow", size) + 4 : 0);
  const foot = set ? fit(pen, set, "body", { width: room, lines: 2, most: size, least: size * 0.86 }) : { size, lines: [] };
  const h = 140 - e * 2 - (Math.max(1, foot.lines.length) * foot.size * 1.14 + 6.4), bottom = e + h;
  foot.lines.forEach((l, i) => pen.text(e + 4, bottom + 3.4 + foot.size * (0.86 + i * 1.14), l, { cut: "body", size: foot.size, fill: "#ffffff" }));
  if (number) pen.text(100 - e - 4, bottom + 3.4 + size * 0.86, short(pen, number, "narrow", size, w * 0.45), { cut: "narrow", size, fill: "#ffffff", anchor: "end" });

  const light = color(look.light), mid = color(look.mid);
  pen.at(e, e, 0, 1, () => pen.inside(rect(0, 0, w, h), () => {
    pen.fill(rect(0, 0, w, h), { from: [w * 0.35, 0], to: [w * 0.62, h], stops: [[0, light], [0.75, mid], [1, mid]] });
    pen.fill(pattern(look.pattern, w, h), "#ffffff", 0.17);
    if (look.foil) {
      pen.fill(rect(0, 0, w, h), { from: [0, h * 0.2], to: [w, h * 0.8], stops: [[0.14, "#ff9ac000"], [0.32, "#ffb0cc66"], [0.43, "#ffee9a78"], [0.54, "#9affd866"], [0.66, "#9ac0ff5c"], [0.84, "#9ac0ff00"]] });
    }
    const lines = lettering(pen, writable(pen, card.name) || "?", w - 10, h * 0.78);
    let y = (h - lines.reduce((n, l) => n + l.size * 0.82, 0)) / 2 + 1.5;
    for (const l of lines) {
      y += l.size * 0.7;
      pen.text(w / 2 + 1.3, y + 1.3, l.text, { cut: "narrow", size: l.size, fill: deep, anchor: "middle" });
      pen.text(w / 2, y, l.text, { cut: "narrow", size: l.size, fill: "#ffffff", anchor: "middle" });
      y += l.size * 0.12;
    }
  }));
}

/** Width for a height of 1. */
export const faceShape = (card: Pick<FaceCard, "grader">, photo: boolean) => (photo ? 5 / 7 : card.grader ? 84 / 139 : 5 / 7);

/** One card lying on the ground: middle at x, y. `photo`: the vendor's own picture of it instead. */
export function drawFace(pen: Pen, card: FaceCard, x: number, y: number, height: number, turn: number, photo?: unknown): void {
  const unit = card.grader && !photo ? 139 : 140;
  pen.at(x, y, turn, height / unit, () => {
    if (photo && pen.photo) {
      pen.shadow(-50, -70, 100, 140, 3, 9, 0.5);
      pen.fill(round(-50, -70, 100, 140, 3), "#f4f4ee");
      pen.inside(round(-47.6, -67.6, 95.2, 135.2, 1.6), () => pen.photo!(photo, -47.6, -67.6, 95.2, 135.2));
      return;
    }
    if (!card.grader) {
      pen.shadow(-50, -70, 100, 140, 4.6, 7, 0.5);
      pen.at(-50, -70, 0, 1, () => printed(pen, card));
      return;
    }
    // The slab: 84 by 139.
    pen.shadow(-42, -69.5, 84, 139, 4, 11, 0.55);
    pen.fill(round(-42, -69.5, 84, 139, 4), { from: [-42, -69], to: [42, 69], stops: [[0, "#f6f9f7"], [0.34, "#d3ddd8"], [0.5, "#eef4f1"], [1, "#bccac3"]] });
    pen.fill(round(-41, -68.5, 82, 137, 3.4), "#ffffff", 0.35);
    const label = GRADERS[card.grader.toUpperCase()] ?? "#14201b";
    pen.fill(round(-38.6, -66.1, 77.2, 21, 1.6), label);
    pen.fill(round(-37.4, -64.9, 74.8, 18.6, 0.8), "#ffffff");
    const grade = writable(pen, card.grade), grader = writable(pen, card.grader);
    const big = Math.min(17, 40 / Math.max(0.1, pen.measure(grade || " ", "narrow", 1)));
    if (grade) pen.text(34.2, -55.6 + big * 0.345, grade, { cut: "narrow", size: big, fill: "#14201b", anchor: "end" });
    const left = 68.4 - (grade ? pen.measure(grade, "narrow", big) + 3 : 0);
    const kind = writable(pen, card.variant);
    pen.text(-34.2, kind ? -56.4 : -52.4, short(pen, grader, "narrow", 10, left), { cut: "narrow", size: 10, fill: label });
    if (kind) pen.text(-34.2, -49.2, short(pen, kind, "narrow", 6.4, left), { cut: "narrow", size: 6.4, fill: "#14201b" });
    pen.at(-38.6, -41.8, 0, 0.772, () => printed(pen, card));
    // Light on the plastic.
    pen.inside(round(-42, -69.5, 84, 139, 4), () => {
      const s = -18 + (hash(card.name) % 20);
      pen.fill([[s, -72, s + 15, -72, s - 40, 72, s - 55, 72]], "#ffffff", 0.09);
    });
  });
}

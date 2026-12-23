// The certificate. Drawn on the phone, on one landscape sheet. The name is on it and nowhere else.
import { circle, fit, rect, round, type Pen, type Shape } from "@/lib/post-art/pen";

/** 11 by 8.5 inches. */
export const SHEET = { width: 1980, height: 1530 };
export interface CertificateInput { name: string; found: readonly string[]; show: string; day: string }
const INK = "#171500", GREEN = "#12503b", PAPER = "#fffdf5", FLAGS = ["#ffd21f", "#e0402f", "#3f8fe0", "#3fa657", "#ff8fbd"];

export const tidyName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 30);
/** "a dragon, a 10 and a ghost" */
export const inWords = (found: readonly string[]) => (found.length < 2 ? found[0] ?? "" : `${found.slice(0, -1).join(", ")} and ${found.at(-1)}`);

export function drawCertificate(pen: Pen, { name, found, show, day }: CertificateInput): void {
  const { width: w, height: h } = SHEET, mid = w / 2;
  pen.fill(rect(0, 0, w, h), PAPER);
  pen.fill(frame(60, 60, w - 120, h - 120, 14), GREEN);
  pen.fill(frame(88, 88, w - 176, h - 176, 4), GREEN);

  // Flags on a string.
  const flags = 13, step = (w - 260) / flags, sag = (x: number) => 120 + 70 * (1 - ((x - mid) / (w / 2 - 130)) ** 2);
  for (let i = 0; i < flags; i++) {
    const a = 130 + i * step, b = a + step;
    pen.fill([[a, sag(a), b, sag(b), b, sag(b) + 7, a, sag(a) + 7]], INK);
    pen.fill([[a + 12, sag(a + 12) + 5, b - 12, sag(b - 12) + 5, (a + b) / 2, sag((a + b) / 2) + 118]], FLAGS[i % FLAGS.length]);
  }

  const line = (text: string, y: number, cut: "display" | "body", most: number, least: number, lines: number, fill = INK) => {
    const f = fit(pen, text, cut, { width: w - 420, lines, most, least });
    f.lines.forEach((l, i) => pen.text(mid, y + i * f.size * 1.24, l, { cut, size: f.size, fill, anchor: "middle" }));
    return y + (f.lines.length - 1) * f.size * 1.24;
  };
  pen.text(mid, 445, "KIDS’ HUNT", { cut: "narrow", size: 74, fill: GREEN, anchor: "middle", tracking: 0.12 });
  if (name) line(name, 660, "display", 190, 76, 1);
  // A line to write on.
  pen.fill(rect(mid - 560, 706, 1120, 6), INK);
  pen.text(mid, 800, found.length === 1 ? "found" : `found ${found.length} things:`, { cut: "body", size: 52, fill: INK, anchor: "middle" });
  line(inWords(found), 895, "display", 72, 40, 4);

  for (let i = 0; i < found.length; i++) star(pen, mid + (i - (found.length - 1) / 2) * 104, 1215, 44, FLAGS[i % FLAGS.length]);
  line(show, 1340, "display", 54, 32, 1, GREEN);
  pen.text(mid, 1400, day, { cut: "body", size: 38, fill: INK, anchor: "middle" });
}
function frame(x: number, y: number, w: number, h: number, t: number): Shape {
  return [...round(x, y, w, t, t / 2), ...round(x, y + h - t, w, t, t / 2), ...round(x, y, t, h, t / 2), ...round(x + w - t, y, t, h, t / 2)];
}
function star(pen: Pen, x: number, y: number, r: number, fill: string): void {
  const points: number[] = [];
  for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? r * 0.46 : r; points.push(x + Math.cos(a) * k, y + Math.sin(a) * k); }
  pen.fill([circle(x, y, r * 1.12)], INK, 0.07);
  pen.fill([points], fill);
}

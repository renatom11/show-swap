// Draws on the phone, with the page's own font.
import type { Cut, Paint, Pen, Shape } from "./pen";

/** `family`: what the page's font is called there. */
const font = (cut: Cut, size: number, family: string) =>
  `${{ display: "850 semi-expanded", body: "620", narrow: "800 condensed" }[cut]} ${size}px ${family}, ui-sans-serif, system-ui, sans-serif`;

/** Ready to draw: the font has to be there first, or the picture is lettered in another one. */
export async function pageFont(): Promise<string> {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() || "sans-serif";
  await Promise.allSettled((["display", "body", "narrow"] as const).map((cut) => document.fonts.load(font(cut, 40, family), "Booth A12 é ł")));
  return family;
}

export function canvasPen(ctx: CanvasRenderingContext2D, family: string): Pen {
  const trace = (shape: Shape) => {
    const p = new Path2D();
    for (const o of shape) {
      p.moveTo(o[0], o[1]);
      for (let i = 2; i < o.length; i += 2) p.lineTo(o[i], o[i + 1]);
      p.closePath();
    }
    return p;
  };
  const fillOf = (paint: Paint) => {
    if (typeof paint === "string") return paint;
    const g = ctx.createLinearGradient(paint.from[0], paint.from[1], paint.to[0], paint.to[1]);
    for (const [t, c] of paint.stops) g.addColorStop(t, c);
    return g;
  };
  const saved = (draw: () => void) => { ctx.save(); try { draw(); } finally { ctx.restore(); } };
  const measure: Pen["measure"] = (text, cut, size, tracking = 0) => {
    // Measured large: at small sizes widths are rounded.
    ctx.font = font(cut, 200, family);
    return (ctx.measureText(text).width * size) / 200 + [...text].length * tracking * size;
  };
  return {
    writes: () => true,
    measure,
    fill: (shape, paint, alpha = 1) => saved(() => { ctx.globalAlpha *= alpha; ctx.fillStyle = fillOf(paint); ctx.fill(trace(shape), "nonzero"); }),
    text: (x, y, text, s) => saved(() => {
      let left = x - (s.anchor && s.anchor !== "start" ? measure(text, s.cut, s.size, s.tracking) / (s.anchor === "end" ? 1 : 2) : 0);
      ctx.globalAlpha *= s.alpha ?? 1;
      ctx.fillStyle = s.fill;
      ctx.font = font(s.cut, s.size, family);
      if (!s.tracking) return ctx.fillText(text, left, y);
      for (const c of text) { ctx.font = font(s.cut, s.size, family); ctx.fillText(c, left, y); left += measure(c, s.cut, s.size, s.tracking); }
    }),
    at: (x, y, turn, scale, draw) => saved(() => { ctx.translate(x, y); ctx.rotate(turn); ctx.scale(scale, scale); draw(); }),
    inside: (shape, draw) => saved(() => { ctx.clip(trace(shape), "nonzero"); draw(); }),
    shadow: (x, y, w, h, r, reach, alpha) => saved(() => {
      // The shape itself is far off the canvas; only its shadow lands. Shadows do not follow a transform, so their reach is scaled here.
      const m = ctx.getTransform(), k = Math.hypot(m.a, m.b), far = 5000;
      ctx.shadowColor = `rgb(0 0 0 / ${alpha})`;
      ctx.shadowBlur = reach * k;
      ctx.shadowOffsetX = far;
      ctx.shadowOffsetY = reach * 0.42 * k;
      ctx.setTransform(new DOMMatrix([1, 0, 0, 1, -far, 0]).multiply(m));
      ctx.beginPath();
      ctx.roundRect?.(x, y, w, h, r);
      if (!ctx.roundRect) ctx.rect(x, y, w, h);
      ctx.fill();
    }),
    photo: (image, x, y, w, h) => {
      const img = image as ImageBitmap, k = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, (img.width - w / k) / 2, (img.height - h / k) / 2, w / k, h / k, x, y, w, h);
    },
  };
}

// From the drawing to a picture file, on the phone. The SVG is self-contained (letters are outlines, no fonts, no photos), so it draws
// the same everywhere and the canvas stays readable. Through a data: address and onload: Safari has had trouble with both blob:
// addresses and img.decode() for SVG.

export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function load(svg: string): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error("The drawing did not load"));
    img.src = svgUrl(svg);
  });
}
async function paint(svg: string, width: number, height: number): Promise<HTMLCanvasElement> {
  const img = await load(svg);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("No canvas");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}
const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

/** The poster, sharp enough to print small: 1620 by 2160. */
export async function posterPng(svg: string): Promise<Blob> {
  const blob = await encode(await paint(svg, 1620, 2160), "image/png");
  if (!blob) throw new Error("No picture came out");
  return blob;
}
/** For chats and feeds: a JPEG, which all of them can show, under the 200 KB the server takes. Null when this browser cannot. */
export async function previewJpeg(svg: string, width: number, height: number): Promise<Blob | null> {
  try {
    const canvas = await paint(svg, width, height);
    for (const quality of [0.86, 0.75, 0.62, 0.5]) {
      const blob = await encode(canvas, "image/jpeg", quality);
      if (blob?.type === "image/jpeg" && blob.size <= 190 * 1024) return blob;
    }
  } catch { /* the page does without */ }
  return null;
}

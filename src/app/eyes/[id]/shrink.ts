// Makes a phone's picture small before it leaves the phone. Drawing it again also leaves behind everything the camera wrote in the
// file: the place, the time, the model. The server checks all of that again (src/lib/eyes/photo.ts).
const SIDE = 1200;
const MAX_BYTES = 170 * 1024;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

async function open(file: File): Promise<{ image: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { image: b, width: b.width, height: b.height, close: () => b.close() };
  } catch {
    // Older Safari, and types only an <img> can read.
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

/** A JPEG or WebP of `most` pixels at most and under `bytes`. Throws when the phone cannot read the file. */
export async function shrink(file: File, most = SIDE, bytes = MAX_BYTES): Promise<Blob> {
  const from = await open(file);
  try {
    if (!from.width || !from.height) throw new Error("empty picture");
    for (let side = most; side >= 500; side = Math.round(side * 0.8)) {
      const scale = Math.min(1, side / Math.max(from.width, from.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(from.width * scale));
      canvas.height = Math.max(1, Math.round(from.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#fff"; // a see-through picture would turn black as a JPEG
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(from.image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7, 0.58]) {
        // A browser that cannot write WebP hands back a PNG.
        let blob = await encode(canvas, "image/webp", quality);
        if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality);
        if (blob && blob.size <= bytes) return blob;
      }
    }
    throw new Error("too heavy");
  } finally {
    from.close();
  }
}

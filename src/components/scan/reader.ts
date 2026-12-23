"use client";
// Three readers behind one function. Which are used depends on the phone:
//   - our own for striped codes (src/lib/scan/barcode.ts): always there, a few kilobytes
//   - the browser's BarcodeDetector, where it knows QR codes (Chrome on Android): nothing to load
//   - otherwise zxing-cpp as WebAssembly in a worker (Safari): 0.4 MB, fetched when a scanning screen is opened with the camera on, kept after that
import { readStripes } from "@/lib/scan/barcode";
import type { CodeFormat, RawCode } from "@/lib/scan/cert";
import { SCAN_CACHE, SCAN_FILES, SCAN_WORKER } from "@/lib/scan/files";

interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string; format: string }[]> }
interface DetectorClass { new (options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> }

const FORMATS: CodeFormat[] = ["qr_code", "code_128", "itf"];
/** loading: QR codes in a moment. none: only striped codes, for lack of signal or of WebAssembly. */
export type QrState = "loading" | "ready" | "none";

export interface Reader {
  /** Look at a picture. Codes come back through `onCodes`, those of a worker a moment later. */
  look(canvas: HTMLCanvasElement, pixels: ImageData): void;
  close(): void;
}

async function native(): Promise<Detector | null> {
  const C = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!C) return null;
  try {
    const known = await C.getSupportedFormats();
    return known.includes("qr_code") ? new C({ formats: FORMATS.filter((f) => known.includes(f)) }) : null;
  } catch {
    return null;
  }
}

/** The service worker hands these out when there is no signal. Without one there is no point in keeping them. */
async function keepFiles(): Promise<void> {
  try {
    if (!(await navigator.serviceWorker?.getRegistration())) return;
    const cache = await caches.open(SCAN_CACHE);
    if ((await cache.keys()).length < SCAN_FILES.length) await cache.addAll(SCAN_FILES);
  } catch {
    // No room, or a private window.
  }
}

export function openReader(onCodes: (codes: RawCode[]) => void, onQr: (state: QrState) => void): Reader {
  let closed = false;
  let detector: Detector | null = null;
  let worker: Worker | null = null;
  let busy = false;
  let last = 0;
  const tell = (s: QrState) => { if (!closed) onQr(s); };

  const startWorker = () => {
    if (closed) return;
    tell("loading");
    try {
      worker = new Worker(SCAN_WORKER);
    } catch {
      return tell("none");
    }
    let ready = false;
    const fail = () => { worker?.terminate(); worker = null; ready = false; tell("none"); };
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<{ ready?: boolean; codes?: RawCode[] }>) => {
      if (closed) return;
      if (data.ready === false) return fail();
      if (data.ready) { ready = true; tell("ready"); void keepFiles(); return; }
      busy = false;
      if (ready && data.codes?.length) onCodes(data.codes);
    };
  };
  void native().then((d) => {
    if (closed) return;
    detector = d;
    if (d) tell("ready");
    else startWorker();
  });

  return {
    look(canvas, pixels) {
      const { data, width, height } = pixels;
      const gray = new Uint8Array(width * height);
      for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      const striped = readStripes({ data: gray, width, height });
      if (striped.length) onCodes(striped);
      // A picture that got no answer in two seconds got lost.
      if (busy && performance.now() - last < 2000) return;
      if (detector) {
        busy = true;
        last = performance.now();
        detector.detect(canvas).then(
          (found) => {
            busy = false;
            const codes = found.filter((f) => f.rawValue).map((f) => ({ text: f.rawValue, format: f.format as CodeFormat }));
            if (codes.length && !closed) onCodes(codes);
          },
          // It is there but does not work: some phones have the name and no service behind it.
          () => { busy = false; detector = null; startWorker(); },
        );
      } else if (worker) {
        busy = true;
        last = performance.now();
        worker.postMessage({ pixels: data.buffer, width, height }, [data.buffer]);
      }
    },
    close() {
      closed = true;
      worker?.terminate();
      worker = null;
      detector = null;
    },
  };
}

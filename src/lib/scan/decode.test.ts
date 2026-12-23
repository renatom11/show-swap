// Real pixels: labels drawn by an encoder (zint, in zxing-wasm's writer), photographed by the made-up camera of testkit.ts, read by the code
// that runs on the phone. No real slab has been in front of it; these say what angle, blur, light and noise do, nothing about plastic or print.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { beforeAll, describe, expect, it } from "vitest";
import { encodeQr } from "@/lib/qr";
import { readStripes, widths } from "./barcode";
import { PERMISSIONS_POLICY, SCAN_DIR, SCAN_FILES, SCAN_POLICY } from "./files";
import { encode, photograph, toImageData, wasmBytes, type CodeKind, type Matrix, type Shot } from "./testkit";

const CERTS = ["48123456", "0012345678", "61234567"];
const SMALL = { width: 640, height: 360 };
const codes = new Map<string, Matrix>();
const url = (cert: string) => `https://www.psacard.com/cert/${cert}`;
beforeAll(async () => {
  prepareZXingModule({ overrides: { wasmBinary: wasmBytes("reader") } });
  for (const kind of ["ITF", "Code128", "QRCode"] as CodeKind[]) for (const c of CERTS) codes.set(kind + c, await encode(kind, kind === "QRCode" ? url(c) : c));
});
/** Out of three pictures per code kind, how many said exactly the right thing. A wrong text fails at once. */
async function rate(kind: CodeKind, shot: Shot): Promise<number> {
  let right = 0;
  for (const [i, cert] of CERTS.entries()) {
    const img = photograph(codes.get(kind + cert)!, { ...SMALL, seed: i + 1, ...shot, angle: (shot.angle ?? 0) + 1.5 * i });
    const texts = kind === "QRCode" ? (await readBarcodes(toImageData(img), { formats: ["QRCode"] })).map((r) => r.text) : readStripes(img).map((r) => r.text);
    for (const t of texts) expect(t).toBe(kind === "QRCode" ? url(cert) : cert);
    if (texts.length) right++;
  }
  return right;
}

const GOOD: [string, Shot][] = [
  ["straight, near", { scale: 3 }], ["straight, far", { scale: 1.5 }], ["turned 17°", { scale: 2.5, angle: 17 }], ["turned 40°", { scale: 2.5, angle: 40 }],
  ["on its side", { scale: 2.5, angle: 90 }], ["upside down", { scale: 2.5, angle: 180 }], ["tilted 40° and turned", { scale: 2.5, tilt: 40, angle: 10 }], ["a quarter of the light", { scale: 2.5, light: 0.25, noise: 5 }],
  ["noisy", { scale: 2.5, noise: 25 }], ["loud pictures around it", { scale: 2.5, busy: true, angle: 12 }],
];
describe.each(["ITF", "Code128", "QRCode"] as CodeKind[])("%s", (kind) => {
  it.each(GOOD)("is read %s", async (_, shot) => { expect(await rate(kind, shot)).toBe(3); });
});
it.each(["ITF", "Code128"] as CodeKind[])("%s is read turned, tilted, dim, noisy and a little out of focus all at once", async (kind) => {
  expect(await rate(kind, { scale: 2.5, angle: 12, tilt: 20, blur: 1.2, light: 0.35, noise: 8 })).toBe(3);
});
it("out of focus by as much as a bar is wide, or a fifth of it gone in a reflection, nothing is read, and nothing wrong for a code with a check digit", async () => {
  expect(await rate("Code128", { scale: 2.5, blur: 2.5 })).toBe(0);
  expect(await rate("Code128", { scale: 2.5, glare: 0.2 })).toBe(0);
});
it("a label cut off by the edge of the picture gives no shorter number", async () => {
  const m = codes.get("ITF48123456")!;
  for (const keep of [30, 40, 50, 60, 70]) {
    const img = photograph(m, { ...SMALL, scale: 3 });
    const from = Math.round(SMALL.width / 2 - (81 * 3) / 2), width = from + keep * 3;
    const data = new Uint8ClampedArray(width * SMALL.height);
    for (let y = 0; y < SMALL.height; y++) data.set(img.data.subarray(y * SMALL.width, y * SMALL.width + width), y * width);
    expect(readStripes({ data, width, height: SMALL.height })).toEqual([]);
  }
});
it("nothing to read is nothing read", () => {
  expect(readStripes({ data: new Uint8Array(640 * 360).fill(120), width: 640, height: 360 })).toEqual([]);
  expect(readStripes({ data: new Uint8Array(4), width: 2, height: 2 })).toEqual([]);
  expect(readStripes(photograph([[false]], { ...SMALL, busy: true, noise: 10 }))).toEqual([]);
  expect(widths([])).toEqual({ w: [], before: 0, after: 0 });
});
it("the QR reader reads what our own encoder draws", async () => {
  const [r] = await readBarcodes(toImageData(photograph(encodeQr(url("123456789")), { ...SMALL, scale: 4, angle: 20 })), { formats: ["QRCode"] });
  expect(r.text).toBe(url("123456789"));
});

describe("the files under public/", () => {
  const at = (f: string) => path.join(process.cwd(), "public", f);
  it("are those of the package, unchanged", () => {
    const pkg = path.join(process.cwd(), "node_modules/zxing-wasm");
    expect(SCAN_DIR).toContain((JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")) as { version: string }).version);
    expect(readFileSync(at(`${SCAN_DIR}/reader.wasm`)).equals(readFileSync(path.join(pkg, "dist/reader/zxing_reader.wasm")))).toBe(true);
    expect(readFileSync(at(`${SCAN_DIR}/reader.js`)).equals(readFileSync(path.join(pkg, "dist/iife/reader/index.js")))).toBe(true);
    for (const f of SCAN_FILES) expect(statSync(at(f)).size).toBeGreaterThan(500);
  });
  it("are served on Cloudflare with the headers they have elsewhere", () => {
    const headers = readFileSync(at("_headers"), "utf8");
    expect(headers).toContain(`\n${SCAN_DIR}/*\n`);
    expect(headers).toContain(`Content-Security-Policy: ${SCAN_POLICY}\n`);
  });
  it("only they may compile WebAssembly, and the camera is for this site alone", async () => {
    const { default: config } = await import("../../../next.config");
    const [pages, files] = await config.headers!();
    const of = (h: typeof pages) => Object.fromEntries(h.headers.map((x) => [x.key, x.value]));
    expect(of(pages)["Content-Security-Policy"]).not.toContain("wasm");
    expect(of(pages)["Permissions-Policy"]).toBe(PERMISSIONS_POLICY);
    expect(PERMISSIONS_POLICY).toBe("camera=(self)");
    expect(files.source.startsWith(SCAN_DIR)).toBe(true);
    expect(of(files)["Content-Security-Policy"]).toBe(SCAN_POLICY);
  });
});

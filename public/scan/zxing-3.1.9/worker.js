// Reads QR codes with zxing-cpp away from the page, for browsers without a reader of their own (Safari). Loaded only by the scanning screens.
// Compiling WebAssembly needs 'wasm-unsafe-eval'; only this file is served with that, no page is (next.config.ts and public/_headers).
// reader.js and reader.wasm are copied unchanged from the npm package zxing-wasm; a test compares them. A change to any file here
// needs a new folder name (SCAN_DIR in src/lib/scan/files.ts), because phones keep these files.
"use strict";
importScripts("reader.js");
const ready = ZXingWASM.prepareZXingModule({ overrides: { locateFile: () => new URL("reader.wasm", self.location.href).href }, fireImmediately: true });
ready.then(() => postMessage({ ready: true }), () => postMessage({ ready: false }));
const OPTIONS = { formats: ["QRCode", "Code128", "ITF"], maxNumberOfSymbols: 4 };
const FORMAT = { QRCode: "qr_code", Code128: "code_128", ITF: "itf" };
self.onmessage = async ({ data }) => {
  let codes = [];
  try {
    await ready;
    const found = await ZXingWASM.readBarcodes({ data: new Uint8ClampedArray(data.pixels), width: data.width, height: data.height }, OPTIONS);
    codes = found.filter((r) => r.isValid).map((r) => ({ text: r.text, format: FORMAT[r.symbology] ?? "qr_code" }));
  } catch { /* an unreadable picture: the next one is on its way */ }
  postMessage({ codes });
};

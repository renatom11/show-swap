// The QR reader for browsers that have none of their own. No imports: next.config.ts reads this too.

/** Under public/. The files in it never change: a new version is a new folder. public/_headers names it as well. */
export const SCAN_DIR = "/scan/zxing-3.1.9";
export const SCAN_WORKER = `${SCAN_DIR}/worker.js`;
export const SCAN_FILES = [SCAN_WORKER, `${SCAN_DIR}/reader.js`, `${SCAN_DIR}/reader.wasm`];
/** Where a phone keeps them after the first time, so that the next scan needs no signal. The name starts like every cache of ours. */
export const SCAN_CACHE = "showswap-scan-3.1.9";
/** A worker has the policy its own file is served with, so the pages stay without WebAssembly. */
export const SCAN_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";
/** The camera is for this site's own pages, never for a page in a frame (frames are refused anyway). */
export const PERMISSIONS_POLICY = "camera=(self)";

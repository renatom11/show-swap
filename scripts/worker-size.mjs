// How big the Worker is after `npm run cf:build`, and whether Cloudflare will take it: `npm run cf:size`, and part of `npm run cf:deploy`.
// Plain Node, so that it runs on Windows as well. Wrangler puts the Worker together as for a deploy, but uploads nothing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const LIMIT = 3072; // KiB after gzip, on the Workers Free plan. The Paid plan takes 10,240.
const CLOSE = 2800;

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "showswap-size-"));
let bytes = 0;
try {
  const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
  const run = spawnSync(process.execPath, [wrangler, "deploy", "--dry-run", "--outdir", out], {
    cwd: root, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (run.status !== 0) {
    console.error(run.stdout ?? "", run.stderr ?? "", run.error ?? "");
    console.error("Could not measure the Worker. Has `npm run cf:build` finished?");
    process.exitCode = 1;
  } else {
    for (const file of fs.readdirSync(out, { recursive: true, encoding: "utf8" })) {
      if (/\.(js|mjs|cjs|wasm|bin|txt|html)$/.test(file)) bytes += gzipSync(fs.readFileSync(path.join(out, file))).length;
    }
  }
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}

if (!process.exitCode) {
  const kib = Math.ceil(bytes / 1024);
  const size = `The Worker is ${kib.toLocaleString("en")} KiB after gzip; Cloudflare's free plan takes ${LIMIT.toLocaleString("en")} KiB.`;
  if (!bytes) {
    console.error("Could not measure the Worker: wrangler wrote no files.");
    process.exitCode = 1;
  } else if (kib > LIMIT) {
    console.error(`\nTOO BIG: ${size}\nNothing was uploaded. See "The size of the Worker" in DEPLOY.md.`);
    console.error("With the Workers Paid plan (10,240 KiB), deploy with: npx opennextjs-cloudflare deploy\n");
    process.exitCode = 1;
  } else if (kib > CLOSE) {
    console.warn(`\nCLOSE TO THE LIMIT: ${size} ${LIMIT - kib} KiB left. See "The size of the Worker" in DEPLOY.md.\n`);
  } else {
    console.log(`${size} ${LIMIT - kib} KiB left.`);
  }
}

// How big the Worker is and how much room is left: the last step of `npm run cf:build`, and by itself `npm run cf:size`. Above STOP the
// build fails and names the five heaviest parts, while there is still some room to put a mistake right.
// Plain Node, so that it runs on Windows as well. Wrangler puts the Worker together as for a deploy, but uploads nothing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const LIMIT = 3072; // KiB after gzip, on the Workers Free plan. The Paid plan takes 10,240.
const STOP = 3040;
const HANDLER = ".open-next/server-functions/default/handler.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const n = (kib) => Math.round(kib).toLocaleString("en");

/** What is said about a size, and whether the build may go on. `heaviest` is only asked when it may not. */
export function verdict(kib, heaviest = () => []) {
  const size = `The Worker is ${n(kib)} KiB after gzip. Cloudflare's free plan takes ${n(LIMIT)}, and this build stops above ${n(STOP)}`;
  if (kib <= STOP) return { ok: true, text: `${size}: ${n(STOP - kib)} KiB left.` };
  const parts = heaviest().map(([name, k]) => `  about ${n(k)} KiB  ${name}`);
  return { ok: false, text: [`TOO BIG: ${size}: ${n(kib - STOP)} KiB too many. The heaviest parts that are ours:`, ...parts, 'What helps: "The size of the Worker" in DEPLOY.md.'].join("\n") };
}

/** The five heaviest files of this app: [name, KiB]. Each is weighed by itself, so together they are a little less than their sum. */
async function heaviest(meta) {
  const parts = [], weigh = (text) => gzipSync(text).length / 1024;
  const bundle = Object.values(meta.outputs).find((o) => o.inputs && Object.keys(o.inputs).some((file) => file.endsWith("handler.mjs")));
  for (const [file, { bytesInOutput }] of Object.entries(bundle?.inputs ?? {})) {
    if (!file.startsWith("src/") || !bytesInOutput) continue;
    const source = fs.readFileSync(path.join(root, file));
    parts.push([file, weigh(source) * Math.min(1, bytesInOutput / source.length)]); // without its comments, more or less
  }
  // The pages are one file for Wrangler. ./slim-worker.mjs knows how to take it apart, and which short name was which.
  const { open } = await import("./slim-worker.mjs");
  const { modules, textOf } = open(fs.readFileSync(path.join(root, HANDLER), "utf8"));
  const names = JSON.parse(fs.readFileSync(path.join(root, ".open-next/chunk-names.json"), "utf8"));
  for (const [file, { node }] of modules) {
    const name = names[file.replace(/^\.next\//, "")] ?? file;
    if (!/node_modules/.test(name) && /server\/chunks\//.test(name)) parts.push([name, weigh(textOf(node))]);
  }
  return parts.sort((a, b) => b[1] - a[1]).slice(0, 5);
}

async function main() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "showswap-size-")), metafile = path.join(out, "meta.json");
  try {
    const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
    const run = spawnSync(process.execPath, [wrangler, "deploy", "--dry-run", "--outdir", out, "--metafile", metafile], {
      cwd: root, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    });
    let bytes = 0;
    if (run.status === 0) for (const file of fs.readdirSync(out, { recursive: true, encoding: "utf8" })) {
      if (/\.(js|mjs|cjs|wasm|bin|txt|html)$/.test(file)) bytes += gzipSync(fs.readFileSync(path.join(out, file))).length;
    }
    if (!bytes) {
      console.error(run.stdout ?? "", run.stderr ?? "", run.error ?? "");
      console.error("Could not measure the Worker. Has `npm run cf:build` finished?");
      process.exitCode = 1;
      return;
    }
    const kib = Math.ceil(bytes / 1024), parts = kib > STOP ? await heaviest(JSON.parse(fs.readFileSync(metafile, "utf8"))) : [];
    const { ok, text } = verdict(kib, () => parts);
    console[ok ? "log" : "error"](`\n${text}\n`);
    if (!ok) process.exitCode = 1;
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();

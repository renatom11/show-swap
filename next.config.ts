import type { NextConfig } from "next";
import { importOf, SHARED } from "./src/lib/once/shared";
import { contentSecurityPolicy } from "./src/lib/photo-hosts";
import { PERMISSIONS_POLICY, SCAN_DIR, SCAN_POLICY } from "./src/lib/scan/files";

// Set by `npm run cf:build`. Cloudflare cannot load native modules; the Durable Object provides the database instead.
const cloudflare = Boolean(process.env.CF_BUILD);

// One value per build, written into the code: it tells the service worker that there is a new version (src/lib/pocket/worker.ts).
// Kept in the environment because `next build` reads this file again in each of its workers.
process.env.SHOWSWAP_BUILD ??= Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { SHOWSWAP_BUILD: process.env.SHOWSWAP_BUILD },
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The service worker's script has a policy of its own (src/app/sw.js/route.ts).
  headers: async () => [{
    source: "/((?!sw\\.js$).*)",
    headers: [
      { key: "Content-Security-Policy", value: contentSecurityPolicy(process.env.NODE_ENV === "development") },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    ],
  }, {
    // The QR reader's worker may compile WebAssembly; no page may. The last header of a name counts. Cloudflare serves these files by
    // itself, with the same headers from public/_headers.
    source: `${SCAN_DIR}/:file*`,
    headers: [
      { key: "Content-Security-Policy", value: SCAN_POLICY },
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ],
  }],
  serverExternalPackages: cloudflare ? [] : ["better-sqlite3"],
  // Next puts small modules into several chunks, so that a page loads fewer files. In a Worker everything is one file, and the copies only
  // take room: about 140 KB of the 3 MB.
  experimental: cloudflare ? { turbopackChunking: { minServerChunkSize: 0, maxMergeServerChunkSize: 1 } } : {},
  turbopack: {
    resolveAlias: cloudflare ? {
      "better-sqlite3": "./src/lib/db/no-native.ts",
      // Once in the Worker, not once per bundle: src/lib/once/take.ts.
      ...Object.fromEntries([
        ["search/data/species", "words"], ["search/data/species-asian", "words"], ["search/data/real-words", "words"],
        ["day-art/type", "day-type"], ["post-art/type", "post-type"],
      ].map(([file, once]) => [`@/lib/${file}`, { browser: `./src/lib/${file}.ts`, default: `./src/lib/once/${once}.ts` }])),
      // Only ever drawn on a phone after a tap: src/components/across/none.ts.
      ...Object.fromEntries(["Screen.tsx", "names.ts"].map((file) => [`@/components/across/${file.split(".")[0]}`, { browser: `./src/components/across/${file}`, default: "./src/components/across/none.ts" }])),
      // The same: what somebody was told is on their phone alone, so there is nothing for the server to draw.
      ...Object.fromEntries(["Pad", "Notebook", "ToldRow"].map((file) => [`@/components/told/${file}`, { browser: `./src/components/told/${file}.tsx`, default: "./src/components/told/none.ts" }])),
      ...Object.fromEntries(["useAsk", "Bought"].map((file) => [`@/components/told/${file}`, { browser: `./src/components/told/${file}.tsx`, default: "./src/components/told/quiet.tsx" }])),
      ...Object.fromEntries(["Coach", "Practice"].map((file) => [`@/components/say/${file}`, { browser: `./src/components/say/${file}.tsx`, default: "./src/components/say/none.ts" }])),
      // The same for "Want to buy it?": fetched and drawn on the phone only.
      "@/components/offered/Offer": { browser: "./src/components/offered/Offer.tsx", default: "./src/components/offered/none.ts" },
      "@/components/line/LineBar": { browser: "./src/components/line/LineBar.tsx", default: "./src/components/line/none.ts" },
      ...Object.fromEntries(["Ring", "RingSwitch", "WordTick"].map((file) => [`@/components/ring/${file}`, { browser: `./src/components/ring/${file}.tsx`, default: "./src/components/ring/none.ts" }])),
      // The saved copy of a show: the server draws one line of it, and the phone the rest.
      "@/app/pocket/PocketApp": { browser: "./src/app/pocket/PocketApp.tsx", default: "./src/app/pocket/none.tsx" },
      // Read on the phone, after a tap or a paste.
      "@/lib/tables/whole": { browser: "./src/lib/tables/whole.ts", default: "./src/lib/tables/none.ts" },
      "@/lib/wants/paste": { browser: "./src/lib/wants/paste.ts", default: "./src/lib/wants/none.ts" },
      "@/components/wants/PasteList": { browser: "./src/components/wants/PasteList.tsx", default: "./src/components/wants/none.ts" },
      "@/lib/told/told": { browser: "./src/lib/told/told.ts", default: "./src/lib/told/empty.ts" },
      ...Object.fromEntries(Object.entries(SHARED).map(([file, once]) => [importOf(file), { browser: `./src/lib/${file}`, default: `./src/lib/${once}` }])),
    } : {},
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

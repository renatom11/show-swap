import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/photo-hosts";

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
    ],
  }],
  serverExternalPackages: cloudflare ? [] : ["better-sqlite3"],
  turbopack: {
    resolveAlias: cloudflare ? { "better-sqlite3": "./src/lib/db/no-native.ts" } : {},
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

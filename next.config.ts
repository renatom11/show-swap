import type { NextConfig } from "next";

// Set by `npm run cf:build`. Cloudflare cannot load native modules; the Durable Object provides the database instead.
const cloudflare = Boolean(process.env.CF_BUILD);

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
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

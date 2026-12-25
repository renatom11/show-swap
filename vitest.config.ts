import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    // Some tests seed the whole demo, which takes longer than the usual 5 seconds when all files run at once.
    testTimeout: 20_000,
    // The demo data and a whole Durable Object are made in one: on a busy machine that alone takes longer than the default 10 s.
    hookTimeout: 60_000,
    include: ["src/**/*.test.ts"],
    env: { SHOWSWAP_DB: ":memory:" },
  },
});

// What is in the Worker once although pages and route handlers import it themselves: the data layer and all it uses, and the readers of
// import files, which a route handler, a page and a component each had. next.config.ts
// sends these imports, on the server, to the file named here, and ./put.ts fills it. ./shared.test.ts checks that the lists agree and
// that no page brings a second copy: with two, an error thrown by one is no `instanceof` for the other.
/** The import -> the file that stands in for it, both under src/lib. */
export const SHARED = {
  "data/index.ts": "once/data.cjs",
  "data/want-match.ts": "once/data.cjs",
  "data/errors.ts": "once/lib.cjs",
  "data/accounts.ts": "once/lib.cjs",
  "data/sign-in-limit.ts": "once/lib.cjs",
  "db/index.ts": "once/lib.cjs",
  "pricing/index.ts": "once/lib.cjs",
  "importers/index.ts": "once/lib.cjs",
  "importers/engine.ts": "once/lib.cjs", // with the one above: it remembers the row of each card, so there may be only one
} as const;
/** How it is imported: "@/lib/data" for "data/index.ts". */
export const importOf = (file: string) => `@/lib/${file.replace(/(\/index)?\.ts$/, "")}`;

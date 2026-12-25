// The last step of `npm run cf:build`: the schema without its comments, for the Worker only (the alias in wrangler.jsonc). They are for whoever
// reads src/lib/db/schema.ts, and took 15 KB of the 3 MB. src/lib/db/bare-sql.test.ts sees that the tables are the same without them.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const bare = (source) => source.replace(/[ \t]*--[^\n`]*/g, "").replace(/\n(?:[ \t]*\n)+/g, "\n");

if (import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(".open-next/schema.ts", bare(readFileSync("src/lib/db/schema.ts", "utf8")));

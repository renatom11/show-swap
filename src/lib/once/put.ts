// Imported by cf-worker.ts before anything else: what the other files in here hand on.
import * as data from "@/lib/data";
import * as wantMatch from "@/lib/data/want-match";
import { TYPE as day } from "@/lib/day-art/type";
import * as db from "@/lib/db";
import * as importers from "@/lib/importers";
import * as engine from "@/lib/importers/engine";
import { TYPE as post } from "@/lib/post-art/type";
import * as pricing from "@/lib/pricing";
import * as real from "@/lib/search/data/real-words";
import * as species from "@/lib/search/data/species";
import * as asian from "@/lib/search/data/species-asian";
import type { Once } from "./take";

(globalThis as { showswapOnce?: Once }).showswapOnce = {
  words: { ...species, ...asian, ...real }, day, post,
  lib: { ...data, ...wantMatch, ...db, ...pricing, ...importers, ...engine }, // every module in ./shared.ts; data has the errors and the accounts
};

// Imported by cf-worker.ts before anything else: what ./words.ts and the two letter files hand on.
import { TYPE as day } from "@/lib/day-art/type";
import { TYPE as post } from "@/lib/post-art/type";
import * as real from "@/lib/search/data/real-words";
import * as species from "@/lib/search/data/species";
import * as asian from "@/lib/search/data/species-asian";
import type { Once } from "./take";

(globalThis as { showswapOnce?: Once }).showswapOnce = { words: { ...species, ...asian, ...real }, day, post };

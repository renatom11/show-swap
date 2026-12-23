// Big tables are in the Worker once. Next puts a copy of whatever pages, routes and cf-worker.ts use into the bundle of each, and a Worker
// may be 3 MB. So for the server side of the Cloudflare build next.config.ts swaps those files for the ones in here, which read the
// copy that came with cf-worker.ts (./put.ts). Browsers, `next dev` and `next start` use the files themselves.
import type { TYPE as Day } from "@/lib/day-art/type";
import type { TYPE as Post } from "@/lib/post-art/type";
import type * as Real from "@/lib/search/data/real-words";
import type * as Species from "@/lib/search/data/species";
import type * as Asian from "@/lib/search/data/species-asian";

export interface Once { words: typeof Asian & typeof Real & typeof Species; day: typeof Day; post: typeof Post; lib: Record<string, unknown> }

export function take<K extends keyof Once>(what: K): Once[K] {
  const once = (globalThis as { showswapOnce?: Once }).showswapOnce;
  if (once) return once[what];
  // `next build` loads every page to read its settings, without a Worker around it and without using any of this.
  if (process.env.NEXT_PHASE === "phase-production-build") return {} as Once[K];
  throw new Error("cf-worker.ts has not put the big tables in place");
}

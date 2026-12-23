// The round with cards to sell, kept on the phone of the person whose it is, so that it is there in a hall without signal. What somebody
// carries is nobody's business: it belongs to one account and goes at sign-out, when somebody else signs in, and three days after it was
// last seen. The service worker never has it.
import { applyOps, cleanOps, type SellOp, type SellPlan } from "@/lib/sell/plan";

const PREFIX = "showswap:sell:";
const KEEP_MS = 3 * 86_400_000;
export interface KeptSell { plan: SellPlan; /** Taps that the server has not heard of. */ ops: SellOp[]; until: number }
const keyFor = (who: number, slug: string) => `${PREFIX}${who}:${slug}`;

export function readSell(who: number, slug: string): KeptSell | null {
  try {
    const k = JSON.parse(localStorage.getItem(keyFor(who, slug)) ?? "null") as KeptSell | null;
    return k && k.until > Date.now() && k.plan?.v === 1 ? { ...k, ops: cleanOps(k.ops) } : null;
  } catch {
    return null;
  }
}
/** The map is left out: the saved copy of the show has it. False: this phone keeps nothing. */
export function writeSell(who: number, slug: string, plan: SellPlan, ops: SellOp[]): boolean {
  try {
    if (!ops.length && !Object.keys(plan.cards).length && !plan.sold.length) localStorage.removeItem(keyFor(who, slug));
    else localStorage.setItem(keyFor(who, slug), JSON.stringify({ plan: { ...plan, map: null, crowd: [] }, ops, until: Date.now() + KEEP_MS } satisfies KeptSell));
    return true;
  } catch {
    return false;
  }
}
/** Leaves only what belongs to `who` (null: nobody is signed in). */
export function dropSellOfOthers(who: number | null): void {
  try {
    for (const key of Object.keys(localStorage)) {
      const m = key.startsWith(PREFIX) ? /^(\d+):(.+)$/.exec(key.slice(PREFIX.length)) : null;
      if (m && (Number(m[1]) !== who || !readSell(Number(m[1]), m[2]))) localStorage.removeItem(key);
    }
  } catch {
    // Storage is blocked: then nothing was kept either.
  }
}
export const seenPlan = (k: Pick<KeptSell, "plan" | "ops">) => applyOps(k.plan, k.ops);

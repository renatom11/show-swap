"use client";
// Next to a card in My cards that was bought at a show: where, and what they paid for it. The amount is out of the notebook on this phone and is
// for its owner's eyes: it is on no page that is held out to a table, and the account has never heard of it.
import { formatMoney } from "@/lib/format";
import { Got } from "./Got";
import { useTold } from "./kept";

/** Structurally BoughtWhere in @/lib/data. */
export interface Where { tap: string; slug: string; show: string; at: string; n: number }
/** `line`: in a list, without the show. `sold`: some of it went again, or "all". `open`: the shows that are open today. */
export function PaidHere({ who, where: w, line, sold, open }: { who: number; where: Where; line?: boolean; sold?: "some" | "all"; open: readonly string[] }) {
  const it = useTold(who, w.slug).bought.find((x) => x.b === w.tap), paid = it?.cents ? formatMoney(it.cents) : "";
  const got = sold && it?.sold ? <Got who={who} where={w} open={open} /> : null;
  // Gone, and nothing about it on this phone: nothing to say.
  if (line && sold === "all") return got && <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 wrap-anywhere" data-paid-here>{paid && <span>Paid <b className="text-ink" translate="no">{paid}</b>{w.n > 1 && ` for ${w.n}`} ·</span>}{got}</span>;
  if (line) return <span className="min-w-0 wrap-anywhere" data-paid-here>{paid ? <>You paid <b className="text-ink" translate="no">{paid}</b>{w.n > 1 && ` for ${w.n}`}, at {w.at}</> : `Bought at ${w.at}`}{got && <> {got}</>}</span>;
  return (
    <div className="leading-snug wrap-anywhere" data-paid-here>
      {paid ? <>You paid <b className="type-number text-xl" translate="no">{paid}</b>{w.n > 1 && ` for ${w.n} of it`} at {w.at}, {w.show}. <span className="block text-sm text-muted">Only this phone knows what you paid, and no table is ever shown it.</span></>
        : <>You bought it at {w.at}, {w.show}. <a href={`/shows/${w.slug}/told`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Write down what you paid</a></>}
      {got && <p>{got}</p>}
    </div>
  );
}

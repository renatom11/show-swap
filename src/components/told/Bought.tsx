"use client";
// After "I bought it": one quiet line, with a way back and the one question that may follow. It stands above the walk and not at the table,
// because the table can be off the walk with that purchase. No amount here: whoever stands beside them can read along.
import { tickBought } from "@/components/walk/ticks";
import { another, unbuy, type Buy } from "@/lib/told/told";
import { changeTold, useNow, useTold } from "./kept";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { AddBought } from "./AddBought";
import type { Whose } from "./useAsk";

const JUST_MS = 20 * 60_000;
/** Takes a purchase back, on this phone and in the account. */
export function takeBack(who: number, slug: string, it: Pick<Buy, "b" | "id">): void {
  changeTold(who, slug, (b) => unbuy(b, it.b));
  tickBought(who, `/shows/${slug}`, it.id, "unbought", it.b);
}
/** `card`: only when it was this one. */
export function Bought({ who, slug, card, ticked, added }: Whose & { card?: number }) {
  const book = useTold(who, slug), now = useNow(), [it] = book.bought;
  const show = it && now > 0 && now - it.at < JUST_MS && (card === undefined || it.id === card);
  const say = (yes: boolean) => { changeTold(who, slug, (b) => another(b, it.b, yes)); if (yes) tickBought(who, `/shows/${slug}`, it.id, "another", it.b); };
  return (
    <div role="status" className="my-3 empty:hidden" data-just-bought>
      {show && (
        <div className="rounded-xl border border-line bg-surface px-4 py-2 leading-snug">
          <p className="flex flex-wrap items-center gap-x-4"><span className="min-w-0 wrap-anywhere"><b>Bought: {it.n && `${it.n} `}{it.name}</b>{it.whom && `, for ${it.whom}`}</span><button type="button" onClick={() => takeBack(who, slug, it)} className={SMALL_LINK}>Undo</button></p>
          <p className="flex flex-wrap items-center"><AddBought key={it.b} who={who} slug={slug} it={it} known={added?.[it.b]} /></p>
          {ticked?.[it.b] && <p className="pb-1" data-ticked>{ticked[it.b]}.</p>}
          {it.any && <p className="flex flex-wrap items-center gap-x-4"><span>Still looking for another?</span><button type="button" onClick={() => say(true)} className={SMALL_LINK}>Yes, keep it on my list</button><button type="button" onClick={() => say(false)} className={SMALL_LINK}>No</button></p>}
          {book.bought.length === 1 && it.cents > 0 && <p className="pb-1">Copy the list tonight. The amounts are only on this phone. <a href={`/shows/${slug}/told`} className={SMALL_LINK}>What they told me</a></p>}
        </div>
      )}
    </div>
  );
}

"use client";
// The first screen of a card's page once they have bought it: it says so at once, and asks for nothing that is done with (the price, a hold).
// The server's page is drawn before the tap, and does not hear of one without signal, so both sides count: this phone, and the account.
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { isFor, type Asked } from "@/lib/told/told";
import { AddBought } from "./AddBought";
import { takeBack, useTakenBack } from "./Bought";
import { useTold } from "./kept";

export interface OnCard { who: number; slug: string; card: Asked; /** Taps under which the account has this card as bought. */ taps: readonly string[] }
/** Their purchase of it, if there is one. */
export function useBuy({ who, slug, card, taps }: OnCard) {
  const book = useTold(who, slug), back = useTakenBack(), here = book.bought.find((x) => isFor(x, card));
  return here ?? taps.filter((b) => !back.has(b)).map((b) => ({ ...card, b, cents: 0, at: 0, whom: "", n: undefined }))[0];
}
/** What is there for somebody who does not have it. `then`: for whoever does. */
export function UnlessBought({ children, then, ...of }: OnCard & { children: ReactNode; then?: ReactNode }) {
  return useBuy(of) ? then : children;
}
/** "Bought", with the way back, in place of `children`. No amount: whoever stands beside them can read along. */
export function BoughtOnTop({ children, added, ...of }: OnCard & { children: ReactNode; added?: Readonly<Record<string, number | null>> }) {
  const it = useBuy(of);
  if (!it) return children;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1" data-bought-top>
      <Badge tone="sale" className="text-sm!">Bought</Badge>
      <span className="font-bold wrap-anywhere">You bought {it.n ? `${it.n} of it` : "it"}{it.whom && `, for ${it.whom}`}</span>
      <button type="button" onClick={() => takeBack(of.who, of.slug, it)} className={SMALL_LINK}>Undo<span className="sr-only">: I did not buy it</span></button>
      {it.at > 0 || added?.[it.b] ? <AddBought key={it.b} who={of.who} slug={of.slug} it={it} known={added?.[it.b]} /> : null}
    </div>
  );
}

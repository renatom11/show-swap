"use client";
// "What did you get?", after "Sold it" for a card that they had bought at a show and noted on this phone. Their own note, next to what they
// paid, on this phone alone: neither ShowSwap nor whoever bought it hears of it. Asked of nobody else, and of no card in a vendor's case.
import { useRef, useState, type ComponentType } from "react";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { formatMoney } from "@/lib/format";
import { lessSold, type Sale } from "@/lib/told/told";
import { changeSales, readTold, useTold } from "./kept";
import type { PadProps } from "./Pad";

/** Structurally BoughtWhere in @/lib/data. */
export interface Bought { tap: string; slug: string }
/** They sold it: a place for the amount. Null: this phone does not have the purchase, and nothing is asked. */
export function noteSold(who: number, w: Bought, n: number): number | null {
  if (!readTold(who, w.slug).bought.some((x) => x.b === w.tap)) return null;
  const at = Date.now();
  changeSales(who, w.slug, w.tap, (s) => [...s, { cents: 0, n, at, to: "" }]);
  return at;
}
/** Not sold after all: what they got goes too. `left`: how many the account still has as sold. */
export const notSold = (who: number, w: Bought, left: number): void => void changeSales(who, w.slug, w.tap, (s) => lessSold(s, s.reduce((n, x) => n + x.n, 0) - left));
/** Undo, right after it. */
export const dropSale = (who: number, w: Bought & { at: number }): void => void changeSales(who, w.slug, w.tap, (s) => s.filter((x) => x.at !== w.at));
/** The show whose money it goes to: one that is open today and has "Money I brought", the one it was bought at first. Without any it counts there as soon as they say what they brought. */
export function goesTo(who: number, slug: string, open: readonly string[]): string {
  const rich = open.filter((s) => readTold(who, s).brought);
  return rich.includes(slug) ? "." : rich[0] ?? (open.includes(slug) ? "." : "");
}
export const writeGot = (who: number, w: Bought, at: number, cents: number, open: readonly string[]): boolean =>
  changeSales(who, w.slug, w.tap, (s) => s.map((x): Sale => (x.at === at ? { ...x, cents, to: cents ? x.to || goesTo(who, w.slug, open) : "" } : x)));

/** `at`: of the sale a moment ago, which is asked about; else all that are written down. `open`: the shows that are open today. */
export function Got({ who, where: w, open, at }: { who: number; where: Bought; open: readonly string[]; at?: number }) {
  const it = useTold(who, w.slug).bought.find((x) => x.b === w.tap), sales = (it?.sold ?? []).filter((s) => at === undefined || s.at === at);
  const [Pad, setPad] = useState<ComponentType<PadProps> | null>(null), [asked, setAsked] = useState<Sale | null>(null), [lost, setLost] = useState(""), from = useRef<HTMLElement | null>(null);
  if (!it) return null;
  const ask = (s: Sale) => {
    from.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAsked(s);
    setLost("");
    if (!Pad) import("@/components/told/Pad").then((m) => setPad(() => m.Pad as ComponentType<PadProps>), () => { setAsked(null); setLost("This needs signal the first time. Try again in a moment."); });
  };
  const close = () => { setAsked(null); setTimeout(() => { if (from.current?.isConnected) from.current.focus({ preventScroll: true }); }); };
  return (
    <>
      {sales.map((s) => (
        <span key={s.at} className="inline-flex flex-wrap items-center gap-x-3" data-got>
          {s.cents > 0 && <span>Got <b className="text-ink" translate="no">{formatMoney(s.cents)}</b>{s.n > 1 && ` for ${s.n}`}</span>}
          <button type="button" onClick={() => ask(s)} className={SMALL_LINK}>{s.cents ? "Change the amount" : at === undefined ? "Write down what you got" : "What did you get? (optional)"}<span className="sr-only"> for {it.name}</span></button>
        </span>
      ))}
      {lost && <span role="alert" className="font-bold">{lost}</span>}
      {asked && Pad && <Pad cards={[it]} onSave={() => {}} onClose={close} got={{ cents: asked.cents, n: asked.n, onSave: (cents) => { if (!writeGot(who, w, asked.at, cents, open)) setLost("This phone would not keep it, so it goes when you leave this page."); close(); } }} />}
    </>
  );
}

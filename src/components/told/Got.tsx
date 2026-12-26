"use client";
// "What did you get?", after "Sold it" for a card that they had bought at a show and noted on this phone. Their own note, next to what they
// paid, on this phone alone: neither ShowSwap nor whoever bought it hears of it. Asked of nobody else, and of no card in a vendor's case.
import { useRef, useState, type ComponentType } from "react";
import { SMALL_LINK } from "@/components/told/ToldRow";
import { formatMoney } from "@/lib/format";
import { addStack, lessSold, setSales, setStack, stackName, type Asked, type Sale } from "@/lib/told/told";
import { changeSales, changeTold, noted, readTold, useTold } from "./kept";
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


// ---- Sold on the round (src/components/sell) ----

/** One table took these. `at`: the sale's own name. Nothing is kept, and nothing asked, unless one of them is noted on this phone as bought. */
export function noteRound(who: number, slug: string, show: string, at: number, things: readonly { card: number | null; n: number; name: string }[]): void {
  if (!things.some((t) => t.card !== null && noted(who, t.card))) return;
  // One card out of this show's own notebook: what it brought stands beside what was paid.
  const one = things.length === 1 && readTold(who, slug).bought.find((x) => x.card === things[0].card);
  if (one) changeSales(who, slug, one.b, (s) => [...s, { cents: 0, n: things[0].n, at, to: "" }]);
  else changeTold(who, slug, (b) => addStack({ ...b, show: b.show || show }, { at, n: things.reduce((n, t) => n + t.n, 0), names: things.map((t) => t.name), b: b.bought.filter((x) => x.card && things.some((t) => t.card === x.card)).map((x) => x.b) }));
}
export const undoRound = (who: number, slug: string, at: number): void =>
  void changeTold(who, slug, (b) => b.bought.reduce((k, x) => (x.sold?.some((s) => s.at === at) ? setSales(k, x.b, x.sold.filter((s) => s.at !== at)) : k), setStack(b, at, null)));
/** On the line about that sale. Without the amount: the next table can read along. */
export function GotRound({ who, slug, at }: { who: number; slug: string; at: number }) {
  const book = useTold(who, slug), one = book.bought.find((x) => x.sold?.some((s) => s.at === at)), stack = book.stacks.find((s) => s.at === at);
  if (one) return <Got who={who} where={{ tap: one.b, slug }} at={at} open={[slug]} quiet />;
  return stack ? <Ask sales={[stack]} name={stackName(stack)} first quiet write={(_, cents) => changeTold(who, slug, (b) => setStack(b, at, cents))} /> : null;
}

/** `at`: of the sale a moment ago, which is asked about; else all that are written down. `open`: the shows that are open today. */
export function Got({ who, where: w, open, at, quiet }: { who: number; where: Bought; open: readonly string[]; at?: number; quiet?: boolean }) {
  const it = useTold(who, w.slug).bought.find((x) => x.b === w.tap);
  return it ? <Ask sales={(it.sold ?? []).filter((s) => at === undefined || s.at === at)} name={it.name} label={it.label} first={at !== undefined} quiet={quiet} write={(at, cents) => writeGot(who, w, at, cents, open)} /> : null;
}
type Some = Pick<Sale, "at" | "cents" | "n">;
function Ask({ sales, name, label = "", first, quiet, write }: { sales: readonly Some[]; name: string; label?: string; /** Sold a moment ago. */ first: boolean; /** Without the amounts. */ quiet?: boolean; write: (at: number, cents: number) => boolean }) {
  const [Pad, setPad] = useState<ComponentType<PadProps> | null>(null), [asked, setAsked] = useState<Some | null>(null), [lost, setLost] = useState(""), from = useRef<HTMLElement | null>(null);
  const card: Asked = { id: 0, key: "", name, line: "", label, v: 0, vendor: "", booth: "" };
  const ask = (s: Some) => {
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
          {s.cents > 0 && !quiet && <span>Got <b className="text-ink" translate="no">{formatMoney(s.cents)}</b>{s.n > 1 && ` for ${s.n}`}</span>}
          <button type="button" onClick={() => ask(s)} className={SMALL_LINK}>{s.cents ? (quiet ? "Change what you got" : "Change the amount") : first ? "What did you get? (optional)" : "Write down what you got"}<span className="sr-only"> for {name}</span></button>
        </span>
      ))}
      {lost && <span role="alert" className="font-bold">{lost}</span>}
      {asked && Pad && <Pad cards={[card]} onSave={() => {}} onClose={close} got={{ cents: asked.cents, n: asked.n, onSave: (cents) => { if (!write(asked.at, cents)) setLost("This phone would not keep it, so it goes when you leave this page."); close(); } }} />}
    </>
  );
}

"use client";
import { plural } from "@/components/format";
import { useQuickBox } from "./box";
import { isSent } from "./kept";

/** On My case: cards typed on the quick page without signal go out from here too. Draws nothing while there are none. */
export function SendKept({ who, slug }: { who: number; slug: string }) {
  const { state } = useQuickBox(who, slug);
  const left = state.lines.filter((l) => !isSent(l) && !l.gone).length;
  if (!left) return null;
  return <p role="status" className="mb-4 rounded-lg bg-reserved-bg px-3 py-2 font-semibold text-reserved-fg">{state.trouble || `${plural(left, "card")} you typed ${left === 1 ? "is" : "are"} still on this phone and ${left === 1 ? "goes" : "go"} into your case with the next bit of signal.`}</p>;
}

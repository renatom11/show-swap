"use client";
// Cards on their way into a case are in another one on the same day (src/lib/same-day.ts): one question for all of them, before anything is saved.
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/cx";
import { Button, Input, SubmitButton } from "@/components/ui";
import { MOST_FIELDS, sameLabels, sameSays, sameWaits, type SameAnswer, type SameAsk, type SameDo } from "@/lib/same-day";

const ORDER: SameDo[] = ["here", "there", "later"];
/** In a form it is answered by sending the form again (sameOf). Elsewhere `onAnswer` gets the answer. `only`: some of the three. */
export function SameDay({ ask, onAnswer, only = ORDER, says = true, disabled, className }: { ask: SameAsk; onAnswer?: (answer: SameAnswer) => void; only?: SameDo[]; /** Not where the sentence stands already. */ says?: boolean; disabled?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null), [n, setN] = useState<Record<string, string>>({}), labels = sameLabels(ask), one = ask.several.length > MOST_FIELDS;
  useEffect(() => { if (says) box.current?.scrollIntoView({ block: "nearest" }); }, [ask, says]);
  const field = (name: string, label: string, max: number) => <Input key={name} label={label} name={name} type="number" inputMode="numeric" min={0} max={max} value={n[name] ?? String(max)} onChange={(e) => setN({ ...n, [name]: e.target.value })} className="[&_input]:w-28" />;
  const answer = (what: SameDo) => {
    const num = (k: string, max: number) => { const v = n[k]; return v !== undefined && /^\d+$/.test(v) ? Math.min(Number(v), max) : max; };
    onAnswer?.({ do: what, ...(one ? n.each !== undefined && { each: num("each", 9999) } : ask.several.length > 0 && { along: Object.fromEntries(ask.several.map((s) => [s.id, num(`along-${s.id}`, s.copies)])) }) });
  };
  return (
    <div ref={box} role={says ? "alert" : undefined} data-same-day className={cx(says && "rounded-xl border-2 border-ink bg-surface p-3 text-ink [grid-column:1/-1]", className)}>
      {says && <p className="leading-snug font-bold wrap-anywhere">{sameSays(ask)}</p>}
      {sameWaits(ask).map((w, i) => <p key={i} className="mt-1 leading-snug wrap-anywhere" data-waits>{w}</p>)}
      {ask.several.length > 0 && (
        <div className="mt-2 grid gap-2">
          {one ? field("each", `You have several copies of ${ask.several.length} of them. How many of each go to ${ask.to}?`, Math.max(...ask.several.map((s) => s.copies)))
            : ask.several.map((s) => field(`along-${s.id}`, `You have ${s.copies}${ask.of === 1 ? "" : ` of ${s.name}`}. How many go to ${ask.to}?`, s.copies))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2 [&>button]:max-w-full [&>button]:wrap-anywhere">
        {ORDER.filter((o) => only.includes(o)).map((o) => onAnswer
          ? <Button key={o} type="button" variant={o === "here" ? "primary" : "secondary"} disabled={disabled} onClick={() => answer(o)}>{labels[o]}</Button>
          : <SubmitButton key={o} name="same" value={o} variant={o === "here" ? "primary" : "secondary"} pendingLabel="Saving…">{labels[o]}</SubmitButton>)}
      </div>
    </div>
  );
}

"use client";

// The check page: which quantities change, and the two things that only the owner of the file knows: whether it counts what was sold at the
// table, and whether 0 means sold out. The rules are in src/lib/data/import-counts.ts.
import { useState } from "react";
import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Notice } from "@/components/ui";
import type { SalesSaid } from "@/lib/data";
import { HowMany } from "../_components/HowMany";
import type { ActionResult } from "../_lib/options";
import type { ImportPreview, ImportSaved } from "./types";

const FIRST = 20, LINK = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
const promisedWords = (n: number) => `${n} ${n === 1 ? "is" : "are"} promised to somebody`;

export function Changes({ preview: { changes, sales, zero }, said, onSaid, zero: out, onZero }: { preview: ImportPreview; /** Null: not answered for this file. */ said: SalesSaid | null; onSaid: (s: SalesSaid) => void; zero: boolean; onZero: (on: boolean) => void }) {
  const [all, setAll] = useState(false);
  const by = said ?? "", waits = sales !== null && said === null;
  const rows = waits ? [] : changes.rows.filter((r) => r.now[by] !== r.was), { n, inCase } = waits ? { n: 0, inCase: 0 } : changes.total[by], shown = all ? rows : rows.slice(0, FIRST);
  if (!n && !sales && !zero) return null;
  return (
    <section aria-labelledby="what-changes" className="space-y-3 rounded-xl border-2 border-line-strong bg-surface p-4">
      <h3 id="what-changes" className="type-title text-lg">What changes</h3>
      {sales && (
        <fieldset id="sold-here" tabIndex={-1} className="min-w-0 scroll-mt-4 outline-none">
          <legend className="font-bold">{sales.n === 1 ? "1 copy was sold at your table. Is it already taken off in this file?" : `${plural(sales.n, "copy", "copies")} were sold at your table. Are they already taken off in this file?`}</legend>
          <p className="text-sm text-muted wrap-anywhere">{sales.example}</p>
          {sales.said && <p className="text-sm text-muted">Last time: {sales.said === "yes" ? "Yes" : "No"}.</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {([["yes", `Yes, I took ${sales.n === 1 ? "it" : "them"} off`], ["no", `No, the file does not know about ${sales.n === 1 ? "it" : "them"}`], ["", "I’m not sure"]] as const).map(([value, label]) => (
              <button
                key={value} type="button" aria-pressed={said === value} onClick={() => onSaid(value)}
                className={cx("min-h-11 max-w-full rounded-lg border-2 px-3 py-1.5 text-left font-bold wrap-anywhere", said === value ? "border-primary ring-2 ring-primary" : "border-line-strong hover:border-ink")}
              >{label}</button>
            ))}
          </div>
        </fieldset>
      )}
      <div aria-live="polite">
        {n > 0 ? <p className="font-bold">{n === 1 ? "1 quantity changes" : `${n.toLocaleString("en-US")} quantities change`}{inCase > 0 && `, ${n === inCase ? (n === 1 ? "in your case" : "all of them in your case") : `${inCase.toLocaleString("en-US")} of them in your case`}`}.</p> : sales && !waits && <p className="font-bold">No quantity changes.</p>}
      </div>
      {n > 0 && (
        <ul className="space-y-1 text-sm wrap-anywhere">
          {shown.map((r) => <li key={r.id}>{r.name}: <b className="whitespace-nowrap tabular-nums">{r.was} → {r.now[by]}</b>{r.promised > 0 && r.now[by] <= r.promised && ` (${promisedWords(r.promised)})`}</li>)}
          {all && n > rows.length && <li>And {plural(n - rows.length, "more card")}.</li>}
        </ul>
      )}
      {!all && n > shown.length && <button type="button" className={LINK} onClick={() => setAll(true)}>Show all {n.toLocaleString("en-US")}</button>}
      {zero && (
        <div className="border-t border-line pt-3">
          <p className="font-bold">{plural(zero.inCase || zero.n, "card")} {(zero.inCase || zero.n) === 1 ? "has" : "have"} quantity 0 in your file{zero.inCase > 0 && ` and ${zero.inCase === 1 ? "is" : "are"} in your case`}.{zero.often && " Does 0 mean sold out in this file?"}</p>
          {zero.inCase > 0 && zero.n > zero.inCase && <p className="text-sm">{plural(zero.n - zero.inCase, "more card")} with 0 {zero.n - zero.inCase === 1 ? "is" : "are"} only in My cards.</p>}
          {zero.names.length > 0 && (
            <>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1 font-bold">
                <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={out} onChange={(e) => onZero(e.target.checked)} />
                {zero.inCase > 0 ? (zero.inCase === 1 ? "Take it out of the case" : "Take them out of the case") : zero.n === 1 ? "Yes, none is left" : "Yes, none of them is left"}
              </label>
              <p className="text-sm">{zero.n === 1 ? "It stays" : "They stay"} in My cards, with quantity 0.</p>
              <details className="text-sm" open={zero.names.length <= 5}>
                <summary className="w-fit min-h-11 content-center font-bold">Which {zero.names.length === 1 ? "one" : "ones"}</summary>
                <ul className="max-h-80 space-y-1 overflow-y-auto wrap-anywhere">{zero.names.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </details>
            </>
          )}
          {zero.promised.length > 0 && <p className="text-sm wrap-anywhere"><b>Left in the case:</b> {zero.promised.map((c) => `${c.name} (${promisedWords(c.n)})`).join("; ")}.</p>}
        </div>
      )}
    </section>
  );
}

/** After "I'm not sure": the cards in question, with the number changeable right there. */
export function CountThese({ n, cards }: ImportSaved["count"]) {
  const [done, setDone] = useState<Record<number, ActionResult>>({});
  return (
    <Notice>
      <b>Count {n === 1 ? "this one" : `these ${n.toLocaleString("en-US")}`} at the table.</b>
      <ul className="divide-y divide-line">
        {cards.map((c) => (
          <li key={c.id} className="pt-2 wrap-anywhere">
            <b>{c.name}</b> <span className="text-sm">{c.about}</span>
            <p className="text-sm">{c.words}</p>
            {done[c.id] && <p role={done[c.id].ok ? "status" : "alert"} className="py-2 font-bold">{done[c.id].message}</p>}
            {!done[c.id]?.ok && <HowMany card={c} least={0} onDone={(r) => setDone((d) => ({ ...d, [c.id]: r }))} />}
          </li>
        ))}
      </ul>
      {n > cards.length && <Link href="/cards?only=look" className={cx(LINK, "inline-flex items-center")}>See all {n.toLocaleString("en-US")} in My cards</Link>}
    </Notice>
  );
}

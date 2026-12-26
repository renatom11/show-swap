"use client";
// What the answers lead to: the few to take out, the tables in walking order, and what protects somebody who is new here. And the page
// for the person behind the table. Worked out on the phone (src/lib/found), so it goes on without signal.
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { AwayTag } from "@/components/away/AwayTag";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { NamesASum } from "@/components/NamesASum";
import { Button } from "@/components/ui";
import { alsoAsk, routeFor, writePlace, type Answers, type FoundHall } from "@/lib/found/box";
import { ALSO, CASED, ELSEWHERE, askAhead, goodToKnow, hallWord, headline, intro, moreFor, noneFor, sayAt, slip, takeOut, whyAt } from "@/lib/found/words";
import { boxNote } from "@/lib/found/note";
import { YOU_COULD_SAY } from "@/lib/say/common";
import { keepRound } from "./kept";

const H2 = "type-title text-2xl", LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

export interface RouteProps { hall: FoundHall; a: Answers; draw: number; heading?: RefObject<HTMLHeadingElement | null>; onShow: () => void }
export function Route({ hall, a, draw, heading, onShow }: RouteProps) {
  const { stops, start, full, none, more } = useMemo(() => routeFor(hall, a, draw), [hall, a, draw]);
  useEffect(() => keepRound(hall.slug, writePlace({ answers: a, draw, show: false }), stops.length), [hall.slug, a, draw, stops.length]);
  const also = alsoAsk(hall, a, stops, draw);
  const onMap = stops.flatMap((s, i) => (s.label ? [{ number: i + 1, booth: s.label, path: s.path }] : [])), base = `/shows/${hall.slug}`;
  return (
    <div data-found={stops.length}>
      <h1 ref={heading} tabIndex={-1} className="type-display text-heading outline-none md:text-4xl">{headline(stops.length)}</h1>
      <p className="mt-3 max-w-2xl text-lg leading-snug">{intro(stops.length, a, full)}</p>
      {hall.wait && stops.length > 0 && <p className="mt-3 max-w-2xl rounded-lg bg-trade-bg px-4 py-3 text-lg leading-snug font-semibold text-trade-fg">{hall.wait}</p>}
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-8">
          {stops.length > 0 && <>
            <section aria-labelledby="found-first"><h2 id="found-first" className={H2}>Before you walk</h2><ul className="mt-2 space-y-2 text-lg leading-snug">{takeOut(a).map((t) => <li key={t}>{t}</li>)}{a.cases === "yes" && <li><Link href={`${base}?q=what+is+a+card+worth`} prefetch={false} className="underline decoration-2 underline-offset-4">{CASED}</Link></li>}</ul></section>
            <section aria-labelledby="found-tables">
              <h2 id="found-tables" className={H2}>Then go here</h2>
              <ol className="mt-3 space-y-5">
                {stops.map((s, i) => (
                  <li key={s.table.id} className="rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5" data-found-table={s.table.id}>
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                      <span className="type-number grid size-9 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong">{i + 1}</span>
                      <div className="min-w-0 flex-1 basis-40">
                        <h3 className="type-title text-xl wrap-anywhere"><Link href={`${base}/vendors/${s.table.id}`} prefetch={false} className="underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{s.table.name}</Link></h3>
                        <p className="mt-1 flex flex-wrap items-center gap-2">{s.table.booth.trim() ? <BoothTag booth={s.table.booth} /> : <span className="font-semibold">Ask at the entrance where they are</span>}<AwayTag away={s.table.away} /></p>
                      </div>
                    </div>
                    {s.steps.length > 0 && <ol className="mt-3 space-y-1 rounded-lg bg-sunken px-3 py-2.5 font-semibold">{s.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>}
                    <p className="mt-3 text-lg leading-snug">{whyAt(s, a)}</p>
                    {s.table.timing && <p className="mt-1.5 text-lg leading-snug font-bold">{s.table.timing}</p>}
                    <p className="mt-4 text-muted">{YOU_COULD_SAY}:</p>
                    <p className="border-l-4 border-primary pl-3 text-lg leading-snug font-semibold">“{sayAt(s, a)}”</p>
                    <Button variant="secondary" size="lg" block className="mt-4" onClick={onShow}>Or show them this page<span className="sr-only">, at {s.table.name}</span></Button>
                    {s.table.to && <Link href={`/inbox/new?vendor=${s.table.to}&show=${hall.id}&ask=box`} prefetch={false} onClick={() => boxNote(s.table.to!, askAhead(a, hall.show))} className={cx(LINK, "mt-1")} data-ask-ahead>Ask them before you go<span className="sr-only">: {s.table.name}</span></Link>}
                  </li>
                ))}
              </ol>
            </section>
            {none.length + more.length > 0 && (
              <div className="max-w-2xl space-y-2 text-lg leading-snug" data-found-none>
                {noneFor(none, a).map((t) => <p key={t}>{t}</p>)}
                {more.map(({ tick, table, second }) => <p key={tick} className="wrap-anywhere">{moreFor([tick], a, second)} <b>{table.name}</b>{table.booth.trim() && <>, <BoothTag booth={table.booth} /></>}.</p>)}
              </div>
            )}
          </>}
          {also && (
            <p className="max-w-2xl rounded-xl border-2 border-line-strong bg-surface p-4 text-lg leading-snug wrap-anywhere" data-found-also={also.why}>
              {ALSO[also.why]} <b>{also.table.name}</b>{also.table.booth.trim() ? <>, <BoothTag booth={also.table.booth} /></> : ""}. {also.why === "jp" ? `They say that they buy Japanese Pokémon cards.${also.table.line ? ` In their words: “${also.table.line}”` : ""} Ask if they take old ones.` : "They say that they buy old Pokémon cards."}{also.table.timing && ` ${also.table.timing}`}
            </p>
          )}
          <div>
            <Points id="found-know" title={stops.length ? "At every table" : "What you can do"} list={stops.length ? goodToKnow(stops, also?.why === "second") : ELSEWHERE} />
            {stops.length > 0 && <NamesASum className="mt-3 text-lg" />}
          </div>
          <p className="max-w-2xl text-lg leading-snug">{hallWord(hall)}</p>
          {!stops.length && <p className="flex flex-wrap gap-3"><Button href="/shows" size="lg">See other shows</Button><Button variant="secondary" size="lg" onClick={onShow}>A page to show at a table</Button></p>}
        </div>
        {hall.map && onMap.length > 0 && <div className="min-w-0 lg:sticky lg:top-20"><h2 className="sr-only">Map</h2><WalkMap showId={0} map={hall.map} live={false} done={[]} start={start} stops={onMap} /></div>}
      </div>
      <p className="mt-8 leading-snug">Know what some of them are? <a href={`${base}/sell`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Sell or trade my cards, card by card</a></p>
    </div>
  );
}
function Points({ id, title, list, className }: { id: string; title: string; list: readonly (readonly [string, string])[]; className?: string }): ReactNode {
  return (
    <section aria-labelledby={id} className={cx("max-w-2xl", className)}>
      <h2 id={id} className={H2}>{title}</h2>
      <ul className="mt-2 space-y-3 text-lg leading-snug">{list.map(([bold, more]) => <li key={bold}><b>{bold}</b> {more}</li>)}</ul>
    </section>
  );
}

/** Turned round to the vendor: what the answers were, and that others are asked too. No name, no list of tables. */
export function Slip({ a, onClose }: { a: Answers; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), s = slip(a);
  useEffect(() => {
    const d = ref.current, from = document.activeElement;
    if (d && !d.open) d.showModal();
    return () => { d?.close(); if (from instanceof HTMLElement && from.isConnected) from.focus(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="found-slip" onCancel={(e) => { e.preventDefault(); onClose(); }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-bg p-0 text-ink" data-found-slip>
      <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pt-5 md:px-6">
        <p className="text-lg text-muted">For the person at the table. Found in a box:</p>
        <h1 id="found-slip" className="type-display mt-1 text-[min(1.875rem,10vw)] wrap-anywhere md:text-5xl">{s.title}</h1>
        <dl className="mt-5 divide-y-2 divide-line border-y-2 border-line">
          {s.rows.map(([k, v]) => <div key={k} className="py-3"><dt className="text-muted">{k}</dt><dd className="type-title text-2xl">{v}</dd></div>)}
        </dl>
        <p className="mt-5 text-xl leading-snug font-bold">{s.wish}</p>
        <p className="mt-2 mb-6 text-xl leading-snug">{s.ask}</p>
        <div className="sticky bottom-0 mt-auto -mx-4 border-t border-line bg-bg px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:-mx-6 md:px-6"><Button block size="lg" onClick={onClose}>Close</Button></div>
      </div>
    </dialog>
  );
}

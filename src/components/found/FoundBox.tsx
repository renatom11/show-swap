"use client";
// "I found a box": one question on a screen, large, then the tables. The answers are behind the # of the address: a reload and the phone's
// back button work, and they are never sent anywhere. The page asks the server for the hall once, and after that it needs no signal.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { Button, Notice } from "@/components/ui";
import { choices, drawLot, nextStep, readPlace, stepsFor, toggled, writePlace, type FoundHall, type Place } from "@/lib/found/box";
import { TICK_ONE, choiceWords, question } from "@/lib/found/words";
import { AnswerIcon, Hint, hasIcon } from "./Drawings";
import { beforeWord, useKeptRound } from "./kept";
import type { RouteProps } from "./Route";

type Parts = { Route: ComponentType<RouteProps>; Slip: ComponentType<{ a: RouteProps["a"]; onClose: () => void }> };
/** The browser's own two, and ours. */
const EVENTS = ["hashchange", "popstate", "found:hash"] as const;
function onHash(f: () => void) {
  for (const e of EVENTS) window.addEventListener(e, f);
  return () => { for (const e of EVENTS) window.removeEventListener(e, f); };
}
const LINK = "inline-flex min-h-11 text-left items-center font-bold underline decoration-2 underline-offset-4";

export function FoundBox({ hall }: { hall: FoundHall }) {
  const hash = useSyncExternalStore(onHash, () => location.hash, () => ""), place = useMemo(() => readPlace(hash), [hash]);
  const { answers: a, draw, ticks = [] } = place, step = nextStep(a), kept = useKeptRound(hall.slug), at = `${step}${Object.keys(a).length}`;
  // The half with the tables is large and only for the phone, so it comes by itself while the questions are answered.
  const [parts, setParts] = useState<Parts | null>(null), [lost, setLost] = useState(false);
  // Asked this way, the build leaves the route and its words out of the Worker: only the phone ever works it out.
  const load = useCallback(() => { if (typeof window !== "undefined") void import("./Route").then((m) => { setParts({ Route: m.Route, Slip: m.Slip }); setLost(false); }, () => setLost(true)); }, []);
  useEffect(load, [load]);

  const top = useRef<HTMLHeadingElement>(null), was = useRef<string | null>(null), since = useRef(0), ours = useRef(false);
  // Every screen starts at its top, for eyes and for screen readers.
  useEffect(() => {
    if (was.current !== null && was.current !== at) { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }
    was.current = at;
  }, [at]);

  /** By way of pushState, which Next.js knows about: a hash set by hand would be gone after the next refresh of the page. */
  const go = (to: Place, how: "pushState" | "replaceState" = "pushState") => {
    window.history[how](null, "", `${location.pathname}${location.search}${writePlace(to)}`);
    window.dispatchEvent(new Event("found:hash"));
  };
  const answer = (key: string, time: number) => {
    // A second tap of an unsteady hand does not answer the next question.
    if (time - since.current < 400) return;
    since.current = time;
    go({ answers: { ...a, [step!]: key }, draw: draw || drawLot(), show: false });
  };
  // What is ticked is in the address too: "The question before" and a reload find it as it was.
  const [none, setNone] = useState(false);
  const tick = (key: string) => { setNone(false); go({ answers: {}, draw: draw || drawLot(), show: false, ticks: toggled(ticks, key) }, "replaceState"); };
  const next = (time: number) => (ticks.length ? answer(ticks.join("+"), time) : setNone(true));
  const open = () => { ours.current = true; go({ ...place, show: true }); };
  const close = () => {
    if (!ours.current) return go({ ...place, show: false }, "replaceState");
    ours.current = false;
    window.history.back();
  };
  const before = (): Place => {
    const done = stepsFor(a).filter((s) => a[s]), less = { ...a };
    delete less[done[done.length - 1]];
    return { answers: less, draw, show: false, ...(done.length === 1 && { ticks: a.what!.split("+") }) };
  };
  const first = step === "what", steps = stepsFor(a);
  const nav = (
    <p className="mb-2 flex flex-wrap items-center justify-between gap-x-6">
      {first ? <Link href={`/shows/${hall.slug}`} className={LINK}><span aria-hidden="true" className="mr-1.5">←</span>{hall.show}</Link>
        : <button type="button" className={LINK} onClick={() => go(before(), "replaceState")}><span aria-hidden="true" className="mr-1.5">←</span>{step ? "The question before" : "Change the last answer"}</button>}
      {step && !first && <span className="text-muted">Question {steps.indexOf(step) + 1} of {steps.length}</span>}
      {!step && <button type="button" className={LINK} onClick={() => go({ answers: {}, draw: 0, show: false })}>Start again</button>}
    </p>
  );
  if (!step) {
    return (
      <>
        {nav}
        {parts ? <parts.Route hall={hall} a={a} draw={draw} heading={top} onShow={open} />
          : lost ? <Notice tone="error" className="mt-4">No signal just now, and the tables need it once. Your answers are still here.<br /><Button variant="secondary" className="mt-3" onClick={load}>Try again</Button></Notice>
          : <h1 className="type-display text-heading">Finding your tables…</h1>}
        {parts && place.show && <parts.Slip a={a} onClose={close} />}
        {/* A table may stop buying, or somebody goes for lunch. */}
        {!hall.wait && !place.show && <AutoRefresh everyMs={120_000} />}
      </>
    );
  }
  const { ask, look } = question(step, a), list = choices(step, a);
  const Ask = first ? "h2" : "h1";
  return (
    <div className="max-w-2xl" data-found-step={step}>
      {nav}
      {first && (
        <>
          <h1 className="type-display text-heading md:text-4xl">Found a box of cards?</h1>
          <p className="mt-3 text-lg leading-snug">Answer a few questions by looking at them. You get a short round of the tables here that buy or know such cards, and what to say there.</p>
          <p className="mt-2 leading-snug text-muted">No account. Your answers stay on this phone.</p>
          {kept && (
            <div className="mt-5" data-found-before>
              <Button size="lg" variant="secondary" block onClick={() => go(readPlace(kept.hash))}>{beforeWord(kept.tables)}</Button>
              <p className="mt-3 text-lg leading-snug">Or start again:</p>
            </div>
          )}
        </>
      )}
      <Ask ref={top} tabIndex={-1} id="found-ask" className={first ? "type-title mt-7 text-2xl outline-none" : "type-display text-heading outline-none md:text-4xl"}>{ask}</Ask>
      <Hint step={step} a={a} />
      <div id="found-look">{look.map((l) => <p key={l} className="mt-2 text-lg leading-snug">{l}</p>)}</div>
      {first ? (
        <form onSubmit={(e) => { e.preventDefault(); next(e.timeStamp); }}>
          <ul role="group" aria-labelledby="found-ask" className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {list.map((key) => {
              const { label, note } = choiceWords(step, key, a), on = ticks.includes(key);
              return (
                <li key={key} className={cx(key === "unsure" && "sm:col-span-2")}>
                  <label className={cx("flex min-h-14 w-full cursor-pointer items-center gap-[min(1rem,4vw)] rounded-xl border-2 bg-surface px-[min(1rem,4vw)] py-2 hover:border-ink", on ? "border-ink" : "border-line-strong")}>
                    <input type="checkbox" name="what" value={key} checked={on} onChange={() => tick(key)} className="size-[min(1.75rem,8vw)] shrink-0 accent-primary" />
                    <span className="min-w-0 flex-1 wrap-anywhere"><b className="block text-xl leading-tight">{label}</b>{note && <span className="block leading-snug text-muted">{note}</span>}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {none && <p role="alert" className="mt-3 text-lg leading-snug font-bold">{TICK_ONE}</p>}
          <Button type="submit" size="lg" block className="mt-4">Next</Button>
        </form>
      ) : <ul aria-labelledby="found-ask" className="mt-5 space-y-3">
        {list.map((key) => {
          const { label, note } = choiceWords(step, key, a);
          return (
            <li key={key}>
              <button type="button" onClick={(e) => answer(key, e.timeStamp)} data-answer={key} className="flex min-h-16 w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border-2 border-line-strong bg-surface px-4 py-2 text-left hover:border-ink active:bg-sunken">
                {hasIcon(key) && <AnswerIcon of={key} />}
                <span className="min-w-0 flex-1 basis-40"><b className="block text-xl leading-tight">{label}</b>{note && <span className="block leading-snug text-muted">{note}</span>}</span>
              </button>
            </li>
          );
        })}
      </ul>}
      {first && <p className="mt-6 leading-snug">You know your cards? <Link href={`/shows/${hall.slug}/sell`} className={LINK}>Sell or trade my cards</Link></p>}
    </div>
  );
}

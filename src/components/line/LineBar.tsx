"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { Button } from "@/components/ui/Button";
import { NOT_TODAY, backWords } from "@/lib/away";
import { atBooth, beforeWords, type MyNumber, type Told } from "@/lib/line/words";
import { poll } from "@/lib/poll";
import { useAwake } from "../awake";
import { ask, keyOf, putAway, show, tell, type Kept } from "./kept";

/** Between two questions, for as long as somebody is looking: next in line or called, and further back. */
const SOON_MS = 20_000, LATER_MS = 45_000;
const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const ORDER = ["called", "passed", "over", "waiting"];

export function LineBar({ kept, lost, shown }: { kept: Kept; lost: boolean; shown: number }) {
  const { who, slug, numbers } = kept, path = usePathname();
  const called = numbers.find((n) => n.state === "called"), close = Boolean(called) || numbers.some((n) => n.state === "waiting" && n.before <= 1), key = called ? keyOf(called) : "";
  // What the phone had when it was opened may be long over.
  useEffect(() => { void ask(who, slug); }, [who, slug]);
  useEffect(() => poll(() => ask(who, slug), close ? SOON_MS : LATER_MS, { display: true, fresh: 5000 }), [who, slug, close]);
  useEffect(() => {
    if (!key) return;
    if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.([300, 150, 300, 150, 300]);
    const title = document.title, words = `Your turn: number ${called!.number}`;
    const say = () => { if (document.title !== words) document.title = words; };
    say();
    const t = setInterval(say, 2000);
    return () => { clearInterval(t); if (document.title === words) document.title = title; };
    // Once for each call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, path]);
  const screen = numbers.find((n) => n.id === shown && n.state === "called");
  // The page of the table says the rest itself.
  const list = numbers.filter((n) => n.state !== "waiting" || path !== n.href).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  const asOf = lost && <span className="block text-sm">No signal. This was at {new Date(kept.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/ [AP]M$/, "")}.</span>;
  return (
    <>
      {list.length > 0 && (
        <>
          {list.map((n) => (n.state === "called" ? (
            <div key={n.id} role="alert" className="sticky top-(--header-h) z-30 flex items-center justify-between gap-3 bg-primary px-4 py-2.5 text-[min(1rem,20px)] text-on-primary" data-line-called>
              <p className="min-w-0 flex-1 leading-snug wrap-anywhere"><b className="block text-[min(1.125rem,24px)]">Your turn: number {n.number}</b>{n.coming ? "They wait for you at" : "Go to"} {atBooth(n)}. Kept until {n.until}.{asOf}</p>
              <button type="button" onClick={() => show(n.id)} className="min-h-12 shrink-0 rounded-lg bg-surface px-[min(1.25rem,20px)] font-bold text-ink">Show it</button>
            </div>
          ) : n.state === "waiting" ? (
            <Link key={n.id} href={`${n.href}#number`} data-line-bar className="flex min-h-12 flex-wrap items-center gap-x-3 border-b border-line-strong bg-sunken px-4 py-2 leading-snug -outline-offset-3">
              <b className="wrap-anywhere">Number {n.number}, {atBooth(n)}</b><span>{waits(n)}{asOf}</span>
            </Link>
          ) : <Ended key={n.id} n={n} who={who} slug={slug} />))}
        </>
      )}
      {screen && <Screen key={screen.id} n={screen} who={who} slug={slug} lost={lost} />}
    </>
  );
}
const waits = (n: MyNumber) => (n.away === NOT_TODAY ? backWords(n.away) : n.away ? `Table empty until about ${n.away}` : n.quiet ? `Nobody called for ${n.quiet} minutes` : n.before ? beforeWords(n.before) : "You are next. Start walking");

function Ended({ n, who, slug }: { n: MyNumber; who: number; slug: string }) {
  const [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false);
  const back = async () => { setBusy(true); setWrong(await tell(who, slug, n.id, "again")); setBusy(false); };
  return (
    <div role="status" className="border-b border-line-strong bg-sunken px-4 py-3" data-line-ended={n.state}>
      <p className="leading-snug wrap-anywhere">{n.state === "over" ? n.why : <><b>Number {n.number} was called</b> at {atBooth(n)}. Been there? Then all is well.{n.back && " Missed it? Your place is not lost."}</>}</p>
      {wrong && <p role="alert" className="mt-1 font-bold text-danger-text">{wrong}</p>}
      <div className="mt-1 flex flex-wrap gap-x-5">
        {n.back && <button type="button" disabled={busy} onClick={back} className={PLAIN}>Get back near the front</button>}
        <button type="button" onClick={() => { if (n.state === "passed" && n.back) void tell(who, slug, n.id, "done"); putAway(n); }} className={PLAIN}>{n.back ? "I was there" : "OK"}</button>
      </div>
    </div>
  );
}

/** To hold up to the vendor, across a table and three people. */
function Screen({ n, who, slug, lost }: { n: MyNumber; who: number; slug: string; lost: boolean }) {
  const box = useRef<HTMLDialogElement>(null), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false);
  useAwake();
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  const say = async (what: Told) => { setBusy(true); setWrong(await tell(who, slug, n.id, what)); setBusy(false); };
  return (
    <dialog ref={box} aria-labelledby="line-number" onCancel={(e) => { e.preventDefault(); show(0); }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain bg-bg p-0 text-ink" data-line-screen>
      <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => show(0)} className={cx(PLAIN, "self-end px-2")}>Close</button>
        <h2 id="line-number" className="felt rounded-xl px-4 py-5 text-center">
          <span className="block text-xl font-bold">Number</span>
          <span className="type-number block text-[clamp(7rem,45vw,14rem)] leading-[0.9]" translate="no">{n.number}</span>
        </h2>
        <p className="type-title mt-4 text-2xl wrap-anywhere">It is your turn at {atBooth(n)}</p>
        <p className="mt-1 text-lg leading-snug wrap-anywhere">{n.booth && `${n.vendor}. `}Your place is kept until <b>{n.until}</b>.</p>
        {lost && <p className="mt-1 leading-snug">No signal just now. Your place is kept all the same.</p>}
        {n.way.length > 0 && <ol className="mt-3 list-decimal space-y-1 pl-6 leading-snug">{n.way.map((w) => <li key={w}>{w}</li>)}</ol>}
        {n.map && <p><Link href={n.map} onClick={() => show(0)} className={PLAIN}>Show me on the map</Link></p>}
        {wrong && <p role="alert" className="mt-2 font-bold text-danger-text">{wrong}</p>}
        <div className="mt-auto pt-4">
          {n.coming ? (
            <>
              <p role="status" className="mb-2 leading-snug">They know that you are coming.</p>
              <Button size="lg" block disabled={busy} onClick={() => say("done")}>I’m at the table</Button>
            </>
          ) : <Button size="lg" block disabled={busy} onClick={() => say("coming")}>I’m on my way</Button>}
          <Button variant="secondary" size="lg" block className="mt-2" disabled={busy} onClick={() => say("leave")}>Go ahead without me</Button>
        </div>
      </div>
    </dialog>
  );
}

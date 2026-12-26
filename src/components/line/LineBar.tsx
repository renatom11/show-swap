"use client";
import { clockAt } from "@/lib/clock";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { Button } from "@/components/ui/Button";
import { atBooth, endedSays, numberSays, type MyNumber, type Told } from "@/lib/line/words";
import { poll } from "@/lib/poll";
import { useAwake } from "../awake";
import { aloud, aloudNews } from "../aloud";
import { useHeight, useRoom } from "../height";
import { ask, gaveUp, keyOf, mineAt, putAway, show, tell, type Gave, type Kept } from "./kept";

/** Between two questions, for as long as somebody is looking: next in line or called, and further back. */
const SOON_MS = 20_000, LATER_MS = 45_000;
const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** Their number comes before everything else, and what has ended after the news about their holds (./LineStrip.tsx). */
const ORDER = ["called", "waiting", "passed", "over"], LIVE = 2;
const inOrder = (a: MyNumber, b: MyNumber) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state);
const ended = (n: MyNumber) => ORDER.indexOf(n.state) >= LIVE;

export function LineBar({ kept, lost, shown, news }: { kept: Kept; lost: boolean; shown: number; /** Something about a hold stands below. */ news: boolean }) {
  const { who, slug, numbers } = kept, path = usePathname();
  const called = numbers.find((n) => n.state === "called"), close = Boolean(called) || numbers.some((n) => n.state === "waiting" && n.before <= 1), key = called ? keyOf(called) : "";
  const bar = useRef<HTMLDivElement>(null);
  useHeight(bar, "--call-h", Boolean(called));
  // Measured in full first, before anything is painted: only where that is too much for the screen it says no more than what to do and where.
  const { room, wide } = useRoom("--call-h"), full = `${room} ${wide} ${lost} ${called ? numberSays(called).now : ""}`, [tooMuch, setTooMuch] = useState(""), short = tooMuch === full;
  useLayoutEffect(() => {
    if (wide && !short && bar.current && bar.current.offsetHeight > room) setTooMuch(full);
  }, [room, wide, short, full]);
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
  // Their call is an alert below. That they are next is said once as well, when it comes while a page is open.
  const next = numbers.find((n) => n.state === "waiting" && !n.before && path !== n.href), was = useRef(numbers.filter((n) => n.before).map((n) => n.id));
  useEffect(() => {
    if (next && was.current.includes(next.id)) aloudNews(`Number ${next.number}, ${atBooth(next)}: ${numberSays(next).how}. ${numberSays(next).now}`, true);
    was.current = numbers.filter((n) => n.before).map((n) => n.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when their place changes
  }, [numbers]);
  const screen = numbers.find((n) => n.id === shown && n.state === "called");
  // The page of the table says the rest itself, unless other notices would stand above it.
  const list = numbers.filter((n) => !ended(n) && (n.state === "called" || path !== n.href || news || numbers.some(ended))).sort(inOrder);
  const asOf = lost && <span className="block text-sm">No signal. This was at {clockAt(kept.at)}.</span>;
  return (
    <>
      {list.length > 0 && (
        <>
          {list.map((n) => (n.state === "called" && short ? (
            <div key={n.id} ref={bar} role="alert" className="sticky top-(--top-h) z-30 flex items-center justify-between gap-2 bg-primary px-3 py-1.5 text-[min(1rem,20px)] leading-tight text-on-primary" data-line-called="short">
              <p className="min-w-0 flex-1"><b className="block">Your turn</b><span className="line-clamp-2 wrap-anywhere first-letter:uppercase">{n.booth ? `booth ${n.booth}` : atBooth(n)}</span><span className="sr-only">{numberSays(n).how}. {numberSays(n).now}{asOf}</span></p>
              <button type="button" onClick={() => show(n.id)} className="min-h-11 shrink-0 rounded-lg bg-surface px-2.5 font-bold text-ink">Show it</button>
            </div>
          ) : n.state === "called" ? (
            <div key={n.id} ref={bar} role="alert" className="sticky top-(--top-h) z-30 flex items-center justify-between gap-3 bg-primary px-4 py-2.5 text-[min(1rem,20px)] text-on-primary" data-line-called>
              <p className="min-w-0 flex-1 leading-snug wrap-anywhere"><b className="block text-[min(1.125rem,24px)]">{numberSays(n).how}</b>{numberSays(n).now}{asOf}</p>
              <button type="button" onClick={() => show(n.id)} className="min-h-12 shrink-0 rounded-lg bg-surface px-[min(1.25rem,20px)] font-bold text-ink">Show it</button>
            </div>
          ) : (
            <Link key={n.id} id="number-bar" href={`${n.href}#number`} data-line-bar className="flex min-h-12 flex-wrap items-center gap-x-3 border-b border-line-strong bg-sunken px-4 py-2 leading-snug -outline-offset-3">
              <b className="wrap-anywhere">Number {n.number}, {atBooth(n)}</b><span>{numberSays(n).how}. {numberSays(n).now}{asOf}</span>
            </Link>
          )))}
        </>
      )}
      {screen && <Screen key={screen.id} n={screen} who={who} slug={slug} lost={lost} />}
    </>
  );
}

/** Called and gone by, or closed: below all that still runs. */
export function EndedOnes({ kept }: { kept: Kept }) {
  return <>{kept.numbers.filter(ended).sort(inOrder).map((n) => <Ended key={n.id} n={n} who={kept.who} slug={kept.slug} />)}</>;
}

/** The page of the table shows it by itself. */
const whereItIs = (n: MyNumber) => (location.pathname === n.href ? "number" : "number-bar");

function Ended({ n, who, slug }: { n: MyNumber; who: number; slug: string }) {
  const [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false);
  const back = async () => { setBusy(true); const w = await tell(who, slug, n.id, "again"), now = mineAt(n.table); setWrong(w); setBusy(false); if (!w && now) aloud(`You are back in line with number ${now.number}. ${numberSays(now).how}.`, whereItIs(now)); };
  return (
    <div className="border-b border-line-strong bg-sunken px-4 py-3" data-line-ended={n.state}>
      <p className="leading-snug wrap-anywhere">{n.state === "over" ? n.why : <><b>{endedSays(n)[0]}</b>{endedSays(n)[1]}</>}</p>
      {wrong && <p role="alert" className="mt-1 font-bold text-danger-text">{wrong}</p>}
      <div className="mt-1 flex flex-wrap gap-x-5">
        {n.back && <button type="button" disabled={busy} onClick={back} className={PLAIN}>Get back near the front</button>}
        <button type="button" onClick={() => { if (n.state === "passed" && n.back) void tell(who, slug, n.id, "done"); putAway(n); aloud("Put away."); }} className={PLAIN}>{n.back ? "I was there" : "OK"}</button>
      </div>
    </div>
  );
}

/** "Go ahead without me" was tapped a moment ago, perhaps in a pocket. */
export function Given({ gave }: { gave: Gave }) {
  const [wrong, setWrong] = useState("");
  const undo = async () => { const w = await tell(gave.who, gave.slug, gave.id, "back"), now = mineAt(gave.table); setWrong(w); if (!w && now) aloud(`You have number ${now.number} again. ${numberSays(now).how}.`, whereItIs(now)); };
  return (
    <div id="number-given" className="border-b border-line-strong bg-sunken px-4 py-2 leading-snug" data-line-given>
      <p className="flex flex-wrap items-center gap-x-5"><b className="wrap-anywhere">You gave number {gave.number} up at {gave.at}.</b><span className="flex gap-x-5"><button type="button" onClick={undo} className={PLAIN}>Undo</button><button type="button" onClick={() => { gaveUp(null); aloud("Put away."); }} className={PLAIN}>OK</button></span></p>
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
    </div>
  );
}

/** To hold up to the vendor, across a table and three people. */
function Screen({ n, who, slug, lost }: { n: MyNumber; who: number; slug: string; lost: boolean }) {
  const box = useRef<HTMLDialogElement>(null), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false);
  useAwake();
  // Closed while it is still on the page: then the browser puts the focus back where it was. Safari gives a button that was tapped none, so there
  // it goes to "Show it".
  useLayoutEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    return () => {
      d?.close();
      setTimeout(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>("[data-line-called] button")?.focus({ preventScroll: true }); });
    };
  }, []);
  const say = async (what: Told) => {
    setBusy(true);
    const w = await tell(who, slug, n.id, what);
    setWrong(w);
    setBusy(false);
    if (!w) aloud(what === "coming" ? "They know that you are coming." : what === "leave" ? `You gave number ${n.number} up. You can undo that.` : `Number ${n.number} is done.`, what === "leave" ? "number-given" : what === "coming" ? "line-number" : undefined);
  };
  return (
    <dialog ref={box} aria-labelledby="line-number" onCancel={(e) => { e.preventDefault(); show(0); }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain bg-bg p-0 text-ink" data-line-screen>
      <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => show(0)} className={cx(PLAIN, "self-end px-2")}>Close</button>
        <h2 id="line-number" className="felt rounded-xl px-4 py-5 text-center">
          <span className="block text-xl font-bold">Number</span>
          <span className="type-number block text-[clamp(7rem,45vw,14rem)] leading-[0.9]" translate="no">{n.number}</span>
        </h2>
        <p className="type-title mt-4 text-2xl wrap-anywhere">{numberSays(n).how}</p>
        <p className="mt-1 text-lg leading-snug wrap-anywhere">{numberSays(n).now}{n.booth && ` ${n.vendor}.`}</p>
        {n.unheard && <p className="mt-1 text-lg leading-snug font-bold">Hold it up so they see it.</p>}
        {lost && <p className="mt-1 leading-snug">No signal just now. Your place is kept all the same.</p>}
        {n.way.length > 0 && <ol className="mt-3 list-decimal space-y-1 pl-6 leading-snug">{n.way.map((w) => <li key={w}>{w}</li>)}</ol>}
        {n.map && <p><Link href={n.map} onClick={() => show(0)} className={PLAIN}>Show me on the map</Link></p>}
        {wrong && <p role="alert" className="mt-2 font-bold text-danger-text">{wrong}</p>}
        <div className="mt-auto pt-4">
          {n.coming ? (
            <>
              <p className="mb-2 leading-snug">They know that you are coming.</p>
              <Button size="lg" block disabled={busy} onClick={() => say("done")}>I’m at the table</Button>
            </>
          ) : <Button size="lg" block disabled={busy} onClick={() => say("coming")}>I’m on my way</Button>}
          <Button variant="secondary" size="lg" block className="mt-2" disabled={busy} onClick={() => say("leave")}>Go ahead without me</Button>
        </div>
      </div>
    </dialog>
  );
}

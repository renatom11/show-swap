"use client";
// "Kids' hunt" on the grown-up's phone. One question to the server makes a hunt; after that nothing is sent, so it goes on without signal.
// Large, and one thing at a time: the person it is for may not read yet.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { CardFace } from "@/components/CardFace";
import { HardCase } from "@/components/HardCase";
import Link from "@/components/Link";
import { Button, Input, Notice, Radio } from "@/components/ui";
import type { Hunt, HuntStop, HuntTask, KindTable } from "@/lib/kids/types";
import { Certificate } from "./Certificate";
import { KindList } from "./KindList";
import { begin, find, keepHunt, next, useHunt, type KeptHunt } from "./kept";

/** `saved`: opened without signal on a phone that has no copy of the show. */
export function KidsHunt({ slug, show, welcome, not = "", pokemon = false, saved }: { slug: string; show: string; welcome: KindTable[]; /** Why no hunt can be made now. */ not?: string; /** "Mostly Pokémon" can be chosen. */ pokemon?: boolean; saved?: boolean }) {
  const kept = useHunt(slug);
  const top = useRef<HTMLHeadingElement>(null), step = kept ? `${kept.at}${kept.told}` : "", was = useRef<string | null>(null);
  // Every screen starts at its top, for eyes and for screen readers.
  useEffect(() => {
    if (kept === undefined) return;
    if (was.current !== null && was.current !== step) { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }
    was.current = step;
  }, [kept, step]);
  /** Small hands tap twice. A tap counts when the screen has been there for a moment. */
  const since = useRef(0);
  const go = (to: KeptHunt | null) => {
    const now = Date.now();
    if (now - since.current < 500) return;
    since.current = now;
    keepHunt(to);
  };
  const back = !saved && <p className="mb-1"><Link href={`/shows/${slug}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show || kept?.hunt.show}</Link></p>;
  if (kept === undefined) return <>{back}<h1 className="type-display text-heading md:text-4xl">Kids’ hunt</h1><p className="mt-3 text-muted">One moment…</p></>;
  if (!kept) return <>{back}<h1 ref={top} tabIndex={-1} className="type-display text-heading outline-none md:text-4xl">Kids’ hunt</h1><Setup slug={slug} not={not} pokemon={pokemon} welcome={welcome} onHunt={(h) => { since.current = Date.now(); keepHunt(begin(h)); }} /></>;

  const { hunt, at, told, found } = kept, task = hunt.tasks[at], stop = task && hunt.stops[task.stop];
  if (!task) return <>{back}<End heading={top} kept={kept} onNew={() => go(null)} /></>;
  const leaves = hunt.tasks[at + 1]?.stop !== task.stop;
  return (
    <>
      {back}
      <p className="type-number text-lg text-muted">{at + 1} of {hunt.tasks.length}</p>
      {told ? (
        <>
          <h1 ref={top} tabIndex={-1} className="type-display mt-1 text-[min(2.25rem,13vw)] outline-none md:text-5xl">You found {task.what}!</h1>
          <p className="mt-5 text-2xl leading-snug font-semibold">{task.fact}</p>
          {leaves && stop.kids && <Says stop={stop} />}
          <Button size="lg" block className="mt-8 min-h-18! text-2xl!" onClick={() => go(next(kept))}>{at + 1 < hunt.tasks.length ? "Next one" : "Finish"}</Button>
        </>
      ) : <Spot key={at} heading={top} hunt={hunt} at={at} task={task} stop={stop} onFound={() => go(find(kept))} onSkip={() => go(next(kept))} />}
      {!told && <Stop key={`stop${at}`} onStop={() => go(null)} />}
      <p className="sr-only" role="status">{found.length} found</p>
    </>
  );
}

const Says = ({ stop }: { stop: HuntStop }) => (
  <p className="mt-6 rounded-xl border-2 border-line-strong bg-surface p-4 text-lg leading-snug"><b>{stop.name}</b>{stop.booth && <>, table <b className="type-number">{stop.booth}</b></>}, says: “{stop.kids}”</p>
);

function Setup({ slug, not, pokemon, welcome, onHunt }: { slug: string; not: string; pokemon: boolean; welcome: KindTable[]; onHunt: (h: Hunt) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), asking = useRef(false);
  const start = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (asking.current) return;
    const f = new FormData(e.currentTarget);
    asking.current = true;
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/kids/${slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: Number(f.get("d")), m: Number(f.get("m")), p: f.get("p") === "1" }) });
      const a = (await r.json()) as { hunt?: Hunt; error?: string };
      if (a.hunt) return onHunt(a.hunt);
      setError(a.error ?? "That did not work. Try again.");
    } catch {
      setError("There is no internet just now. You need it for a moment to start a hunt. After that the hunt works without it.");
    } finally { asking.current = false; setBusy(false); }
  };
  return (
    <>
      <p className="mt-3 text-lg leading-snug">Find a few things together, at tables near each other. You hold the phone and read out loud. Stay together.</p>
      {not ? <Notice className="mt-6">{not}</Notice> : <><form onSubmit={start} className="mt-6 space-y-6">
        <fieldset>
          <legend className="type-title mb-1 text-xl">How old is your child?</legend>
          <Radio name="d" value="1" label="About 4 to 6" /><Radio name="d" value="2" label="7 to 9" defaultChecked /><Radio name="d" value="3" label="10 and up" />
        </fieldset>
        {pokemon && (
          <fieldset>
            <legend className="type-title mb-1 text-xl">What do they like?</legend>
            <Radio name="p" value="" label="A bit of everything" defaultChecked /><Radio name="p" value="1" label="Mostly Pokémon" />
          </fieldset>
        )}
        <fieldset>
          <legend className="type-title mb-1 text-xl">How long?</legend>
          <Radio name="m" value="30" label="About 30 minutes" defaultChecked /><Radio name="m" value="60" label="About an hour" />
        </fieldset>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" size="lg" block aria-disabled={busy}>{busy ? "Looking at the tables…" : "Start the hunt"}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">We keep nothing about your child. {pokemon ? "The age and what they like only change the hunt." : "The age only makes the hunt easier or harder."} At the end you can put a name on a paper. The name stays on this phone.</p></>}
      {welcome.length > 0 && (
        <details className="mt-6">
          <summary className="min-h-11 py-2 font-bold">Tables that are glad to see kids</summary>
          <KindList slug={slug} tables={welcome} />
        </details>
      )}
    </>
  );
}

function Spot({ heading, hunt, at, task, stop, onFound, onSkip }: { heading: React.RefObject<HTMLHeadingElement | null>; hunt: Hunt; at: number; task: HuntTask; stop: HuntStop; onFound: () => void; onSkip: () => void }) {
  const [hint, setHint] = useState(false), [typed, setTyped] = useState(""), [off, setOff] = useState(false);
  // What to look for in large letters, and how to tell under it.
  const cut = task.say.indexOf(". ") + 1, say = cut ? task.say.slice(0, cut) : task.say, more = cut ? task.say.slice(cut + 1) : "";
  const { check } = task, table = stop.booth ? <>table <b className="type-number">{stop.booth}</b></> : <b>{stop.name}</b>;
  const named = hunt.easy || !stop.row, first = at === 0 || hunt.tasks[at - 1].stop !== task.stop;
  const found = (e?: FormEvent) => {
    e?.preventDefault();
    const n = Number.parseFloat(typed.replace(/^\D+/, ""));
    if (check && !off && Number.isFinite(n) && (n < check.min || n > check.max)) return setOff(true);
    onFound();
  };
  return (
    <form onSubmit={found}>
      <p className="mt-1 text-xl leading-snug">{first ? "Go to " : "Stay at "}{named ? <>{table}{stop.booth && <>, {stop.name}</>}</> : <>a table in row <b className="type-number">{stop.row}</b></>}</p>
      {!named && first && <p className="text-muted">Can you find the right table in this row? “Hint” tells you which one it is.</p>}
      <h1 ref={heading} tabIndex={-1} className="type-display mt-3 text-[min(2.25rem,13vw)] leading-tight outline-none md:text-5xl">{say}</h1>
      {more && <p className="mt-3 text-xl leading-snug">{more}</p>}
      <Sign task={task} easy={hunt.easy} />
      {check && (
        <Input
          className="mt-6" label={check.ask} optional value={typed} onChange={(e) => { setTyped(e.target.value); setOff(false); }} inputMode="decimal" autoComplete="off" maxLength={9}
        />
      )}
      {off && <Notice className="mt-3">{check!.max > 1000 ? "That card is newer. There is an older one here." : "That number is too big. There is a smaller one here."}</Notice>}
      <Button type="submit" size="lg" block className="mt-6 min-h-18! text-2xl!">{off ? "Take this one anyway" : "Found it!"}</Button>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" aria-expanded={hint} onClick={() => setHint(!hint)}>Hint</Button>
        <Button variant="secondary" size="lg" onClick={onSkip}>Skip</Button>
      </div>
      {hint && <Hint hunt={hunt} task={task} stop={stop} />}
    </form>
  );
}

/** What to look for on the label of a hard case, by task: not everybody knows what such a case looks like. */
const LABEL: Record<string, string> = { ten: "10", low: "5", grownup: "1970", before: "1990", other: "CGC" };
function Sign({ task: { key, sign, card }, easy }: { task: HuntTask; easy: boolean }): ReactNode {
  if (LABEL[key]) return <figure className="mt-6"><svg viewBox="4 0 100 150" aria-hidden="true" className="mx-auto h-60" data-slab><HardCase label={LABEL[key]} /></svg><figcaption className="mt-2 text-center">A hard plastic case. The label is at the top, inside the case.</figcaption></figure>;
  const box = "mt-6 grid h-36 place-items-center rounded-2xl border-2 border-line-strong";
  if (sign[0] === "#") return <div aria-hidden="true" className={box} style={{ background: sign }} />;
  if (sign === "flag") return <div aria-hidden="true" className={box} style={{ background: "linear-gradient(90deg, #c8102e 0 33.4%, #fff 33.4% 66.6%, #1d3f94 66.6%)" }} />;
  if (sign) return <div aria-hidden="true" className={`${box} type-display bg-surface text-8xl`}>{sign}</div>;
  return easy && <figure className="mt-6"><div className="mx-auto w-40"><CardFace card={card} /></div><figcaption className="mt-2 text-center">This is one example. Others are right too.</figcaption></figure>;
}

function Hint({ hunt, task, stop }: { hunt: Hunt; task: HuntTask; stop: HuntStop }) {
  const i = hunt.stops.indexOf(stop);
  return (
    <section aria-label="Hint" className="mt-5 rounded-xl border-2 border-line-strong bg-surface p-4">
      <p className="text-lg leading-snug">Go to {stop.booth && <>table <b className="type-number">{stop.booth}</b>, </>}<b>{stop.name}</b>. Look for one of these:</p>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-lg font-bold">{task.like.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="mt-3 leading-snug">Other cards can be right too. Some of these may be sold. You do not see one? Ask at the table together.</p>
      {hunt.map && stop.label && <div className="mt-4"><WalkMap showId={0} map={hunt.map} stops={[{ number: i + 1, booth: stop.label, path: stop.path }]} done={[]} start={i === 0 ? hunt.start : null} live={false} /></div>}
    </section>
  );
}

/** Two taps, so that a small hand does not end it. */
function Stop({ onStop }: { onStop: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <p className="mt-8 flex flex-wrap items-center gap-x-3">
      {sure ? <>End this hunt?<Button variant="ghost" size="sm" onClick={onStop}>Yes, end it</Button><Button variant="ghost" size="sm" onClick={() => setSure(false)}>Keep going</Button></>
        : <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setSure(true)}>End this hunt</Button>}
    </p>
  );
}

function End({ heading, kept: { hunt, found }, onNew }: { heading: React.RefObject<HTMLHeadingElement | null>; kept: KeptHunt; onNew: () => void }) {
  const things = found.map((i) => hunt.tasks[i].what), last = hunt.stops[hunt.tasks[hunt.tasks.length - 1].stop];
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="type-display text-4xl outline-none md:text-5xl">{things.length ? "Great hunt!" : "That was a good walk."}</h1>
      <p className="mt-3 text-xl leading-snug">{things.length ? `${things.length === 1 ? "One thing" : `${things.length} things`} found.` : "Do you want to try again?"}</p>
      {last.kids && <Says stop={last} />}
      {things.length > 0 && <Certificate found={things} show={hunt.show} day={hunt.day} />}
      <Button variant={things.length ? "ghost" : "primary"} size="lg" className="mt-6" onClick={onNew}>Another hunt</Button>
    </>
  );
}

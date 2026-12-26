"use client";
// Behind the table: how many people wait and one button, "I'm free". Nothing at all while nobody waits. For the vendor on My case and for
// whoever helps at the table. Taps wait on the phone for a signal, but not for long: nobody is called for a moment that has passed.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LATE_FREE_MIN, callSays, inLine, outLoud, peopleWait, stillShut, type TableLine as Line } from "@/lib/line/words";
import { afterFree, cameSays, lineAtOpen, lineNews, type Freed, type Was } from "@/lib/line/hears";
import { aloud, aloudNews } from "../aloud";
import { ourAnswer } from "../answer";
import { outbox, type Unsent } from "../outbox";
import { hearLine, useHeard } from "./heard";
import { keepLine, lineKey, saidLine } from "./said";

interface Tap extends Unsent { /** 0: the vendor. */ help: number; say: "free" | "came" | "on" | "off" | "last"; n: number; tap: string }
const keyOf = (t: Pick<Tap, "base" | "help" | "say" | "n">) => `${t.base}:${t.help}:${t.say === "free" ? "free" : t.say === "came" ? `came${t.n}` : "numbers"}`;
const box = outbox<Tap>({
  name: "showswap:free", keyOf,
  body: ({ help, say, n, tap, at }) => ({ tap, ageMs: Math.max(0, Date.now() - at), ...(help ? { help, act: "line", ref: n, say } : { free: n || 1, say }) }),
  sortOut: (kept, now) => {
    const stale = kept.filter((k) => now - k.at > (k.say === "free" ? LATE_FREE_MIN : 12 * 60) * 60_000);
    return { stale, send: kept.filter((k) => !stale.includes(k)) };
  },
  tooLate: "There was no signal, so nobody was called. Free now? Tap “I’m free” again.",
});

export interface TableLineProps { who: number; base: string; /** The number of the helper at this table, or 0 for the vendor. */ help: number; first: Line | null; /** Only the switch, for the vendor's settings. */ only?: "switch"; /** The switch stands here too while there is no line, at a table without cards. */ always?: boolean }
const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
/** So long the button is not there after a tap: a second tap in the same movement is not a second free moment. */
const PAUSE_MS = 2500;
/** So long the answer to "I'm free" may take. Then the number is said as it stands on the screen: a customer is waiting. */
const ANSWER_MS = 3000;
const newTap = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const put = (at: Pick<Tap, "who" | "base" | "help">, say: Tap["say"], n = 0) => box.put({ ...at, say, n, at: Date.now(), tap: newTap() });
/** Also after "Done for today" (my-shows/[slug]/away), which ends the line or closes it to new people. */
export const refreshLine = (base: string) => refresh(base, 0);
/** True once it is known how the line is. */
const refresh = (base: string, help: number): Promise<boolean> =>
  fetch(`${base}/live?of=${help ? "help" : "table"}`, { cache: "no-store" }).then((r) => r.json()).then((a: { line?: Line | null }) => { if (a.line !== undefined) hearLine(a.line); return a.line !== undefined; }).catch(() => false);

/** "1 and 3", "1, 3 and 4" */
const list = (n: readonly number[]) => `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;

/**
 * Somebody stands here without a phone. The number comes from the server, because the line has one count: without signal there is none, and
 * the same tap tried again gives the same one.
 */
function OnFoot({ who, base, help, line, given, setGiven, note }: Pick<TableLineProps, "who" | "base" | "help"> & { line: Line | null; /** Kept by TableLine: the first number turns the switch into the line. */ given: number; setGiven: (n: number) => void; /** Only the number that was given here. */ note?: boolean }) {
  const [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), [tap, setTap] = useState("");
  const last = Math.max(0, ...(line?.feet ?? []).filter((n) => !line!.called.some((c) => c.n === n)));
  const send = async (say: "foot" | "unfoot", n = 0) => {
    const id = tap || newTap();
    setBusy(true); setTap(id); setWrong("");
    let got: { ok?: true; n?: number; line?: Line | null; error?: string } | null = null;
    try {
      got = await ourAnswer(await fetch(`${base}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, tap: id, say, ...(help ? { help, act: "line", ref: n } : { free: n || 1 }) }), signal: AbortSignal.timeout(8000) }), "ok");
    } catch { /* no signal */ }
    setBusy(false);
    if (got) setTap("");
    if (!got || got.error) return setWrong(got ? `${got.error}.` : `No signal, so ${say === "foot" ? "there is no number yet" : `number ${n} is still in the line`}. Try again in a moment.`);
    setGiven(got.n ?? 0);
    if (got.line) hearLine(got.line);
    else void refresh(base, help);
    aloud(got.n ? `Number ${got.n}. Tell them, or write it down.` : `Number ${n} is taken back.`, got.n ? "on-foot" : undefined);
  };
  const number = given > 0 && given === last && <p id="on-foot" className="my-2 rounded-lg border-2 border-line-strong px-3 py-2 leading-snug"><b className="type-title block text-2xl">Number {given}</b>Tell them, or write it down.</p>;
  if (note) return number;
  return (
    <div className="mt-2" data-on-foot>
      {number}
      <p className="flex flex-wrap items-center gap-x-2 leading-snug"><span>{given > 0 && given === last ? "Somebody else without a phone?" : "Somebody here without a phone?"}</span><button type="button" disabled={busy} onClick={() => send("foot")} className={PLAIN}>{busy ? "One moment…" : "Give them a number"}</button></p>
      {last > 0 && <button type="button" disabled={busy} onClick={() => send("unfoot", last)} className={`${PLAIN} text-sm`}>Take number {last} back</button>}
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
    </div>
  );
}

/** How many wait and how many were called, as this page shows it now, for what else on it asks about them. */
export function useInLine({ who, base, help, first }: Omit<TableLineProps, "only" | "always">): { waiting: number; called: number; /** Numbers were given today, and nobody new gets one: what visitors make of that. */ shut: string; giveAgain: () => void } {
  const line = useHeard(first), mine = box.use().unsent.filter((t) => t.who === who && t.base === base && t.help === help);
  return {
    ...counted(line, mine), shut: line?.off && line.last && !mine.some((t) => t.say === "on") ? stillShut(line.off) : "",
    giveAgain: () => { put({ who, base, help }, "on"); aloud("You give numbers again.", "stop-numbers"); },
  };
}
const counted = (line: Line | null, mine: readonly Tap[]) => inLine(line, mine.find((t) => t.say === "free")?.n, mine.flatMap((t) => (t.say === "came" ? t.n : [])));

export function TableLine({ who, base, help, first, only, always }: TableLineProps) {
  const line = useHeard(first), { unsent, trouble, lost } = box.use(), [justNow, setJustNow] = useState(false);
  const mine = unsent.filter((t) => t.who === who && t.base === base && t.help === help), free = mine.find((t) => t.say === "free"), turning = mine.find((t) => t.say === "on" || t.say === "off" || t.say === "last");
  const [asks, setAsks] = useState(false), [given, setGiven] = useState(0);
  // "I'm free" was tapped here: who was called before, and whether the number has been said without waiting any longer.
  const tapped = useRef<Freed & { answered?: true } | null>(null), was = useRef<Line | null | undefined>(undefined), owed = useRef(false), [answers, setAnswers] = useState(0);
  useEffect(() => box.onSent(() => {
    const t = box.waiting().some((x) => x.base === base && x.help === help && x.say === "free") ? null : tapped.current;
    void refresh(base, help).then((known) => { if (known && t) t.answered = true; setAnswers((a) => a + 1); });
  }), [base, help]);
  // What has to be said out loud is known once the server has answered: only then whether they can hear a call at all, or somebody else was called.
  const refused = Object.keys(trouble).some((k) => k === `${base}:${help}:free`);
  useEffect(() => {
    const key = lineKey(base, help > 0), kept = saidLine(who, key), opens = was.current === undefined, before = was.current ?? null, t = tapped.current, got = t && !only ? afterFree(line, t, { answered: t.answered, refused }) : null;
    was.current = line;
    if (only) return;
    if (got) {
      tapped.current = null;
      if (got.text || !t!.said) aloud(got.text, got.n ? `came-${got.n}` : "line-free");
    }
    if (!opens && before === line) return;
    // What this tab has said, also on the page before this one, and what this page has shown since.
    const known: Was | null = !kept ? before : {
      last: Math.max(kept.last, before?.last ?? 0), off: (before?.off ?? kept.off) as Line["off"], missed: before?.missed ?? (kept.missed ? { n: kept.missed } : null), called: [...(before?.called ?? []), ...kept.called.map((n) => ({ n }))],
    };
    const text = opens ? lineAtOpen(known, line) : lineNews(known, line, got?.n);
    const keep = () => { const l = was.current; owed.current = false; keepLine(who, key, { last: l?.last, missed: l?.missed?.n ?? 0, called: (l?.called ?? []).map((c) => c.n), off: l?.off ?? "" }); };
    // While something waits to be said, nothing counts as said.
    if (text) { owed.current = true; aloudNews(text, false, keep); } else if (!owed.current) keep();
  }, [line, answers, refused, only, who, base, help]);
  const send = (say: Tap["say"], n = 0) => put({ who, base, help }, say, n);
  const freeNow = (n: number) => {
    const t: NonNullable<typeof tapped.current> = { n, had: (line?.called ?? []).map((c) => c.n) }, foot = Boolean(line?.feet.includes(n));
    tapped.current = t;
    send("free", n); setJustNow(true);
    setTimeout(() => { if (tapped.current === t) { t.said = true; aloud(`${callSays(n, { foot })}${foot ? "" : " Their phone does not know yet."}`, "line-say"); } }, ANSWER_MS);
  };
  useEffect(() => {
    if (!justNow) return;
    const t = setTimeout(() => setJustNow(false), PAUSE_MS);
    return () => clearTimeout(t);
  }, [justNow]);
  const wrong = Object.entries(trouble).filter(([k]) => k.startsWith(`${base}:${help}:`));
  const open = (line?.waiting ?? 0) + (line?.called.length ?? 0), ending = turning ? turning.say === "last" : line?.off === "last";
  // The last ones have been called: then it is off like after "No numbers today".
  const off = turning ? turning.say === "off" : Boolean(line?.off) && !(ending && open);
  // Whoever waits is not sent away by one tap. Is only somebody on the way who was called, they are waited for.
  const there = counted(line, mine);
  const people = there.waiting === 1 ? "One person is waiting." : `${there.waiting} people are waiting.`;
  const answer = (say: "last" | "off") => {
    setAsks(false); send(say);
    aloud(say === "last" ? "No new numbers. Whoever has one is still called." : `No more numbers today.${there.waiting + there.called ? " Everybody who waited was told." : ""}`, "numbers-off");
  };
  const came = (n: number) => {
    const others = (line?.called ?? []).map((c) => c.n).filter((c) => c !== n && !mine.some((t) => t.say === "came" && t.n === c)), waiting = line?.waiting ?? 0;
    send("came", n);
    // After the last one of the day comes a question (away/LastOne.tsx), and that says it.
    const asks = ending && !help && !lost && !waiting && !others.length;
    aloud(asks ? "" : cameSays(n, waiting, line?.next ?? 0, others), waiting ? "line-free" : others.length ? `came-${others[0]}` : undefined);
  };
  const stop = () => { if (!there.waiting) return answer(there.called ? "last" : "off"); setAsks(true); aloud(`${people} What about them?`, "stop-asks"); };
  const question = asks && there.waiting > 0 && !off && (
    <div id="stop-asks" role="group" aria-label="No numbers today" className="mt-3 grid gap-2 border-t border-line pt-3" data-stop>
      <p className="font-bold">{people}</p>
      <Button variant="secondary" onClick={() => answer("last")}>No new numbers, I still call {there.waiting === 1 ? "this one" : `these ${there.waiting}`}</Button>
      <Button variant="secondary" onClick={() => answer("off")}>Send everybody away</Button>
      <button type="button" onClick={() => { setAsks(false); aloud("Nothing was changed.", "stop-numbers"); }} className={`${PLAIN} w-fit`}>Never mind</button>
    </div>
  );
  const again = <Button size="sm" variant="secondary" className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5" disabled={Boolean(turning)} onClick={() => { send("on"); aloud("You give numbers again.", "stop-numbers"); }}>Give numbers again</Button>;

  const troubles = wrong.map(([k, text]) => <p key={k} role="alert" className="mb-3 rounded-lg bg-sold-bg px-4 py-3 font-bold text-sold-fg">{text}{/[.?!]$/.test(text) ? "" : "."} <button type="button" onClick={() => { box.forget(k); aloud("Put away.", "line-free"); }} className={PLAIN}>OK</button></p>);
  // The line and the switch have the same buttons, and a line can begin or end without the page being drawn anew: so it is decided here, and by
  // one rule, which of the two is there. Said no a while ago: that stands with the switch, and there is no line to look at.
  const lined = line !== null && !(line.off && line.off !== "quiet" && !line.undo && !open);
  const foot = { who, base, help, line, given, setGiven };
  if (only && lined) return <div className="mt-4 border-t border-line pt-4"><OnFoot {...foot} note /><a href="#line" className={`${PLAIN} inline-flex items-center`}>Your numbers are at the top of this page</a></div>;
  if (only || (always && !lined)) {
    return (
      <div className={only ? "mt-4 border-t border-line pt-4" : "mb-4 rounded-xl border border-line bg-surface p-3"} data-line-switch>
        {always && troubles}
        <div id={off ? "numbers-off" : undefined} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-48 leading-snug">{off ? "Visitors can’t take a number today." : "When your table is busy, visitors can take a number and come back when you are free."}</p>
          {off ? again : <Button id="stop-numbers" size="sm" variant="secondary" className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5" onClick={stop}>No numbers today</Button>}
        </div>
        {!off && <OnFoot {...foot} />}
      </div>
    );
  }
  if (!lined) return troubles.length ? <div className="mb-4">{troubles}</div> : null;
  if (off) {
    return (
      <section id="line" aria-label="Numbers" className="mb-4 rounded-xl border border-line-strong bg-surface px-4 py-3" data-line="off">
        {troubles}
        <div id="numbers-off" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role={line.off === "quiet" ? "status" : undefined} className="min-w-0 flex-1 basis-48 leading-snug">{line.off === "quiet" ? "Nobody was called for a long time, so the numbers have ended. Everybody who waited was told." : "No more numbers today. Everybody who waited was told."}{line.off && line.feet.length > 0 && <b> {line.feet.length > 1 ? `Numbers ${list(line.feet)} have` : `Number ${line.feet[0]} has`} no phone: tell them yourself.</b>}</p>
          {again}
        </div>
      </section>
    );
  }
  // What was tapped counts on this screen at once: the vendor says the number out loud, signal or not.
  const calling = free && !line.called.some((c) => c.n === free.n) ? free.n : 0, now = calling || (line.called.at(-1)?.n ?? 0), rest = line.waiting - (calling && calling === line.next ? 1 : 0);
  return (
    <section id="line" aria-label="People waiting" className="mb-4 scroll-mt-[calc(var(--header-h)+0.75rem)] rounded-xl border-2 border-line-strong bg-surface p-4" data-line="on">
      {troubles}
      {/* Said by aloud, once and when it is certain. */}
      <div id="line-say">
        {now > 0 && (line.called.some((c) => c.n === now && c.unheard)
          ? <><p className="type-title text-2xl" data-wave>Number {now} can’t hear you call</p><p className="mt-1 text-lg leading-snug">Look for a phone that shows {now}. Wave, do not call.</p></>
          : <p className="type-title text-2xl" data-say>Say {outLoud(now)}</p>)}
        {line.feet.includes(now) && <p className="mt-1 leading-snug">They have no phone, so they only hear you.</p>}
        {calling > 0 && !line.feet.includes(now) && <p className="mt-1 leading-snug">{lost ? "No signal here, so their phone does not know yet. It hears it as soon as there is some." : "Calling them on their phone…"}</p>}
        {!calling && line.missed && <p className="leading-snug">Number {line.missed.n} {line.missed.left ? "is not coming" : "did not come"}.{now > 0 && ` Number ${now} is called instead.`}</p>}
      </div>
      {!calling && line.called.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {line.called.map((c) => (
            <li key={c.n} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
              <span className="min-w-0 leading-snug wrap-anywhere">Number {c.n} {c.coming ? "is on the way" : "was called"}{c.card && `, for ${c.card}`}. Place kept until {c.until}.{c.unheard && c.n !== now && " They can’t hear you call: wave."}</span>
              {!mine.some((t) => t.say === "came" && t.n === c.n) && <button id={`came-${c.n}`} type="button" onClick={() => came(c.n)} className={PLAIN}>Number {c.n} is here</button>}
            </li>
          ))}
        </ul>
      )}
      {line.waiting > 0 && !calling && (
        <>
          <p className={now ? "mt-3 border-t border-line pt-3 leading-snug" : "type-title text-xl"}>{peopleWait(line.waiting, line.next)}</p>
          {line.card && <p className="leading-snug wrap-anywhere">Number {line.next} comes for {line.card}.</p>}
          {line.quiet > 0 && <p className="mt-1 leading-snug font-bold">Nobody was called for {line.quiet} minutes, and they know. If this goes on, their numbers end.</p>}
          {justNow
            ? <p className="mt-3 flex min-h-14 items-center justify-center text-muted">One moment…</p>
            : <Button id="line-free" size="lg" block variant={now ? "secondary" : "primary"} className="mt-3" onClick={() => freeNow(line.next)}>{now ? `Free again: call number ${line.next}` : "I’m free"}</Button>}
        </>
      )}
      {calling > 0 && rest > 0 && <p className="mt-3 border-t border-line pt-3 leading-snug">{rest} more waiting.</p>}
      {!ending && <OnFoot {...foot} />}
      {ending ? <div id="numbers-off" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3"><p>No new numbers.</p>{!help && again}</div> : !help && !question && <button id="stop-numbers" type="button" onClick={stop} className={`${PLAIN} mt-1 text-sm`}>No numbers today</button>}
      {question}
    </section>
  );
}

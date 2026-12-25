"use client";
// Behind the table: how many people wait and one button, "I'm free". Nothing at all while nobody waits. For the vendor on My case and for
// whoever helps at the table. Taps wait on the phone for a signal, but not for long: nobody is called for a moment that has passed.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LATE_FREE_MIN, inLine, outLoud, peopleWait, type TableLine as Line } from "@/lib/line/words";
import { aloud } from "../aloud";
import { ourAnswer } from "../answer";
import { outbox, type Unsent } from "../outbox";
import { hearLine, useHeard } from "./heard";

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

export interface TableLineProps { who: number; base: string; /** The number of the helper at this table, or 0 for the vendor. */ help: number; first: Line | null; /** Only the switch, for the vendor's settings. */ only?: "switch" }
const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
/** So long the button is not there after a tap: a second tap in the same movement is not a second free moment. */
const PAUSE_MS = 2500;
const newTap = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
/** Also after "Done for today" (my-shows/[slug]/away), which ends the line or closes it to new people. */
export const refreshLine = (base: string) => refresh(base, 0);
const refresh = (base: string, help: number) => {
  fetch(`${base}/live?of=${help ? "help" : "table"}`, { cache: "no-store" }).then((r) => r.json()).then((a: { line?: Line | null }) => { if (a.line !== undefined) hearLine(a.line); }, () => {});
};

/** "1 and 3", "1, 3 and 4" */
const list = (n: readonly number[]) => `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;

/**
 * Somebody stands here without a phone. The number comes from the server, because the line has one count: without signal there is none, and
 * the same tap tried again gives the same one.
 */
function OnFoot({ who, base, help, line }: Omit<TableLineProps, "first" | "only"> & { line: Line | null }) {
  const [given, setGiven] = useState(0), [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), [tap, setTap] = useState("");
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
    else refresh(base, help);
    aloud(got.n ? `Number ${got.n}. Tell them, or write it down.` : `Number ${n} is taken back.`, got.n ? "on-foot" : undefined);
  };
  return (
    <div className="mt-2" data-on-foot>
      {given > 0 && given === last && <p id="on-foot" className="my-2 rounded-lg border-2 border-line-strong px-3 py-2 leading-snug"><b className="type-title block text-2xl">Number {given}</b>Tell them, or write it down.</p>}
      <p className="flex flex-wrap items-center gap-x-2 leading-snug"><span>{given > 0 && given === last ? "Somebody else without a phone?" : "Somebody here without a phone?"}</span><button type="button" disabled={busy} onClick={() => send("foot")} className={PLAIN}>{busy ? "One moment…" : "Give them a number"}</button></p>
      {last > 0 && <button type="button" disabled={busy} onClick={() => send("unfoot", last)} className={`${PLAIN} text-sm`}>Take number {last} back</button>}
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
    </div>
  );
}

/** How many wait and how many were called, as this page shows it now, for what else on it asks about them. */
export function useInLine({ who, base, help, first }: Omit<TableLineProps, "only">): { waiting: number; called: number } {
  const line = useHeard(first), mine = box.use().unsent.filter((t) => t.who === who && t.base === base && t.help === help);
  return counted(line, mine);
}
const counted = (line: Line | null, mine: readonly Tap[]) => inLine(line, mine.find((t) => t.say === "free")?.n, mine.flatMap((t) => (t.say === "came" ? t.n : [])));

export function TableLine({ who, base, help, first, only }: TableLineProps) {
  const line = useHeard(first), { unsent, trouble, lost } = box.use(), [justNow, setJustNow] = useState(false);
  const mine = unsent.filter((t) => t.who === who && t.base === base && t.help === help), free = mine.find((t) => t.say === "free"), turning = mine.find((t) => t.say === "on" || t.say === "off" || t.say === "last");
  const [asks, setAsks] = useState(false);
  useEffect(() => box.onSent(() => refresh(base, help)), [base, help]);
  useEffect(() => {
    if (!justNow) return;
    const t = setTimeout(() => setJustNow(false), PAUSE_MS);
    return () => clearTimeout(t);
  }, [justNow]);
  const send = (say: Tap["say"], n = 0) => box.put({ who, base, help, say, n, at: Date.now(), tap: newTap() });
  const wrong = Object.entries(trouble).filter(([k]) => k.startsWith(`${base}:${help}:`));
  const open = (line?.waiting ?? 0) + (line?.called.length ?? 0), ending = turning ? turning.say === "last" : line?.off === "last";
  // The last ones have been called: then it is off like after "No numbers today".
  const off = turning ? turning.say === "off" : Boolean(line?.off) && !(ending && open);
  // Whoever waits is not sent away by one tap. Is only somebody on the way who was called, they are waited for.
  const there = counted(line, mine);
  const stop = () => { if (there.waiting) setAsks(true); else send(there.called ? "last" : "off"); };
  const answer = (say: "last" | "off") => { setAsks(false); send(say); };
  const question = asks && there.waiting > 0 && !off && (
    <div role="group" aria-label="No numbers today" className="mt-3 grid gap-2 border-t border-line pt-3" data-stop>
      <p className="font-bold">{there.waiting === 1 ? "One person is" : `${there.waiting} people are`} waiting.</p>
      <Button variant="secondary" onClick={() => answer("last")}>No new numbers, I still call {there.waiting === 1 ? "this one" : `these ${there.waiting}`}</Button>
      <Button variant="secondary" onClick={() => answer("off")}>Send everybody away</Button>
      <button type="button" onClick={() => setAsks(false)} className={`${PLAIN} w-fit`}>Never mind</button>
    </div>
  );
  const again = <Button size="sm" variant="secondary" className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5" disabled={Boolean(turning)} onClick={() => send("on")}>Give numbers again</Button>;

  if (only) {
    return (
      <div data-line-switch>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-48 leading-snug">{off ? "Visitors can’t take a number today." : ending ? "No new numbers. You still call whoever has one." : "When your table is busy, visitors can take a number and come back when you are free."}</p>
          {off || ending ? again : !question && <Button size="sm" variant="secondary" className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5" onClick={stop}>No numbers today</Button>}
        </div>
        {question}
        {!off && !ending && <OnFoot who={who} base={base} help={help} line={line} />}
      </div>
    );
  }
  const troubles = wrong.map(([k, text]) => <p key={k} role="alert" className="mb-3 rounded-lg bg-sold-bg px-4 py-3 font-bold text-sold-fg">{text}{/[.?!]$/.test(text) ? "" : "."} <button type="button" onClick={() => box.forget(k)} className={PLAIN}>OK</button></p>);
  // Said no a while ago: that stands with the booth details, and here is nothing to look at.
  if (!line || (off && line.off !== "quiet" && !line.undo && !turning)) return troubles.length ? <div className="mb-4">{troubles}</div> : null;
  if (off) {
    return (
      <section id="line" aria-label="Numbers" className="mb-4 rounded-xl border border-line-strong bg-surface px-4 py-3" data-line="off">
        {troubles}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="min-w-0 flex-1 basis-48 leading-snug">{line.off === "quiet" ? "Nobody was called for a long time, so the numbers have ended. Everybody who waited was told." : "No more numbers today. Everybody who waited was told."}{line.off && line.feet.length > 0 && <b> {line.feet.length > 1 ? `Numbers ${list(line.feet)} have` : `Number ${line.feet[0]} has`} no phone: tell them yourself.</b>}</p>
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
      <div aria-live="polite">
        {now > 0 && <p className="type-title text-2xl" data-say>Say {outLoud(now)}</p>}
        {line.feet.includes(now) && <p className="mt-1 leading-snug">They have no phone, so they only hear you.</p>}
        {calling > 0 && !line.feet.includes(now) && <p className="mt-1 leading-snug">{lost ? "No signal here, so their phone does not know yet. It hears it as soon as there is some." : "Calling them on their phone…"}</p>}
        {!calling && line.missed && <p className="leading-snug">Number {line.missed.n} {line.missed.left ? "is not coming" : "did not come"}.{now > 0 && ` Number ${now} is called instead.`}</p>}
      </div>
      {!calling && line.called.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {line.called.map((c) => (
            <li key={c.n} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
              <span className="min-w-0 leading-snug wrap-anywhere">Number {c.n} {c.coming ? "is on the way" : "was called"}{c.card && `, for ${c.card}`}. Place kept until {c.until}.</span>
              {!mine.some((t) => t.say === "came" && t.n === c.n) && <button type="button" onClick={() => send("came", c.n)} className={PLAIN}>Number {c.n} is here</button>}
            </li>
          ))}
        </ul>
      )}
      {line.waiting > 0 && !calling && (
        <>
          <p role="status" className={now ? "mt-3 border-t border-line pt-3 leading-snug" : "type-title text-xl"}>{peopleWait(line.waiting, line.next)}</p>
          {line.card && <p className="leading-snug wrap-anywhere">Number {line.next} comes for {line.card}.</p>}
          {line.quiet > 0 && <p className="mt-1 leading-snug font-bold">Nobody was called for {line.quiet} minutes, and they know. If this goes on, their numbers end.</p>}
          {justNow
            ? <p className="mt-3 flex min-h-14 items-center justify-center text-muted">One moment…</p>
            : <Button size="lg" block variant={now ? "secondary" : "primary"} className="mt-3" onClick={() => { send("free", line.next); setJustNow(true); }}>{now ? `Free again: call number ${line.next}` : "I’m free"}</Button>}
        </>
      )}
      {calling > 0 && rest > 0 && <p className="mt-3 border-t border-line pt-3 leading-snug">{rest} more waiting.</p>}
      {!ending && <OnFoot who={who} base={base} help={help} line={line} />}
      {ending ? <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3"><p>No new numbers.</p>{!help && again}</div> : !help && !question && <button type="button" onClick={stop} className={`${PLAIN} mt-1 text-sm`}>No numbers today</button>}
      {question}
    </section>
  );
}

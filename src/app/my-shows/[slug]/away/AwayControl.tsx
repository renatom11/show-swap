"use client";

import { useEffect, useRef, useState } from "react";
import { SayAloud, aloud } from "@/components/aloud";
import { cx } from "@/components/cx";
import { refreshLine, useInLine, type TableLineProps } from "@/components/line/TableLine";
import { Button } from "@/components/ui";
import { LAST_ONES, MAX_STAND_IN, withLine } from "@/lib/away";
import type { MyAway } from "@/lib/data";
import { useAwayBox, type Tapped } from "./outbox";

const HERE = "You are at your table.";
/** In the header of the vendor's case page: when to go, going, and coming back. `now`: when the server read `view`. `line`: what the page says about the people waiting (TableLine). */
export function AwayControl({ showVendorId, slug, view: given, now, line }: { showVendorId: number; slug: string; view: MyAway; now: number; line: Omit<TableLineProps, "only"> }) {
  const { state, tap } = useAwayBox(showVendorId, slug);
  const [open, setOpen] = useState(false), there = useInLine(line);
  const newer = state.answer && state.answer.now > now ? state.answer : null;
  const view = newer ? newer.view : given;
  const waiting = state.queue.at(-1);
  // The line at the table is another part of this page: it hears of it once the tap is through.
  const ended = useRef(false), sending = waiting !== undefined;
  useEffect(() => { if (ended.current && !sending) { ended.current = false; refreshLine(`/shows/${slug}`); } }, [sending, slug]);
  const closed = view?.back ? there.shut : "", back = useRef(false);
  // The next step is there: said together, and the focus is on it.
  useEffect(() => { if (back.current && closed) { back.current = false; aloud(`${HERE} ${closed}`, "numbers-again"); } }, [closed]);
  if (!view) return null;
  const send = (t: Tapped) => {
    ended.current ||= t.op === "done";
    back.current = t.op === "back";
    tap?.(t);
    setOpen(false);
  };
  const away = view.state !== "here", forecast = view.forecast && withLine(view.forecast, there);

  const trouble = !state.trouble || !waiting ? "" : state.trouble === "signed_out" ? "You are signed out, so that did not go through. Sign in again and it will."
    : waiting.op === "back" ? "No signal. Not sent yet: people still see you as away. It goes out by itself when there is signal."
    : waiting.op === "away" || waiting.op === "done" ? "No signal. Not sent yet: people still see you at the table. It goes out by itself when there is signal."
    : "No signal. Not sent yet. It goes out by itself when there is signal.";
  const says = state.says && (state.says !== LAST_ONES || there.waiting + there.called > 0) ? state.says : "";
  const title = view.state === "gone" ? "You’re done for today" : view.state === "away" ? `You’re away. Back about ${view.about}` : `It is past ${view.about}. Are you back?`;
  // Said in the one place where everything is said (src/components/aloud.tsx), which also finds the focus a new home.
  const heard = [trouble, says, away ? `${title}${/[.?]$/.test(title) ? "" : "."}` : HERE, view.state === "gone" && `Visitors read “${view.about}”.`, view.state === "away" && view.stand_in && `${view.stand_in} is watching your table.`,
    view.missed && `While you were away: ${view.missed.length ? view.missed.join(" ") : "nobody that ShowSwap knows of came by."}`, away && view.answers.join(" ")].filter(Boolean).join(" ");

  return (
    <section aria-label="Stepping away from your table" className={cx("mb-4 rounded-xl border-2 px-3 py-2.5 md:px-4", away ? "border-reserved-fg/40 bg-reserved-bg text-reserved-fg" : "border-line bg-surface")}>
      <SayAloud text={heard} />
      <div>
        {trouble && <p className="mb-2 rounded-lg bg-danger px-3 py-2 font-bold text-on-danger">{trouble}</p>}
        {says && <p className="mb-2 font-bold">{says}</p>}
        {view.missed && (
          <div className="mb-2 flex items-start justify-between gap-3 border-b border-line pb-2">
            <p className="min-w-0 leading-snug wrap-anywhere">
              <b>While you were away:</b> {view.missed.length ? view.missed.join(" ") : "nobody that ShowSwap knows of came by."}
            </p>
            <button type="button" onClick={() => { send({ op: "read" }); aloud("", view.forecast ? "step-away" : "done-today"); }} className="-my-1.5 min-h-11 shrink-0 px-1 font-bold underline decoration-2 underline-offset-4">Got it</button>
          </div>
        )}
        {away && (
          <>
            <p className="type-title text-lg">{title}</p>
            {view.state === "gone" && <p className="leading-snug">Visitors read “{view.about}”. Your cards, holds and booth stay as they are.{/\d/.test(view.about) && " When the doors open, your table is there again by itself."}</p>}
            {view.state === "overdue" && <p className="leading-snug">People see you at your table again.</p>}
            {view.answers.length > 0 && <p className="mt-0.5 leading-snug font-semibold wrap-anywhere">{view.answers.join(" ")}</p>}
          </>
        )}
      </div>

      {/* They may be back only to pack up, so nothing opens by itself. */}
      {closed && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-2" data-still-shut>
          <p className="min-w-0 flex-1 basis-48 font-bold leading-snug">{closed}</p>
          <Button id="numbers-again" size="sm" onClick={there.giveAgain} className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5">Give numbers again</Button>
        </div>
      )}
      {away ? (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button onClick={() => send({ op: "back" })} disabled={Boolean(waiting)} className="flex-1 md:flex-none">I’m back</Button>
            {view.more.slice(0, 2).map((m) => (
              <Button key={m} variant="secondary" onClick={() => send({ op: "more", minutes: m })} disabled={Boolean(waiting)} className="px-4!"><span className="sr-only">Stay away longer: </span>+{m} min</Button>
            ))}
          </div>
          {view.state === "away" && <StandIn key={view.stand_in} name={view.stand_in} busy={Boolean(waiting)} save={(name) => send({ op: "who", name })} />}
        </>
      ) : view.forecast ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-36 text-sm leading-snug wrap-anywhere md:text-base">{forecast!.line}</p>
            <Button id="step-away" size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)} disabled={Boolean(waiting)} className="h-auto! min-h-11! max-w-full whitespace-normal py-1.5">{waiting ? "Sending…" : "Stepping away"}</Button>
          </div>
          {open && (
            <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(min(4rem,100%),1fr))] gap-1.5 md:max-w-xl md:gap-2" role="group" aria-label="For how long?">
              {forecast!.options.map((o) => (
                <button
                  key={o.minutes} type="button" onClick={() => send({ op: "away", minutes: o.minutes })}
                  className="flex min-h-16 min-w-0 flex-col items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-1 py-1.5 text-center leading-tight hover:border-ink"
                >
                  <span className="font-bold">{o.minutes} min</span>
                  <span className={cx("mt-0.5 max-w-full text-xs wrap-anywhere", o.clear ? "text-muted" : "font-bold text-reserved-fg")}>{o.cost}</span>
                </button>
              ))}
            </div>
          )}
          {open && <Done says={view.done.says} due={view.done.due} there={there} busy={Boolean(waiting)} go={(line) => send({ op: "done", line })} />}
        </>
      ) : <><p className="text-sm text-muted">{view.closed}</p><Done says={view.done.says} due={view.done.due} there={there} busy={Boolean(waiting)} go={(line) => send({ op: "done", line })} /></>}
    </section>
  );
}

/** Leaving for good, until the doors open next. One tap, unless somebody has a number here. */
function Done({ says, due, there: { waiting, called }, busy, go }: { says: string; /** Who still comes back for a card that is put aside. */ due: readonly string[]; there: { waiting: number; called: number }; busy: boolean; go: (line: "" | "last" | "off") => void }) {
  const [asks, setAsks] = useState(false), plain = "min-h-11 w-fit text-left font-bold underline decoration-2 underline-offset-4";
  const line = waiting ? (waiting === 1 ? "One person is waiting." : `${waiting} people are waiting.`) : called === 1 ? "One person is on the way to you." : `${called} people are on the way to you.`;
  const back = due.length ? `Still put aside for somebody who comes back: ${due.join("; ")}.` : "", who = [waiting + called ? line : "", back].filter(Boolean).join(" ");
  if (asks && back && !(waiting + called)) {
    return (
      <div id="done-asks" role="group" aria-label="Done for today" className="mt-3 grid gap-2 border-t border-line pt-3" data-done-asks>
        <p className="font-bold wrap-anywhere">{back}</p>
        <Button variant="secondary" disabled={busy} onClick={() => go("")}>I’m done all the same</Button>
        <button type="button" onClick={() => { setAsks(false); aloud("Nothing was changed.", "done-today"); }} className={plain}>Never mind</button>
      </div>
    );
  }
  if (asks && waiting + called > 0) {
    return (
      <div id="done-asks" role="group" aria-label="Done for today" className="mt-3 grid gap-2 border-t border-line pt-3" data-done-asks>
        <p className="font-bold wrap-anywhere">{who}</p>
        <Button variant="secondary" disabled={busy} onClick={() => go("last")}>{waiting ? `No new numbers, I still call ${waiting === 1 ? "this one" : `these ${waiting}`}` : "No new numbers, I wait for them"}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => go("off")}>Send everybody away, I’m done</Button>
        <button type="button" onClick={() => { setAsks(false); aloud("Nothing was changed.", "done-today"); }} className={plain}>Never mind</button>
      </div>
    );
  }
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 leading-snug" data-done>
      <button id="done-today" type="button" disabled={busy} onClick={() => { if (!who) return go(""); setAsks(true); aloud(`${who} What about them?`, "done-asks"); }} className={plain}>Done for today</button>
      <span className="text-sm">Visitors read “{says}”.</span>
    </p>
  );
}

function StandIn({ name, busy, save }: { name: string; busy: boolean; save: (name: string) => void }) {
  const [edit, setEdit] = useState(false);
  if (!edit) {
    return (
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 leading-snug wrap-anywhere">
        {name && <span>{name} is watching your table. Visitors see that.</span>}
        <button type="button" onClick={() => setEdit(true)} className="min-h-11 font-bold underline decoration-2 underline-offset-4">{name ? "Change" : "Somebody is watching my table"}</button>
      </p>
    );
  }
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => { e.preventDefault(); save(String(new FormData(e.currentTarget).get("name") ?? "")); setEdit(false); }}
    >
      <label className="min-w-0 flex-1 text-sm font-bold">
        Who is watching your table?
        <input name="name" defaultValue={name} maxLength={MAX_STAND_IN} autoFocus autoComplete="off" placeholder="Riley" className="mt-1 block min-h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base font-normal text-ink" />
      </label>
      <Button type="submit" variant="secondary" disabled={busy}>Save</Button>
    </form>
  );
}

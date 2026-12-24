"use client";

import Link from "@/components/Link";
import { useEffect, useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { newHandoverCodeAction, undoHandoverAction } from "@/app/handover/actions";
import { plural } from "@/components/format";
import { poll } from "@/lib/poll";
import { QrCode } from "@/components/signs/QrCode";
import { SubmitButton } from "@/components/ui";
import type { HandoverScreen } from "../_desk";

const ASK_EVERY = 3_000;
const LINK = "min-h-11 px-3 font-bold underline decoration-2 underline-offset-4";
const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

/** The code, on white in both themes, until the card has arrived. It asks every few seconds, so the vendor sees it land. */
export function HandoverDesk({ first, showCardId, codeHref, card, back, helping }: { first: HandoverScreen; showCardId: number; codeHref: string; card: string; back: string; /** What the vendor is called, on the phone of somebody who helps at the table: they show the code and nothing more. */ helping?: string }) {
  const [state, setState] = useState(first);
  const [given, setGiven] = useState(first);
  const [trouble, setTrouble] = useState("");
  // An action on this page sends a new first answer along.
  if (given !== first) {
    setGiven(first);
    setState(first);
  }
  const waiting = state.state !== "done", home = helping ? "Back to the table" : "Back to my case";

  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    let missing = 0; // since when
    const end = poll(async () => {
      try {
        const r = await fetch(codeHref, { cache: "no-store" });
        const body = (await r.json()) as HandoverScreen & { error?: string };
        if (stop) return;
        if (!r.ok || body.error) setTrouble(body.error ?? "Something went wrong. Reload the page.");
        else {
          missing = 0;
          setTrouble("");
          setState(body);
          if (body.state === "done") navigator.vibrate?.(120);
        }
      } catch {
        // One lost request on a hall's network means nothing.
        missing ||= Date.now();
        if (Date.now() - missing > 60_000 && !stop) setTrouble("No connection, so this code may be out of date.");
        return false;
      }
    }, ASK_EVERY, { display: true });
    return () => { stop = true; end(); };
  }, [codeHref, waiting]);

  // Keep the screen lit while somebody is getting their camera out.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    return () => { gone = true; void lock?.release(); };
  }, []);

  if (state.state === "done") {
    return (
      <div className="w-full text-center" aria-live="polite">
        <span aria-hidden="true" className="stamp-land mx-auto grid size-28 place-items-center rounded-full bg-[#0f5c42] text-white">
          <svg viewBox="0 0 24 24" className="size-14" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>
        <p className="type-display mt-5 text-heading wrap-anywhere">{card} is with its new owner</p>
        <p className="mx-auto mt-2 max-w-sm text-[#4a5b52]">
          {helping ? `It arrived with its passport. Wrong person? Only ${helping} can take it back.` : state.left > 0 ? `It arrived with its passport. You have ${plural(state.left, "copy", "copies")} left, back on show in your case.` : "It arrived with its passport. In your case it stays marked as gone."}
        </p>
        <Link href={back} className="mt-6 inline-flex min-h-14 items-center rounded-lg bg-[#0f5c42] px-8 text-lg font-bold text-white">{home}</Link>
        {!helping && <div className="mt-6 border-t border-[#cbd4cc] pt-3">
          {state.can_take_back ? (
            <ActionForm action={undoHandoverAction.bind(null, state.handover_id, "back")}>
              <p className="text-sm text-[#4a5b52]">Wrong person, or the sale fell through?</p>
              <SubmitButton variant="ghost" className={`${LINK} text-[#12211b]! hover:bg-[#eef2ee]!`} pendingLabel="Taking it back…">Take it back</SubmitButton>
            </ActionForm>
          ) : (
            <ActionForm action={undoHandoverAction.bind(null, state.handover_id, "again")}>
              <p className="text-sm text-[#4a5b52]">Is the card back with you? The person who had it is told, and can remove it from their cards.</p>
              <SubmitButton variant="ghost" className={`${LINK} text-[#12211b]! hover:bg-[#eef2ee]!`} pendingLabel="Saving…">I have it again</SubmitButton>
            </ActionForm>
          )}
        </div>}
      </div>
    );
  }

  const renew = (label: string) => (
    <ActionForm action={newHandoverCodeAction.bind(null, showCardId)}>
      <SubmitButton variant="ghost" className={`${LINK} text-[#12211b]! hover:bg-[#eef2ee]!`} pendingLabel="Making a new one…">{label}</SubmitButton>
    </ActionForm>
  );
  if (state.state === "held") {
    return (
      <div className="w-full text-center" aria-live="polite">
        <p className="type-display text-heading">They have it</p>
        <p className="mx-auto mt-3 max-w-sm">It is kept on the buyer’s phone while they sign in or make an account. They have until <LocalTime at={state.until} />. You are done here.</p>
        <Link href={back} className="mt-6 inline-flex min-h-14 items-center rounded-lg bg-[#0f5c42] px-8 text-lg font-bold text-white">{home}</Link>
        <div className="mt-6 border-t border-[#cbd4cc] pt-3">
          <p className="text-sm text-[#4a5b52]">Somebody else scanned it?{helping && ` Tell ${helping}, who can cancel it.`}</p>
          {!helping && renew("Cancel that and show a new code")}
        </div>
      </div>
    );
  }
  const { code, url } = state;
  return (
    <div className="flex w-full flex-col items-center">
      <p className="type-title text-center text-xl text-balance">For the buyer: scan this and the card is in your collection</p>
      {url && <QrCode value={url} label={`Handover code for ${card}`} className="mt-2 w-full max-w-[min(21rem,46dvh)]" />}
      <p className="text-center font-bold wrap-anywhere">{url ? "Or type this at" : "Type this at"} {state.typeAt}:</p>
      <p className="type-number text-center text-[min(14vw,5rem)] leading-none tracking-[0.06em]" aria-label={code.split("").join(" ")}>
        {code.slice(0, code.length / 2)}<span className="inline-block w-[0.3em]" />{code.slice(code.length / 2)}
      </p>
      {trouble && <p role="alert" className="mt-3 rounded-lg bg-[#f8d6d6] px-4 py-2 text-center font-bold text-[#861822]">{trouble} <button type="button" className="underline" onClick={() => location.reload()}>Reload</button></p>}
      <p className="mt-4 max-w-sm text-center text-sm text-[#4a5b52]">
        {state.known ? `${state.known} had this on hold and can also add it from their holds. ` : ""}{!helping && "Your notes and what was paid stay with you. "}Not needed? Just close this: the sale is recorded already.
      </p>
    </div>
  );
}

/** In the phone's own time, so only once it is on the phone. */
function LocalTime({ at }: { at: string }) {
  const [text, setText] = useState("this time tomorrow");
  useEffect(() => {
    const t = setTimeout(() => setText(`${new Date(at).toLocaleTimeString("en-US", TIME)} tomorrow`));
    return () => clearTimeout(t);
  }, [at]);
  return text;
}

"use client";

import { useActionState, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { withQuestion } from "@/lib/condition-ask";
import { dropBoxNote, readBoxNote } from "@/lib/found/note";
import { AFTER_ASKING } from "@/lib/say/sum";
import { aloud } from "@/components/aloud";
import { Notice, SubmitButton, Textarea } from "@/components/ui";
import { sendReply, type SendState } from "../actions";

/** What was typed and not sent, by reader and conversation: a look at the card and back does not lose it. Gone with the page, never stored. */
const drafts = new Map<string, string>();

/** Our question about a raw card, for somebody who can write nothing else here. */
export function AskShape({ threadId, text }: { threadId: number; text: string }) {
  const [state, action] = useActionState<SendState, FormData>(sendReply, {});
  return (
    <form data-sends="message" action={action} className="space-y-2 border-t border-line pt-3">
      <input type="hidden" name="threadId" value={threadId} />
      <input type="hidden" name="body" value={text} />
      <p className="wrap-anywhere">You can ask this one question: <b>{text}</b></p>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <SubmitButton pendingLabel="Sending…">Ask it</SubmitButton>
    </form>
  );
}

export interface ComposerProps {
  me: number;
  threadId: number;
  otherName: string;
  maxLength: number;
  /** What they came here to ask, ready to send. */
  start?: string;
  /** A sentence to put in with one tap, while the field is empty: our question about a raw card. */
  ready?: string | null;
  /** From "Found a box of cards?": the vendor whose message is written on this phone (@/lib/found/note). */
  box?: number;
  /** For the vendor: what they answered others at this show, the last one first. */
  earlier?: readonly string[];
}
export function Composer({ me, threadId, otherName, maxLength, start, ready, box, earlier = [] }: ComposerProps) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendReply, {});
  const [ahead] = useState(box), key = `${me}:${threadId}`, field = useRef<HTMLTextAreaElement>(null), asks = Boolean(start);
  const [first] = useState(() => withQuestion(drafts.get(key) ?? "", start));
  const [typed, setTyped] = useState(first.trim() !== ""), [picks, setPicks] = useState(false), [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    setTyped(Boolean(state.body));
  }
  // It only fills the box: what goes out is still read and sent by hand.
  const use = (text: string) => {
    field.current!.value = text;
    field.current!.rows = 3;
    drafts.set(key, text);
    setPicks(false);
    setTyped(true);
    aloud("It is in the box and not sent yet.", "send-reply");
  };

  // Only the phone knows it, so it comes after the page. What they had begun to write stays above it.
  useEffect(() => {
    const el = field.current, note = ahead ? readBoxNote(ahead) : "";
    if (!el || !note) return;
    el.value = withQuestion(el.value, note);
    drafts.set(key, el.value);
  }, [ahead, key]);
  // They pressed "I’ll be late": on from there with Enter or a tap on Send.
  useEffect(() => {
    const el = field.current;
    if (!asks || !el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    // It is docked at the foot, except with large text.
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight) el.scrollIntoView({ block: "center" });
  }, [asks]);
  // Asked once: reading on here does not put the question back.
  useEffect(() => {
    if (!state.sent) return;
    drafts.delete(key);
    if (ahead) dropBoxNote(ahead);
    if (new URLSearchParams(location.search).has("ask")) history.replaceState(null, "", location.pathname);
  }, [state, key, ahead]);

  // With a real keyboard Enter sends. On a phone it stays a line break, and the button sends.
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    e.preventDefault();
    if (!pending && e.currentTarget.value.trim()) e.currentTarget.form?.requestSubmit();
  }

  return (
    <form data-sends="message" action={action}>
      <input type="hidden" name="threadId" value={threadId} />
      {state.error && <Notice tone="error" className="mb-3">{state.error}</Notice>}
      <p aria-hidden="true" className="mb-1 hidden font-bold wrap-anywhere @max-[17rem]:block">To {otherName}</p>
      {ready && !typed && !pending && <button type="button" onClick={() => use(ready)} className="mb-2 min-h-11 w-full rounded-lg border-2 border-line-strong bg-surface px-3 py-2 text-left leading-snug wrap-anywhere hover:border-ink" data-ready>{ready}</button>}
      <div className="flex items-end gap-2 @max-[17rem]:flex-col @max-[17rem]:items-stretch">
        <Textarea
          ref={field}
          aria-label={`Message to ${otherName}`}
          name="body"
          rows={state.sent ? 2 : ahead ? 7 : start ? 3 : 2}
          required
          maxLength={maxLength}
          readOnly={pending}
          placeholder="Write a message"
          defaultValue={state.body ?? (state.sent ? "" : first)}
          onInput={(e) => { drafts.set(key, e.currentTarget.value); setTyped(e.currentTarget.value.trim() !== ""); }}
          onKeyDown={onKeyDown}
          className="flex-1"
        />
        <SubmitButton id="send-reply" pendingLabel="Sending…">Send</SubmitButton>
      </div>
      {earlier.length > 0 && !typed && !pending && (
        <div data-earlier>
          <button type="button" aria-expanded={picks} onClick={() => setPicks(!picks)} className="min-h-11 text-left font-bold underline decoration-2 underline-offset-4">Use an earlier answer</button>
          {picks && <ul className="mb-1 grid gap-1.5">{earlier.map((text) => <li key={text}><button type="button" onClick={() => use(text)} className="min-h-11 w-full rounded-lg border-2 border-line-strong bg-surface px-3 py-2 text-left leading-snug wrap-anywhere hover:border-ink"><span className="line-clamp-2">{text}</span></button></li>)}</ul>}
        </div>
      )}
      {ahead && state.sent && <p role="status" className="mt-2 leading-snug" data-after-asking>{AFTER_ASKING}</p>}
      <p className="mt-1 hidden text-sm text-muted pointer-fine:block">Enter sends. Shift+Enter starts a new line.</p>
    </form>
  );
}

"use client";

import { useActionState, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { withQuestion } from "@/lib/condition-ask";
import { dropBoxNote, readBoxNote } from "@/lib/found/note";
import { AFTER_ASKING } from "@/lib/say/sum";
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
  /** From "Found a box of cards?": the vendor whose message is written on this phone (@/lib/found/note). */
  box?: number;
}
export function Composer({ me, threadId, otherName, maxLength, start, box }: ComposerProps) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendReply, {});
  const [ahead] = useState(box), key = `${me}:${threadId}`, field = useRef<HTMLTextAreaElement>(null), asks = Boolean(start);
  const [first] = useState(() => withQuestion(drafts.get(key) ?? "", start));

  // Only the phone knows it, so it comes after the page. What they had begun to write stays above it.
  useEffect(() => {
    const el = field.current, note = ahead ? readBoxNote(ahead) : "";
    if (!el || !note) return;
    el.value = withQuestion(el.value, note);
    drafts.set(key, el.value);
  }, [ahead, key]);
  // They pressed "Ask about…": on from there with Enter or a tap on Send.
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
          onInput={(e) => void drafts.set(key, e.currentTarget.value)}
          onKeyDown={onKeyDown}
          className="flex-1"
        />
        <SubmitButton pendingLabel="Sending…">Send</SubmitButton>
      </div>
      {ahead && state.sent && <p role="status" className="mt-2 leading-snug" data-after-asking>{AFTER_ASKING}</p>}
      <p className="mt-1 hidden text-sm text-muted pointer-fine:block">Enter sends. Shift+Enter starts a new line.</p>
    </form>
  );
}

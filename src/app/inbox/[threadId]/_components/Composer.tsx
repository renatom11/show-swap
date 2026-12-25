"use client";

import { useActionState, type KeyboardEvent } from "react";
import { Notice, SubmitButton, Textarea } from "@/components/ui";
import { sendReply, type SendState } from "../actions";

export interface ComposerProps {
  threadId: number;
  otherName: string;
  maxLength: number;
  /** What they came here to ask, ready to send. */
  start?: string;
}
export function Composer({ threadId, otherName, maxLength, start }: ComposerProps) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendReply, {});

  // With a real keyboard Enter sends. On a phone it stays a line break, and the button sends.
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    e.preventDefault();
    if (!pending && e.currentTarget.value.trim()) e.currentTarget.form?.requestSubmit();
  }

  return (
    <form action={action}>
      <input type="hidden" name="threadId" value={threadId} />
      {state.error && <Notice tone="error" className="mb-3">{state.error}</Notice>}
      <p aria-hidden="true" className="mb-1 hidden font-bold wrap-anywhere @max-[17rem]:block">To {otherName}</p>
      <div className="flex items-end gap-2 @max-[17rem]:flex-col @max-[17rem]:items-stretch">
        <Textarea
          aria-label={`Message to ${otherName}`}
          name="body"
          rows={start ? 3 : 2}
          required
          maxLength={maxLength}
          readOnly={pending}
          placeholder="Write a message"
          defaultValue={state.body ?? start}
          onKeyDown={onKeyDown}
          className="flex-1"
        />
        <SubmitButton pendingLabel="Sending…">Send</SubmitButton>
      </div>
      <p className="mt-1 hidden text-sm text-muted pointer-fine:block">Enter sends. Shift+Enter starts a new line.</p>
    </form>
  );
}

"use client";

import { useState } from "react";
import { useAloud } from "@/components/aloud";
import { Button, Notice, SubmitButton, type ButtonVariant } from "@/components/ui";
import { answerTrade, type TradeActionState } from "../actions";

export interface TradeOp {
  op: "accept" | "decline" | "withdraw" | "cancel" | "complete" | "did" | "did_not" | "stands" | "back" | "swapped" | "unsay" | "not_yet" | "they_have" | "have_it" | "have_not" | "got_back" | "wrong" | "wrong_yes" | "wrong_no" | "settled" | "gave_back" | "both_back" | "have_again" | "not_again" | "claim_off" | "have_own";
  label: string;
  variant?: ButtonVariant;
  /** It ends something, and one tap can be a slip: asked once, in the place of the buttons. The other person hears nothing before the yes. */
  ask?: { text: string; yes: string; no: string };
}
export interface TradeActionsProps {
  tradeId: number;
  ops: TradeOp[];
  counterHref?: string;
  threadHref?: string;
  otherName: string;
  /** The card above already says why it cannot be accepted, so a refusal for that reason is not repeated here. */
  blocked: boolean;
}
const focusIt = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
export function TradeActions({ tradeId, ops, counterHref, threadHref, otherName, blocked }: TradeActionsProps) {
  const [state, action] = useAloud<TradeActionState, FormData>(answerTrade, {});
  const [asks, setAsks] = useState(""), [kept, setKept] = useState("");
  const [first, ...rest] = ops, sure = ops.find((o) => o.ask && o.op === asks);
  const button = (o: TradeOp) => <SubmitButton key={o.op} name="op" value={o.op} variant={o.variant ?? "secondary"} className={o.variant === "ghost" ? "px-1!" : undefined}>{o.label}</SubmitButton>;
  // Without a script it is sent at once.
  const asking = (o: TradeOp) => <Button key={o.op} type="submit" name="op" value={o.op} variant={o.variant ?? "secondary"} className={o.variant === "ghost" ? "px-1!" : undefined} autoFocus={kept === o.op} onClick={(e) => { e.preventDefault(); setAsks(o.op); }}>{o.label}</Button>;
  return (
    <form action={action}>
      <input type="hidden" name="tradeId" value={tradeId} />
      {sure?.ask && (
        <div role="group" aria-label={sure.label}>
          <p tabIndex={-1} ref={focusIt} className="mb-3 font-bold outline-none wrap-anywhere">{sure.ask.text}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { setKept(sure.op); setAsks(""); }}>{sure.ask.no}</Button>
            <SubmitButton name="op" value={sure.op} variant="secondary">{sure.ask.yes}</SubmitButton>
          </div>
        </div>
      )}
      {!sure && <div className="flex flex-wrap gap-2">
        {first?.variant === "primary" && button(first)}
        {counterHref && <Button href={counterHref} variant="secondary">Change the cards</Button>}
        {(first?.variant === "primary" ? rest : ops).map((o) => (o.ask ? asking(o) : button(o)))}
        {/* Opening a conversation marks it read, so it must not happen on prefetch. */}
        {threadHref && <Button href={threadHref} prefetch={false} variant="ghost" className="px-1!">Open conversation</Button>}
      </div>}
      {state.error && !blocked && <Notice tone="error" className="mt-3"><span className="sr-only">Trade with {otherName}: </span>{state.error}.</Notice>}
    </form>
  );
}

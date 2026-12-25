"use client";

import { useAloud } from "@/components/aloud";
import { Button, Notice, SubmitButton, type ButtonVariant } from "@/components/ui";
import { answerTrade, type TradeActionState } from "../actions";

export interface TradeOp {
  op: "accept" | "decline" | "withdraw" | "cancel" | "complete" | "did" | "did_not" | "stands";
  label: string;
  variant?: ButtonVariant;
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
export function TradeActions({ tradeId, ops, counterHref, threadHref, otherName, blocked }: TradeActionsProps) {
  const [state, action] = useAloud<TradeActionState, FormData>(answerTrade, {});
  const [first, ...rest] = ops;
  const button = (o: TradeOp) => <SubmitButton key={o.op} name="op" value={o.op} variant={o.variant ?? "secondary"} className={o.variant === "ghost" ? "px-1!" : undefined}>{o.label}</SubmitButton>;
  return (
    <form action={action}>
      <input type="hidden" name="tradeId" value={tradeId} />
      <div className="flex flex-wrap gap-2">
        {first?.variant === "primary" && button(first)}
        {counterHref && <Button href={counterHref} variant="secondary">Change the cards</Button>}
        {(first?.variant === "primary" ? rest : ops).map(button)}
        {/* Opening a conversation marks it read, so it must not happen on prefetch. */}
        {threadHref && <Button href={threadHref} prefetch={false} variant="ghost" className="px-1!">Open conversation</Button>}
      </div>
      {state.error && !blocked && <Notice tone="error" className="mt-3"><span className="sr-only">Trade with {otherName}: </span>{state.error}.</Notice>}
    </form>
  );
}

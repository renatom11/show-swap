"use client";

import { useState } from "react";
import { useAloud } from "@/components/aloud";
import { HowMany } from "@/components/HowMany";
import { Button, Notice, SubmitButton, type ButtonVariant } from "@/components/ui";
import { openReservationThread, updateReservation, type ActionState } from "../actions";

export interface ReservationOp {
  op: "confirm" | "decline" | "cancel" | "sold" | "traded" | "other" | "available" | "not_me" | "was_me" | "undo";
  label: string;
  variant?: ButtonVariant;
}
export interface ReservationActionsProps {
  reservationId: number;
  ops: ReservationOp[];
  /** A question above the buttons, e.g. "How did it go?" */
  legend?: string;
  /** They ask for several: what the button offers, and "Fewer" beside it. */
  offer?: { copies: number; /** The list says fewer than they ask for, so another number can be more. */ less: boolean };
  /** Several are kept for them: "Sold" and "Traded" ask how many they took. */
  kept?: number;
}
const INITIAL: ActionState = {};
// No side padding, so the text lines up with the buttons when it wraps to its own row.
const GHOST = "px-1!";

export function ReservationActions({ reservationId, ops, legend, offer, kept = 1 }: ReservationActionsProps) {
  const [state, action] = useAloud(updateReservation, INITIAL);
  const [step, setStep] = useState<"" | "fewer" | "sold" | "traded">(""), [n, setN] = useState(1);
  const go = (to: typeof step, from: number) => { setStep(to); setN(from); };
  if (step && (offer || kept > 1)) {
    const fewer = step === "fewer";
    return (
      <form action={action} className="min-w-0">
        <input type="hidden" name="reservationId" value={reservationId} />
        <HowMany autoFocus name="copies" label={fewer ? "How many do you hold?" : "How many did they take?"} value={String(n)} onChange={(e) => setN(Number(e.target.value))} className="mb-2 max-w-56" />
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="op" value={fewer ? "confirm" : step} size="sm">{fewer ? `Hold ${n}` : `${n} ${step}`}</SubmitButton>
          <Button size="sm" variant="secondary" onClick={() => setStep("")}>Go back</Button>
        </div>
        {!fewer && n < kept && <p className="mt-2 text-sm">The rest is free again.</p>}
        {state.error && <Notice tone="error" className="mt-3">{state.error}</Notice>}
      </form>
    );
  }
  if (ops.length === 0 && !state.error) return null;
  return (
    <form action={action} className="min-w-0">
      <input type="hidden" name="reservationId" value={reservationId} />
      {/* The second tap of a double tap on “Hold it for them” is no “Sold”. */}
      <fieldset className="min-w-0" onClick={(e) => { if (e.detail > 1) e.preventDefault(); }}>
        {legend && <legend className="mb-2 text-sm font-bold">{legend}</legend>}
        <div className="flex flex-wrap gap-2">
          {offer && <input type="hidden" name="copies" value={offer.copies} />}
          {ops.map((o) => kept > 1 && (o.op === "sold" || o.op === "traded") ? (
            <Button key={o.op} size="sm" variant={o.variant ?? "secondary"} onClick={() => go(o.op as "sold" | "traded", kept)}>{o.label}</Button>
          ) : (
            <SubmitButton key={o.op} name="op" value={o.op} variant={o.variant ?? "secondary"} size="sm" className={o.variant === "ghost" ? GHOST : undefined}>{o.label}</SubmitButton>
          ))}
          {offer && <Button size="sm" variant="secondary" onClick={() => go("fewer", offer.less ? offer.copies : Math.max(1, offer.copies - 1))}>{offer.less ? "Another number" : "Fewer"}</Button>}
        </div>
      </fieldset>
      {state.error && <Notice tone="error" className="mt-3">{state.error}</Notice>}
    </form>
  );
}

export function MessageButton({ reservationId, label }: { reservationId: number; label: string }) {
  const [state, action] = useAloud(openReservationThread, INITIAL);
  return (
    <form action={action}>
      <input type="hidden" name="reservationId" value={reservationId} />
      <SubmitButton variant="ghost" size="sm" className={GHOST} pendingLabel="Opening…">{label}</SubmitButton>
      {state.error && <Notice tone="error" className="mt-3">{state.error}</Notice>}
    </form>
  );
}

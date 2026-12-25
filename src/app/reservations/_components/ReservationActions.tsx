"use client";

import { useAloud } from "@/components/aloud";
import { Notice, SubmitButton, type ButtonVariant } from "@/components/ui";
import { openReservationThread, updateReservation, type ActionState } from "../actions";

export interface ReservationOp {
  op: "confirm" | "decline" | "cancel" | "sold" | "traded" | "other" | "available" | "not_me" | "was_me";
  label: string;
  variant?: ButtonVariant;
}
export interface ReservationActionsProps {
  reservationId: number;
  ops: ReservationOp[];
  /** A question above the buttons, e.g. "How did it go?" */
  legend?: string;
}
const INITIAL: ActionState = {};
// No side padding, so the text lines up with the buttons when it wraps to its own row.
const GHOST = "px-1!";

export function ReservationActions({ reservationId, ops, legend }: ReservationActionsProps) {
  const [state, action] = useAloud(updateReservation, INITIAL);
  if (ops.length === 0 && !state.error) return null;
  return (
    <form action={action} className="min-w-0">
      <input type="hidden" name="reservationId" value={reservationId} />
      <fieldset className="min-w-0">
        {legend && <legend className="mb-2 text-sm font-bold">{legend}</legend>}
        <div className="flex flex-wrap gap-2">
          {ops.map((o) => (
            <SubmitButton key={o.op} name="op" value={o.op} variant={o.variant ?? "secondary"} size="sm" className={o.variant === "ghost" ? GHOST : undefined}>{o.label}</SubmitButton>
          ))}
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

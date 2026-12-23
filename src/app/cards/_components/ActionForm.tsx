"use client";

import { useActionState, type ReactNode } from "react";
import { Notice } from "@/components/ui";
import type { FormState } from "../_lib/options";

export interface ActionFormProps {
  /** A server action with the useActionState signature. */
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  children: ReactNode;
}
/** A form that shows the error or confirmation its server action returns. Put a SubmitButton inside. */
export function ActionForm({ action, className, children }: ActionFormProps) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {state.error && <Notice tone="error" className="mb-3 [grid-column:1/-1]">{state.error}</Notice>}
      {state.message && <Notice tone="success" className="mb-3 [grid-column:1/-1]">{state.message}</Notice>}
      {children}
    </form>
  );
}

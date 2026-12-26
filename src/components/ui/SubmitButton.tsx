"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { cx } from "@/components/cx";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";

export interface SubmitButtonProps {
  children: ReactNode;
  /** Shown while the form's action runs. Defaults to the normal label. */
  pendingLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
  /** For the focus after an action (components/aloud). */
  id?: string;
  /** Sent with the form, for forms with more than one submit button. */
  name?: string;
  value?: string;
  /** For the notice when the signal goes (components/signal/wire.ts): what this button is about, and what it sends. */
  "data-about"?: string;
  "data-sends"?: "hold" | "message";
}

/** While it waits it can’t be pressed again, but it keeps the focus: a disabled button would lose it. */
export function SubmitButton({ children, pendingLabel, className, ...rest }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" aria-disabled={pending || undefined} aria-busy={pending} onClick={pending ? (e) => e.preventDefault() : undefined} className={cx("aria-disabled:cursor-not-allowed aria-disabled:opacity-55", className)} {...rest}>
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

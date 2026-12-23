"use client";

import { useCallback, type ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { FormState } from "@/app/cards/_lib/options";

/** ActionForm for a hall with bad reception: a tap that did not get through says so and leaves the page as it is. */
export function AwayForm({ action, className, children }: { action: (prev: FormState, form: FormData) => Promise<FormState>; className?: string; children: ReactNode }) {
  const send = useCallback(async (prev: FormState, form: FormData): Promise<FormState> => {
    try {
      return await action(prev, form);
    } catch {
      return { error: "That did not go through: there is no signal here. Try again in a moment." };
    }
  }, [action]);
  return <ActionForm action={send} className={className}>{children}</ActionForm>;
}

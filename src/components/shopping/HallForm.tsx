"use client";

import { ActionForm, type ActionFormProps } from "@/app/cards/_components/ActionForm";

/** An ActionForm for a hall with bad signal: a tap that does not get through says so, and the page stays. */
export function HallForm({ action, ...rest }: ActionFormProps) {
  return (
    <ActionForm
      {...rest}
      action={async (prev, form) => {
        try {
          return await action(prev, form);
        } catch (e) {
          // fetch() rejects with a TypeError when there is no connection. Anything else, a redirect included, is not ours.
          if (e instanceof TypeError) return { error: "Could not reach ShowSwap. Check your connection and try again." };
          throw e;
        }
      }}
    />
  );
}

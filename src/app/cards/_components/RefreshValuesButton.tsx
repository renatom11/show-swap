"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { refreshMarketValues } from "../actions";
import type { ActionResult } from "../_lib/options";

export interface RefreshValuesButtonProps {
  /** Only the cards in the vendor's case for this show. Leave out for the whole collection. */
  showId?: number;
  className?: string;
}

/** Asks the price sources now and says how it went: "48 cards checked, 12 updated." */
export function RefreshValuesButton({ showId, className }: RefreshValuesButtonProps) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 ${className ?? ""}`}>
      <Button
        variant="secondary" size="sm" disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              setResult(await refreshMarketValues(showId));
            } catch {
              setResult({ ok: false, message: "Could not reach ShowSwap. Check your connection and try again." });
            }
          })
        }
      >
        {pending ? "Checking the market…" : "Refresh market values"}
      </Button>
      <span role="status" className={`text-sm ${result && !result.ok ? "font-bold text-danger-text" : "text-muted"}`}>
        {!pending && result?.message}
      </span>
    </span>
  );
}

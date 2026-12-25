"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { refreshMarketValues } from "../actions";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { LOOKED, MissingForValue } from "./MissingForValue";

export interface RefreshValuesButtonProps {
  /** Only the cards in the vendor's case for this show. Leave out for the whole collection. */
  showId?: number;
  className?: string;
}

/** Rows in the list of those without a value. */
const MOST = 100;

/** Asks the price sources now and says how it went: "48 cards checked, 12 updated." */
export function RefreshValuesButton({ showId, className }: RefreshValuesButtonProps) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof refreshMarketValues>> | null>(null), [open, setOpen] = useState(false);
  const none = (!pending && result?.none) || [], lack = none.filter((c) => c.gap), whole = (["waiting", "none", "nobody"] as const).map((k) => [k, none.filter((c) => !c.gap && (c.looked ?? "none") === k)] as const).filter(([, l]) => l.length);
  return (
    <div className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1 ${className ?? ""}`}>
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
      {none.length > 0 && (
        <>
          <button type="button" aria-expanded={open} className="min-h-11 text-left text-sm font-bold underline decoration-2 underline-offset-4" onClick={() => setOpen(!open)}>{plural(none.length, "card")} {none.length === 1 ? "has" : "have"} no value</button>
          {open && (
            <ul className="w-full divide-y divide-line rounded-xl border border-line bg-surface" data-no-value>
              {lack.slice(0, MOST).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 px-3 py-1.5 leading-snug">
                  <Link href={`/cards/${c.id}`} prefetch={false} className="min-w-0 wrap-anywhere"><b>{c.name}</b>{c.about && <span className="block text-sm text-muted">{c.about}</span>}</Link>
                  <MissingForValue id={c.id} name={c.name} gap={c.gap} />
                </li>
              ))}
              {lack.length > MOST && <li className="px-3 py-2 text-sm text-muted">And {(lack.length - MOST).toLocaleString("en-US")} more. Under My cards each card says what it lacks.</li>}
              {whole.map(([k, list]) => (
                <li key={k} className="px-3 py-1 text-sm">
                  <details>
                    <summary className="flex min-h-11 items-center font-bold">{plural(list.length, "card")}: {LOOKED[k]}</summary>
                    <ul className="pb-2">{list.slice(0, MOST).map((c) => <li key={c.id} className="py-0.5 wrap-anywhere"><b>{c.name}</b>{c.about && ` · ${c.about}`}{k === "waiting" && <MissingForValue id={c.id} name={c.name} gap={c.gap} looked={k} />}</li>)}{list.length > MOST && <li>And {(list.length - MOST).toLocaleString("en-US")} more.</li>}</ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

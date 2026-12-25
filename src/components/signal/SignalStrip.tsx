"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { NOTHING, again, forget, forgetTaps, onSignal, signalNow } from "./wire";

/** On every page, and empty as long as every tap gets its answer: what became of one that did not (./wire). */
export function SignalStrip({ who }: { who: number | null }) {
  const { taps, page } = useSyncExternalStore(onSignal, signalNow, () => NOTHING);
  useEffect(() => { if (who === null) forgetTaps(); }, [who]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-50 max-h-[60dvh] space-y-2 overflow-y-auto px-3 pb-3 md:bottom-0" data-signal>
      {page && <p className="pointer-events-auto mx-auto max-w-md rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case"><b>No signal.</b> That page is not on your phone. It opens by itself as soon as there is signal.</p>}
      {taps.map((t) => (
        <div key={t.id} className="pointer-events-auto mx-auto max-w-md rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case" data-tap={t.is}>
          <p className="leading-snug wrap-anywhere">
            {t.is === "yes" ? <><b>Sent.</b> “{t.label}” arrived.</>
              : t.is === "again" ? <><b>Sending again:</b> “{t.label}”.</>
              : t.is === "no" ? <><b>Not sent.</b> “{t.label}” did not arrive.</>
              : <><b>We don’t know yet if it arrived:</b> “{t.label}”. {t.old ? "We look as soon as there is signal." : "Stay on this page. We look as soon as there is signal."}</>}
          </p>
          {t.is === "no" && (
            <p className="mt-3 flex flex-wrap gap-2">
              {t.old ? <Button onClick={() => { forget(t.id); location.assign(t.path); }}>Open that page</Button> : <Button onClick={() => again(t.id)}>Send again</Button>}
              {/* A form that waits can only be let go with its page. */}
              <Button variant="ghost" onClick={() => { forget(t.id); if (!t.old) location.reload(); }}>Leave it</Button>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

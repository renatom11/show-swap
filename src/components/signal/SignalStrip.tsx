"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { NOTHING, again, forget, onSignal, signalNow, tapsOf, type Tap } from "./wire";

/** "your hold for Lucas Raymond", "“Cancel hold” for Lucas Raymond" */
const what = (t: Tap) => (t.about && t.kind ? `your ${t.kind} ${t.kind === "hold" ? "for" : "to"} ${t.about}` : `“${t.label}”${t.about ? ` for ${t.about}` : ""}`);
const What = (t: Tap) => { const w = what(t); return w[0].toUpperCase() + w.slice(1); };

/** On every page, and empty as long as every tap gets its answer: what became of one that did not (./wire). `who` undefined: the saved copy, which does not know. */
export function SignalStrip({ who }: { who: number | null | undefined }) {
  const { taps, page } = useSyncExternalStore(onSignal, signalNow, () => NOTHING), router = useRouter();
  useEffect(() => { if (who !== undefined) tapsOf(who); }, [who]);
  // Opened again before it was known: what the page shows is from before.
  const late = who === undefined ? 0 : taps.filter((t) => t.old && t.is === "yes").length;
  useEffect(() => { if (late) router.refresh(); }, [late, router]);
  const open = (t: Tap) => { forget(t.id); location.assign(t.path); };
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-50 max-h-[60dvh] space-y-2 overflow-y-auto px-3 pb-3 md:bottom-0" data-signal>
      {page && <p className="pointer-events-auto mx-auto max-w-md rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case"><b>No signal.</b> That page is not on your phone. It opens by itself as soon as there is signal.</p>}
      {taps.map((t) => (
        <div key={t.id} className="pointer-events-auto mx-auto max-w-md rounded-xl border-2 border-line-strong bg-surface p-4 shadow-case" data-tap={t.is}>
          <p className="leading-snug wrap-anywhere">
            {t.is === "yes" || t.is === "came" ? <><b>Sent.</b> {What(t)} arrived.{t.said && ` ${t.said}`}{t.is === "came" && " No signal now. This page shows it as soon as there is."}</>
              : t.is === "again" ? <><b>Sending again:</b> {what(t)}.</>
              : t.is === "no" ? <><b>Not sent.</b> {What(t)} did not arrive.</>
              : t.is === "heard" ? <><b>{t.said ? "Not done." : "It arrived."}</b> {What(t)}{t.said ? ":" : "."} {t.said ?? "What came of it is on its page."}</>
              : <><b>We don’t know yet if {what(t)} arrived.</b> {t.old ? "We look as soon as there is signal." : "Stay on this page. We look as soon as there is signal."}</>}
          </p>
          {(t.is === "no" || t.is === "heard" || (t.is === "yes" && t.old)) && (
            <p className="mt-3 flex flex-wrap gap-2">
              {t.is === "yes" ? <Button variant="secondary" onClick={() => forget(t.id)}>OK</Button>
                : t.is === "heard" || (t.old && !t.form) ? <Button onClick={() => open(t)}>Open that page</Button> : <Button onClick={() => again(t.id)}>Send again</Button>}
              {/* A form that waits can only be let go with its page. */}
              {t.is !== "yes" && <Button variant="ghost" onClick={() => { forget(t.id); if (!t.old) location.reload(); }}>Leave it</Button>}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

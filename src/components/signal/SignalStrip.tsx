"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { cx } from "@/components/cx";
import { useHeight, useRoom } from "@/components/height";
import { Button } from "@/components/ui/Button";
import { NOTHING, again, forget, onSignal, signalNow, tapsOf, told, type Tap } from "./wire";

/** "your hold for Lucas Raymond", "“Cancel hold” for Lucas Raymond" */
const what = (t: Tap) => (t.about && t.kind ? `your ${t.kind} ${t.kind === "hold" ? "for" : "to"} ${t.about}` : `“${t.label}”${t.about ? ` for ${t.about}` : ""}`);
const What = (t: Tap) => { const w = what(t); return w[0].toUpperCase() + w.slice(1); };

const PAGE = ["No signal.", " That page is not on your phone. It opens by itself as soon as there is signal."] as const;
/** What is in bold, and the rest. */
function words(t: Tap): [string, string] {
  switch (t.is) {
    case "yes": case "came": return ["Sent.", ` ${What(t)} arrived.${t.said ? ` ${t.said}` : ""}${t.is === "came" ? " No signal now. This page shows it as soon as there is." : ""}`];
    case "again": return ["Sending again:", ` ${what(t)}.`];
    case "no": return ["Not sent.", ` ${What(t)} did not arrive.`];
    case "heard": return t.said ? ["Not done.", ` ${What(t)}: ${t.said.replace(/^Not sent\. /, "")}`] : ["It arrived.", ` ${What(t)}. What came of it is on its page.`];
    default: return [`We don’t know yet if ${what(t)} arrived.`, t.old ? " We look as soon as there is signal." : " Stay on this page. We look as soon as there is signal."];
  }
}
/** What asks for a tap stands first. */
const asks = (t: Tap) => Number(t.is === "no" || t.is === "heard");
const KEEP_MS = 15_000;
/** One line of it, and what a finger needs. */
const LINE = 44;

/**
 * On every page, and empty as long as every tap gets its answer: what became of one that did not (./wire). `who` undefined: the saved copy, which
 * does not know. It has a place of its own under the header, never over the foot of a page: what is typed, "Done here" and the panel of the map stand
 * there. Other things that stay under the header stand below it (--top-h in globals.css).
 */
export function SignalStrip({ who }: { who: number | null | undefined }) {
  const { taps, page } = useSyncExternalStore(onSignal, signalNow, () => NOTHING), router = useRouter(), box = useRef<HTMLDivElement>(null), region = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (who !== undefined) tapsOf(who); }, [who]);
  // Opened again before it was known: what the page shows is from before.
  const late = who === undefined ? 0 : taps.filter((t) => t.old && t.is === "yes").length;
  useEffect(() => { if (late) router.refresh(); }, [late, router]);
  // Each piece of news is read out once, also when the next page still shows it.
  const saidPage = useRef(false);
  useEffect(() => {
    const say = [page && !saidPage.current && PAGE.join(""), ...taps.filter((t) => t.told !== t.is && !(t.is === "yes" && t.told === "came")).map((t) => words(t).join(""))].filter(Boolean).join(" ");
    saidPage.current = page;
    if (!region.current || !say) return;
    region.current.textContent = say;
    told();
  }, [taps, page]);
  useEffect(() => {
    const t = setTimeout(() => { if (region.current) region.current.textContent = ""; }, KEEP_MS);
    return () => clearTimeout(t);
  }, [taps, page]);
  const some = page || taps.length > 0;
  // Under "Your turn" on a much enlarged screen that can be one line, which scrolls in itself; with no room for that it scrolls with the page.
  const { room, wide } = useRoom("--notes-h"), stays = wide === 0 || room >= LINE;
  useHeight(box, "--notes-h", some && stays);
  const open = (t: Tap) => { forget(t.id); location.assign(t.path); };
  return (
    <>
      <p ref={region} role="status" className="sr-only" />
      {some && (
        <div ref={box} className={cx(stays && "sticky", "z-30 divide-y divide-line overflow-y-auto border-b-2 border-line-strong bg-surface text-[min(1rem,22px)] leading-snug max-[17rem]:text-sm", who === undefined ? "top-0" : "top-(--header-h)")} style={stays ? { maxHeight: room } : undefined} data-signal>
          {page && <p className="page-x py-2"><b>{PAGE[0]}</b>{PAGE[1]}</p>}
          {[...taps].sort((a, b) => asks(b) - asks(a)).map((t) => (
            <div key={t.id} className="page-x flex flex-wrap items-center gap-x-4 gap-y-1 py-2 max-[17rem]:py-1" data-tap={t.is}>
              <p className="wrap-anywhere"><b>{words(t)[0]}</b>{words(t)[1]}</p>
              {asks(t) > 0 && (
                <p className="flex flex-wrap gap-2">
                  {t.is === "heard" || (t.old && !t.form) ? <Button size="sm" className="min-h-11!" onClick={() => open(t)}>Open that page</Button> : <Button size="sm" className="min-h-11!" onClick={() => again(t.id)}>Send again</Button>}
                  {/* A form that waits can only be let go with its page. */}
                  <Button size="sm" variant="ghost" className="min-h-11!" onClick={() => { forget(t.id); if (!t.old) location.reload(); }}>Leave it</Button>
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

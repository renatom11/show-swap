"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode } from "@/components/signs/QrCode";
import { plural } from "@/components/format";
import type { DeskState } from "../_desk";

const ASK_EVERY = 3_000;

/**
 * The code, as large as the phone allows, on white in both themes: a camera across a table has to read it. It asks for the
 * code of the moment every few seconds, which is also how the vendor sees that the visitor's stamp has landed.
 */
export function StampDesk({ first, codeHref, card }: { first: DeskState; codeHref: string; card: string }) {
  const [state, setState] = useState(first);
  const [trouble, setTrouble] = useState("");
  const [landed, setLanded] = useState(0);
  const here = useRef(first.seen.here);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let misses = 0;
    const ask = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(codeHref, { cache: "no-store" });
          const body = (await r.json()) as DeskState & { error?: string };
          if (stop) return;
          if (!r.ok || body.error) setTrouble(body.error ?? "Something went wrong. Reload the page.");
          else {
            misses = 0;
            setTrouble("");
            setState(body);
            if (body.seen.here > here.current) {
              setLanded((n) => n + 1);
              navigator.vibrate?.(120);
            }
            here.current = body.seen.here;
          }
        } catch {
          // One lost request on a hall's network means nothing. A minute of them means the code may be old.
          if (++misses * ASK_EVERY > 60_000 && !stop) setTrouble("No connection, so this code may be out of date.");
        }
      }
      if (!stop) timer = setTimeout(ask, ASK_EVERY);
    };
    timer = setTimeout(ask, ASK_EVERY);
    const back = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void ask(); } };
    document.addEventListener("visibilitychange", back);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [codeHref]);

  // Keep the screen lit while somebody is getting their camera out.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    return () => { gone = true; void lock?.release(); };
  }, []);

  const { code, url, seen } = state;
  return (
    <div className="flex w-full flex-col items-center">
      <div className="relative w-full max-w-[min(23rem,52dvh)]">
        {url && <QrCode value={url} label={`Stamp code for ${card}`} className="w-full" />}
        {landed > 0 && (
          <div key={landed} className="desk-landed pointer-events-none absolute inset-0 grid place-items-center">
            <span className="type-display rounded-xl bg-[#0f5c42] px-6 py-4 text-4xl text-white shadow-xl">Stamped</span>
          </div>
        )}
      </div>
      <p className="text-center font-bold">Scan it with your camera{url ? ", or type" : " is not possible here. Type"} this:</p>
      <p className="type-number text-center text-[min(18vw,6rem)] leading-none tracking-[0.06em]" aria-label={code.split("").join(" ")}>
        {code.slice(0, 3)}<span className="inline-block w-[0.3em]" />{code.slice(3)}
      </p>
      {trouble ? (
        <p role="alert" className="mt-3 rounded-lg bg-[#f8d6d6] px-4 py-2 text-center font-bold text-[#861822]">{trouble} <button type="button" className="underline" onClick={() => location.reload()}>Reload</button></p>
      ) : (
        <>
          <div className="mt-3 h-1.5 w-48 overflow-hidden rounded-full bg-[#dfe5df]" aria-hidden="true">
            {/* Runs out as the code does; the next one starts it again. */}
            <div key={code} className="desk-left h-full rounded-full bg-[#0f5c42]" style={{ animationDuration: "120s", animationDelay: `-${120 - Math.round(state.left_ms / 1000)}s` }} />
          </div>
          <p className="mt-1.5 text-sm text-[#4a5b52]">Changes by itself every two minutes</p>
        </>
      )}
      <p className="type-title mt-4 text-center text-lg" aria-live="polite">
        {seen.here === 0 ? "Nobody has this stamp yet" : `${plural(seen.here, "person has", "people have")} come to see it here`}
        {seen.total > seen.here && <span className="block text-base font-semibold text-[#4a5b52]">{seen.total.toLocaleString("en-US")} in all, with your other shows</span>}
      </p>
    </div>
  );
}

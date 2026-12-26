"use client";
import { useEffect, useRef, useState } from "react";
import { aloud } from "@/components/aloud";
import { useHeard } from "@/components/line/heard";
import { refreshLine } from "@/components/line/TableLine";
import { Button } from "@/components/ui";
import type { TableLine } from "@/lib/line/words";
import { useAwayBox } from "./outbox";

const ASKS = "That was the last one. Done for today?";
/** After "No new numbers, I still call these 2": the last one has been served, and the page asks once. Where the line stood a moment ago. */
export function LastOne({ showVendorId, slug, first }: { showVendorId: number; slug: string; first: TableLine | null }) {
  const asks = Boolean(useHeard(first)?.asks), { state, tap } = useAwayBox(showVendorId, slug);
  const [answered, setAnswered] = useState(false), sent = useRef(false), sending = state.queue.length > 0, gone = state.answer?.view?.state === "gone";
  if (answered && !asks) setAnswered(false);
  // Heard when it comes, not each time the page is opened.
  const there = useRef(asks);
  useEffect(() => {
    if (asks && !there.current) aloud(ASKS, "last-one");
    there.current = asks;
  }, [asks]);
  useEffect(() => {
    if (!sent.current || sending) return;
    sent.current = false;
    refreshLine(`/shows/${slug}`);
    // The panel below says by itself that they are gone (AwayControl). The focus needs a new place either way.
    aloud(gone ? "" : "Nobody new gets a number.");
  }, [sending, gone, slug]);
  if (!asks || answered) return null;
  const say = (what: "done" | "stay") => {
    sent.current = true;
    setAnswered(true);
    tap?.(what === "done" ? { op: "done", line: "" } : { op: "stay" });
  };
  return (
    <section id="last-one" aria-label="After the last number" className="mb-4 rounded-xl border-2 border-line-strong bg-surface p-4" data-last-one>
      <p className="type-title text-xl">{ASKS}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => say("done")} className="h-auto! min-h-12! max-w-full whitespace-normal">Yes, done for today</Button>
        <Button variant="secondary" onClick={() => say("stay")}>Not yet</Button>
      </div>
      <p className="mt-2 text-sm leading-snug">Nobody new gets a number until you tap “Give numbers again”.</p>
    </section>
  );
}

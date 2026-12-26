"use client";
// "From the organizer, 2:10 PM: The raffle starts at 2:30 by the stage." One line, only the newest, until its time is over or "OK". It is not a live
// region: a screen reader finds it on the page like any other line, and hears it by itself once, when it comes.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import Link from "@/components/Link";
import { wordFrom, type Word } from "@/lib/word";
import { aloud, aloudNews } from "../aloud";
import { firstTime, putAway, useWord, wordAlong, wordOfPage, wordOver } from "./heard";

const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** `of`: the show whose pages these are. Null on every other page, for whoever is at a show. `first`: what the page came with. */
export function WordLine({ of, first, saved }: { of: string | null; first: Word | null; /** In the copy on the phone: "Report" needs signal. */ saved?: boolean }) {
  const path = usePathname(), heard = useWord(of), word = heard === undefined ? first : heard;
  // On the show's own pages its layout says it, below everything that is about this one person.
  const on = word && !(of === null && (path === `/shows/${word.slug}` || path.startsWith(`/shows/${word.slug}/`))) ? word : null;
  useEffect(() => { if (of === null) wordAlong(first); else wordOfPage(of, first); }, [of, first]);
  useEffect(() => {
    if (!on) return;
    if (firstTime(on.id)) aloudNews(`${wordFrom(on, of !== null)} ${on.text}`);
    // A phone that slept looks again when it wakes up.
    const look = () => { if (Date.now() >= on.until) wordOver(); }, timer = setTimeout(look, Math.min(Math.max(on.until - Date.now(), 0) + 50, 86_400_000));
    document.addEventListener("visibilitychange", look);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", look); };
  }, [on, of]);
  if (!on) return null;
  return (
    <div className="page-x flex flex-wrap items-center gap-x-5 border-b border-line-strong bg-sunken py-1 leading-snug print:hidden" data-word={on.id}>
      {/* A long one in smaller letters: the search field below it stays on the first screen of a phone. */}
      <p className={`min-w-0 py-1.5 wrap-anywhere ${on.text.length > 80 ? "text-sm leading-snug" : ""}`}><b>{wordFrom(on, of !== null)}</b> {on.text}</p>
      <span className="flex gap-x-5">
        <button type="button" onClick={() => { putAway(on.id); aloud("Put away."); }} className={PLAIN}>OK<span className="sr-only">, put away what the organizer wrote</span></button>
        {!saved && <Link href={`/shows/${on.slug}/help#written`} className={`${PLAIN} font-normal!`}>Report</Link>}
      </span>
    </div>
  );
}

/** Nothing to see: a page that was opened with a tap brings the word along, because what stands around the pages is not drawn anew then. */
export function HearWord({ of, word }: { of: string | null; word: Word | null }) {
  useEffect(() => { if (of === null) wordAlong(word); else wordOfPage(of, word); }, [of, word]);
  return null;
}

"use client";
// "From the organizer, 2:10 PM: The raffle starts at 2:30 by the stage." One line, or two while two stand, newest first, until their time is over or "OK". It is not a live
// region: a screen reader finds it on the page like any other line, and hears it by itself once, when it comes.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import Link from "@/components/Link";
import { linesOf, wordFrom, type Word } from "@/lib/word";
import { aloud, aloudNews } from "../aloud";
import { useWordRings } from "../ring/phone";
import { WordStays } from "./WordStays";
import { firstTime, putAway, useWord, wordAlong, wordOfPage, wordOver } from "./heard";

const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** `of`: the show whose pages these are. Null on every other page, for whoever is at a show. `first`: what the page came with. */
export function WordLine({ of, first, saved, calm }: { of: string | null; first: Word | null; /** In the copy on the phone: "Report" needs signal. */ saved?: boolean; /** They turned this organizer's notes off: it never stays. */ calm?: boolean }) {
  const path = usePathname(), heard = useWord(of), word = heard === undefined ? first : heard, stays = useWordRings() && !calm, strip = useRef<HTMLDivElement>(null);
  // On the show's own pages its layout says it, below everything that is about this one person.
  const on = word && !(of === null && (path === `/shows/${word.slug}` || path.startsWith(`/shows/${word.slug}/`))) ? word : null;
  useEffect(() => { if (of === null) wordAlong(first); else wordOfPage(of, first); }, [of, first]);
  useEffect(() => {
    if (!on) return;
    const fresh = linesOf(on).filter((w) => firstTime(w.id));
    if (fresh.length) aloudNews(fresh.map((w) => `${wordFrom(w, of !== null)} ${w.text}`).join(" "));
    // A phone that slept looks again when it wakes up.
    const look = () => { if (linesOf(on).some((w) => Date.now() >= w.until)) wordOver(); }, timer = setTimeout(look, Math.min(Math.max(Math.min(...linesOf(on).map((w) => w.until)) - Date.now(), 0) + 50, 86_400_000));
    document.addEventListener("visibilitychange", look);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", look); };
  }, [on, of]);
  if (!on) return null;
  const lines = linesOf(on), small = lines.reduce((n, w) => n + w.text.length, 0) > 80, ok = (ids = lines.map((w) => w.id)) => { putAway(...ids); aloud("Put away."); };
  return (
    <>
    <div ref={strip} tabIndex={stays ? -1 : undefined} className="page-x flex flex-wrap items-center gap-x-5 border-b border-line-strong bg-sunken py-1 leading-snug print:hidden" data-word={on.id}>
      {/* A long one in smaller letters: the search field below it stays on the first screen of a phone. */}
      <div className={`min-w-0 space-y-1 py-1.5 wrap-anywhere ${small ? "text-sm leading-snug" : ""}`}>{lines.map((w, i) => <p key={w.id}><b>{wordFrom(w, of !== null, i > 0)}</b> {w.text}</p>)}</div>
      <span className="flex gap-x-5">
        <button type="button" onClick={() => ok()} className={PLAIN}>OK<span className="sr-only">, put away what the organizer wrote</span></button>
        {!saved && <Link href={`/shows/${on.slug}/help#written`} className={`${PLAIN} font-normal!`}>Report</Link>}
      </span>
    </div>
    {stays && <WordStays lines={lines} strip={strip} onOk={ok} />}
    </>
  );
}

/** Nothing to see: a page that was opened with a tap brings the word along, because what stands around the pages is not drawn anew then. */
export function HearWord({ of, word }: { of: string | null; word: Word | null }) {
  useEffect(() => { if (of === null) wordAlong(word); else wordOfPage(of, word); }, [of, word]);
  return null;
}

// What people planned for a show that is over goes, whoever opens a page next. Server only.
import { after } from "next/server";
import { sweepAside, sweepPastShows } from "@/lib/data";

const EVERY_MS = 6 * 3600_000, WORDS_MS = 10 * 60_000;
let sweptAt = 0, wordsAt = 0;
/** After the response has gone out. Safe on every page view. */
export function sweepPastShowsLater(): void {
  // For whom a card was put aside goes when the doors close, not hours later.
  if (Date.now() - wordsAt >= WORDS_MS) { wordsAt = Date.now(); after(() => { try { sweepAside(); } catch (err) { console.error("tidying up after a day failed", err); } }); }
  if (Date.now() - sweptAt < EVERY_MS) return;
  sweptAt = Date.now();
  after(() => {
    try {
      sweepPastShows();
    } catch (err) {
      console.error("tidying up after shows failed", err);
    }
  });
}

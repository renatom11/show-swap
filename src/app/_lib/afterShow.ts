// What people planned for a show that is over goes, whoever opens a page next. Server only.
import { after } from "next/server";
import { sweepPastShows } from "@/lib/data";

const EVERY_MS = 6 * 3600_000;
let sweptAt = 0;
/** After the response has gone out. Safe on every page view. */
export function sweepPastShowsLater(): void {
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

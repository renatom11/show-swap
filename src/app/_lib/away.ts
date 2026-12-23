// Vendors whose break is over, looked at when somebody opens a page of the show. Server only.
import { after } from "next/server";
import { sweepBreaks } from "@/lib/data";

/** After the response has gone out. Safe on every page view: one small read when nobody is away. */
export function sweepBreaksLater(showId: number): void {
  after(() => {
    try {
      sweepBreaks(showId);
    } catch (err) {
      console.error("ending breaks failed", err);
    }
  });
}

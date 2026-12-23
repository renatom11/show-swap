// Groups for lots, looked at when somebody opens a page of the show. Server only.
import { after } from "next/server";
import { sweepLots } from "@/lib/data";

/** After the response has gone out. Safe on every page view: see sweepLots. */
export function sweepLotsLater(showId: number): void {
  after(() => {
    try {
      sweepLots(showId);
    } catch (err) {
      console.error("looking for groups for lots failed", err);
    }
  });
}

// The one alert that a show has become worth the drive, looked at when somebody opens a page of the show. Server only.
import { after } from "next/server";
import { sweepWorth } from "@/lib/data";

/** After the response has gone out. Safe on every page view: see sweepWorth. */
export function sweepWorthLater(showId: number): void {
  after(() => {
    try {
      sweepWorth(showId);
    } catch (err) {
      console.error("worth the drive alerts failed", err);
    }
  });
}

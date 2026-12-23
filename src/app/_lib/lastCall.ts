// The last call's one alert, looked at when somebody opens a page of the show. Server only.
import { after } from "next/server";
import { sweepLastCall } from "@/lib/data";

/** After the response has gone out. Safe on every page view: see sweepLastCall. */
export function sweepLastCallLater(showId: number): void {
  after(() => {
    try {
      sweepLastCall(showId);
    } catch (err) {
      console.error("last call alerts failed", err);
    }
  });
}

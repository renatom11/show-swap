// The one alert that a show has become worth the drive, looked at when somebody opens a page of the show. Server only.
import { after } from "next/server";
import { noteWorth, sweepWorth, worthOf, type Worth } from "@/lib/data";

/** A page that says what is at which show for them, and is not their want list. `worth`: when the page has worked it out already. */
export function noteWorthLater(userId: number, worth?: Worth): void {
  after(() => {
    try {
      noteWorth(userId, worth ?? worthOf(userId));
    } catch (err) {
      console.error("what they saw was not kept", err);
    }
  });
}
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

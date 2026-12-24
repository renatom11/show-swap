// Work that whoever opens a page next does for everybody, after the response has gone out. Server only.
import { after } from "next/server";

/** Every page of a show asks for it, and what it looks at costs hundreds of rows, so once a minute is enough. */
const EVERY_MS = 60_000;

/** `now`: do it whenever it was done last, because the person who asks has just changed something it is about. */
export function sweeper(what: string, work: (showId: number) => void): (showId: number, now?: boolean) => void {
  const done = new Map<number, number>();
  return (showId, now = false) => {
    const ago = Date.now() - (done.get(showId) ?? 0);
    if (!now && ago >= 0 && ago < EVERY_MS) return;
    done.set(showId, Date.now());
    after(() => {
      try {
        work(showId);
      } catch (err) {
        console.error(`${what} failed`, err);
      }
    });
  };
}

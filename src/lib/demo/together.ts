// "Hunt together": Casey walks the live show with Malik and Dee. Malik has been to a table for Casey already, and waits for an answer.
// Written rows: 3 for the group, 9 for the people, 4 for the answer, 4 for where the two are going, and a few for whose table is whose.
import { answerHunt, getHunt, getWalk, joinHunt, startHunt } from "@/lib/data";
import { showToday } from "@/lib/format";
import type { Show } from "@/lib/types";
import { getDb } from "@/lib/db";
import type { Demo } from "./kit";

/** What Casey keeps to themselves. */
const PRIVATE = "pikachu red cheeks";
const wantsOf = (d: Demo, id: number) => (d.db.prepare("SELECT id, query FROM wants WHERE user_id = ? AND paused = 0 AND query <> ?").all(id, PRIVATE) as { id: number }[]).map((w) => w.id);

export function huntTogether(d: Demo): void {
  d.step(() => {
    const [fan, malik, dee] = ["fan", "malik", "dee"].map((n) => d.user(n)), show = d.live;
    if ([fan, malik, dee].some((id) => d.has("SELECT 1 FROM hunt_people WHERE user_id = ? AND show_id = ?", id, show.id))) return;
    startHunt(fan, show.id, { name: "Casey", wants: wantsOf(d, fan) });
    const code = getHunt(fan, show.id)?.code ?? "";
    joinHunt(malik, show.id, code, { name: "Malik", wants: wantsOf(d, malik) });
    joinHunt(dee, show.id, code, { name: "Dee", wants: wantsOf(d, dee) });
    // They are on their way. No time is written down: the demo's people never fall behind.
    for (const id of [malik, dee]) {
      const next = getWalk(id, show.id).stops[0]?.show_vendor_id;
      if (next) d.db.prepare("INSERT OR IGNORE INTO walks (user_id, show_id, here, next_vendor, day, updated_at) VALUES (?, ?, '', ?, ?, '')").run(id, show.id, next, showToday(show.timezone));
    }
  });
  d.step(() => answerHunt(d.user("malik"), d.live.id, d.at(d.live, "modern", "Ho-Oh V", "Alternate Art").id, "good"));
}
/** The show has moved on, and they are at it again. */
export function rollHunt(live: Show, _upcoming: Show | undefined, days: number): void {
  getDb().prepare("UPDATE walks SET day = date(day, ?) WHERE show_id = ? AND updated_at = '' AND user_id IN (SELECT user_id FROM hunt_people WHERE show_id = ?)").run(`+${days} days`, live.id, live.id);
}

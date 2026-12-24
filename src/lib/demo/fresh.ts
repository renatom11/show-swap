// "New on the tables": Casey was at Paldea Pulls earlier, and six cards came in there since, one of them on the want list. A few more
// came in at other tables. One row: which cards, and how far into the time since the doors opened (src/lib/data/fresh.ts reads the clock).
import { DEMO_NEW, type DemoSays } from "@/lib/data/fresh";
import { getRegistration } from "@/lib/data";
import type { Demo } from "./kit";

/** By vendor: at which shares of the time something came in. */
const CAME: Record<string, number[]> = { modern: [0.38, 0.45, 0.45, 0.62, 0.88], vintage: [0.3, 0.71], grandline: [0.52, 0.94], millennium: [0.8], inkwell: [0.2, 0.66] };

export function cameInToday(d: Demo): void {
  const show = d.live, fan = d.user("fan"), says: DemoSays = { made: Date.now(), cards: [], been: [] };
  d.step(() => {
    const wanted = d.at(show, "modern", "Ho-Oh V", "Alternate Art").id, reg = getRegistration(d.user("modern"), show.id)!;
    says.cards.push([wanted, 0.75]);
    says.been.push([fan, reg.id, 0.25]);
  });
  for (const [vendor, shares] of Object.entries(CAME)) {
    d.step(() => {
      // The last ones they listed that nobody has anything to do with yet.
      const cards = d.db.prepare(
        `SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
         WHERE sv.show_id = ? AND sv.user_id = ? AND sc.status = 'available' AND sc.location <> 'off_site' AND c.intent <> 'pc' AND c.name <> 'Ho-Oh V'
           AND NOT EXISTS (SELECT 1 FROM walk_cards w WHERE w.show_card_id = sc.id) AND NOT EXISTS (SELECT 1 FROM last_calls l WHERE l.show_card_id = sc.id)
         ORDER BY sc.id DESC LIMIT ?`,
      ).all(show.id, d.user(vendor), shares.length) as { id: number }[];
      cards.forEach((c, i) => says.cards.push([c.id, shares[i]]));
    });
  }
  if (says.cards.length) d.db.prepare("INSERT OR REPLACE INTO db_state (key, value) VALUES (?, ?)").run(DEMO_NEW, JSON.stringify(says));
}

// Once per database: the cards that were typed as a line on "Your table in three minutes" before lines were read as they are now. What the
// site itself got wrong is put right here, so that customers find it before the vendor looks: a series that is neither a sport nor a game goes
// to Non-sport, and a condition that stands only in the name is one. The vendor's own words are not touched: for those a row of read_again is
// left, and My case offers it (src/lib/data/read-again.ts).
import { betterOf, isMisfiled, shapeOf } from "@/lib/tables/better";
import type { Card } from "@/lib/types";
import { slotWriter, type Db } from "./setup";
import { cardSearchText } from "./text";

export function readAgain(db: Db): void {
  if (db.prepare("SELECT 1 FROM db_state WHERE key = 'read_again'").get()) return;
  const own = new Map<number, { moved: number[]; cards: number[] }>();
  db.transaction(() => {
    // An id below 0 is a card that was there before, and is not from a line.
    const cards = db.prepare("SELECT c.* FROM quick_tables q, json_each(q.lines) j CROSS JOIN cards c ON c.id = j.value WHERE j.value > 0 AND c.source = 'manual' ORDER BY c.id").all() as Card[];
    const set = db.prepare("UPDATE cards SET category = ?, condition = ?, grader = ?, grade = ? WHERE id = ?");
    const find = db.prepare("INSERT OR REPLACE INTO card_search (card_id, text) VALUES (?, ?)"), slot = slotWriter(db);
    for (const c of cards) {
      // Written once and never touched since: nobody has tapped another kind, here or in My cards. A tap always came as a second write.
      const moves = isMisfiled(c) && c.updated_at === c.created_at, next = { ...c, ...shapeOf(c), ...(moves && { category: "Non-sport" }) };
      if (moves || next.condition !== c.condition || next.grade !== c.grade) {
        set.run(next.category, next.condition, next.grader, next.grade, c.id);
        find.run(c.id, cardSearchText(next));
        slot(c.id, next);
      }
      const better = betterOf(next);
      if (!moves && !better) continue;
      const o = own.get(c.owner_id) ?? { moved: [], cards: [] };
      if (moves) o.moved.push(c.id);
      if (better) o.cards.push(c.id);
      own.set(c.owner_id, o);
    }
    for (const [id, o] of own) db.prepare("INSERT OR REPLACE INTO read_again (user_id, moved, cards) VALUES (?, ?, ?)").run(id, JSON.stringify(o.moved), JSON.stringify(o.cards));
    db.prepare("INSERT INTO db_state (key, value) VALUES ('read_again', '1')").run();
  })();
}

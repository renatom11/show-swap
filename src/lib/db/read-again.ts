// Once per database: the cards that were typed as a line on "Your table in three minutes" before lines were read as they are now. What the
// site itself got wrong is put right here, so that customers find it before the vendor looks: a series that is neither a sport nor a game goes
// to Non-sport, and a condition that stands only in the name is one. The vendor's own words are not touched: for those a row of read_again is
// left, and My case offers it (src/lib/data/read-again.ts).
import { betterOf, betterOwn, isMisfiled, shapeOf } from "@/lib/tables/better";
import { MAKERS, sportIn } from "@/lib/tables/line";
import { isGame } from "@/lib/tables/year";
import { fits, look } from "@/lib/data/same-card";
import type { Card } from "@/lib/types";
import { slotWriter, type Db } from "./setup";
import { cardSearchText } from "./text";

export function readAgain(db: Db): void {
  fromLines(db);
  sportsInNames(db);
  yearsInNames(db);
  twice(db);
  markAll(db);
}
/** "Mint griffey", "graded griffey": what a search text says of a slab and of how a card is kept, for the cards from before it did. Every card, once. */
function markAll(db: Db): void {
  if (db.prepare("SELECT 1 FROM db_state WHERE key = 'marked'").get()) return;
  const some = db.prepare("SELECT c.* FROM cards c JOIN card_search t ON t.card_id = c.id WHERE c.id > ? AND instr(t.text, ' =') = 0 ORDER BY c.id LIMIT 500"), put = db.prepare("UPDATE card_search SET text = ? WHERE card_id = ?");
  db.transaction(() => {
    for (let last = 0, cards; (cards = some.all(last) as Card[]).length; last = cards.at(-1)!.id) for (const c of cards) put.run(cardSearchText(c), c.id);
    db.prepare("INSERT OR IGNORE INTO db_state (key, value) VALUES ('marked', '1')").run();
  })();
}
function fromLines(db: Db): void {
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
/** Later, and once again: "Bradshaw football", also out of the long list. It is only offered. Whoever has answered about other cards is asked about these alone. */
function sportsInNames(db: Db): void {
  if (db.prepare("SELECT 1 FROM db_state WHERE key = 'read_again_sport'").get()) return;
  db.transaction(() => {
    const cards = db.prepare("SELECT c.* FROM cards c WHERE c.source IN ('generic', 'manual') AND c.quantity > 0 AND (c.name LIKE '%ball%' OR c.name LIKE '%hockey%' OR c.name LIKE '%soccer%') ORDER BY c.id").all() as Card[];
    offer(db, cards.filter((c) => sportIn(c.name) && betterOf(c)));
    db.prepare("INSERT INTO db_state (key, value) VALUES ('read_again_sport', '1')").run();
  })();
}
/** And once more: "Yaz 67", "83 Boggs", "Robinson G". Only for whoever has more old sports cards than cards of a game: there 66 is a year. */
function yearsInNames(db: Db): void {
  if (db.prepare("SELECT 1 FROM db_state WHERE key = 'read_again_year'").get()) return;
  db.transaction(() => {
    const cards = db.prepare(`SELECT c.* FROM cards c WHERE c.source IN ('generic', 'manual') AND c.quantity > 0
      AND ((c.year IS NULL AND (c.name GLOB '[0-9][0-9][ -]*' OR c.name GLOB '*[ ''’][0-9][0-9]*')) OR c.name GLOB '* [A-Za-z]' OR c.name GLOB '* [A-Za-z][A-Za-z]') ORDER BY c.id`).all() as Card[];
    const all = db.prepare("SELECT category, set_name, year FROM cards WHERE owner_id = ? AND quantity > 0");
    for (const [id, list] of Map.groupBy(cards.filter((c) => betterOwn(c)), (c) => c.owner_id)) {
      const own = all.all(id) as Pick<Card, "category" | "set_name" | "year">[];
      if (own.filter((c) => MAKERS.test(c.set_name) && (c.year ?? 0) < 1996).length > own.filter((c) => isGame(c.category)).length) offer(db, list);
    }
    db.prepare("INSERT INTO db_state (key, value) VALUES ('read_again_year', '1')").run();
  })();
}
/** A list that was pasted once before its years were read, and once after: the old row and the new one are written down as a pair. Only asked about. */
function twice(db: Db): void {
  if (db.prepare("SELECT 1 FROM db_state WHERE key = 'read_again_twice'").get()) return;
  db.transaction(() => {
    const all = db.prepare("SELECT c.*, EXISTS (SELECT 1 FROM list_lines l WHERE l.card_id = c.id) AS lined FROM cards c WHERE c.owner_id = ? AND c.source IN ('generic', 'manual') AND c.copy_of IS NULL ORDER BY c.id");
    const put = db.prepare("INSERT OR REPLACE INTO card_twins (user_id, pairs) VALUES (?, ?)"), last = (name: string) => name.toLowerCase().match(/\p{L}{2,}/gu) ?? [];
    for (const { id } of db.prepare("SELECT DISTINCT user_id AS id FROM list_lines").all() as { id: number }[]) {
      const rows = all.all(id) as (Card & { lined: number })[], lines = rows.filter((c) => c.lined && c.quantity > 0), at = new Map<string, Card[]>(), used = new Set<number>(), pairs: [number, number][] = [];
      for (const c of lines) for (const w of new Set(last(c.name))) { const have = at.get(w); if (have) have.push(c); else at.set(w, [c]); }
      for (const old of rows) {
        if (old.lined) continue;
        const better = betterOwn(old);
        // Read better already, with "Change all": then it was written once more since.
        if (!better && old.updated_at === old.created_at) continue;
        const l = look({ ...old, ...better }), can = [...new Set(last(better?.name ?? old.name).flatMap((w) => at.get(w) ?? []))]
          .flatMap((now) => { const open = used.has(now.id) || now.created_at <= old.created_at ? null : fits(l, look(now)); return open === null ? [] : [{ now, open }]; }).sort((a, b) => a.open - b.open);
        if (!can.length) continue;
        used.add(can[0].now.id);
        pairs.push([old.id, can[0].now.id]);
      }
      if (pairs.length) put.run(id, JSON.stringify(pairs));
    }
    db.prepare("INSERT INTO db_state (key, value) VALUES ('read_again_twice', '1')").run();
  })();
}
function offer(db: Db, cards: readonly Card[]): void {
  const had = db.prepare("SELECT moved, cards FROM read_again WHERE user_id = ?"), put = db.prepare("INSERT OR REPLACE INTO read_again (user_id, moved, cards) VALUES (?, ?, ?)");
  for (const [id, list] of Map.groupBy(cards, (c) => c.owner_id)) {
    const row = had.get(id) as { moved: string; cards: string } | undefined;
    put.run(id, row?.moved ?? "[]", JSON.stringify([...new Set([...(JSON.parse(row?.cards ?? "[]") as number[]), ...list.map((c) => c.id)])]));
  }
}

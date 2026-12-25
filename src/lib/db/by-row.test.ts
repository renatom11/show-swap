// One tap changes one card, and the lists of a case are then patched and not read again (./kept.ts: rowOf, patch). Whatever is written, and
// however, they have to say what the tables say.
import Database from "better-sqlite3";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { addCardsToCase, bulkUpdateCase, createCard, createShow, deleteCard, getRegistration, getShow, registerForShow, removeFromCase, saveQuick, setLocation, setStatus, updateCard, addToWalk } from "@/lib/data";
import { ownCards } from "@/lib/data/case-desk";
import { printedIn } from "@/lib/data/pocket";
import { comingTo } from "@/lib/data/set-room";
import { cardsIn, howIn, listedIn } from "@/lib/data/sheets";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { tx } from "@/lib/data/util";
import { todayIso } from "@/lib/format";
import { installDurableDb } from "./durable";
import { rowOf } from "./kept";

describe("which row a statement wrote", () => {
  const made = { changes: 1, lastInsertRowid: 7 };
  it("is told where the statement says it", () => {
    expect(rowOf("INSERT INTO cards (owner_id, name) VALUES (?, 'x')", [1], made)).toBe(7);
    expect(rowOf("INSERT OR IGNORE INTO show_cards (show_vendor_id, card_id) VALUES (?, ?)", [1, 2], made)).toBe(7);
    expect(rowOf("INSERT OR REPLACE INTO card_search (card_id, text) VALUES (?, ?)", [5, "x"], made)).toBe(5);
    expect(rowOf("UPDATE show_cards SET status = ?, updated_at = ? WHERE id = ?", ["sold", "x", 9], made)).toBe(9);
    expect(rowOf("UPDATE show_cards SET status = 'available', updated_at = ? WHERE id = ? AND status = 'reserved'", ["x", 9], made)).toBe(9);
  });
  it("and not guessed where it does not", () => {
    for (const [sql, args] of [
      ["UPDATE cards SET name = ? WHERE id = ? OR id = ?", ["x", 1, 2]],
      ["UPDATE cards SET name = ? WHERE owner_id = ?", ["x", 1]],
      ["UPDATE cards SET name = ? WHERE id = ? AND owner_id = ?", ["x", 1, 2]],
      ["UPDATE show_cards SET card_id = ? WHERE id = ?", [1, 2]],
      ["UPDATE show_cards SET status = 'sold' WHERE card_id = ? AND id != ?", [1, 2]],
      ["UPDATE cards SET name = ? WHERE id = ? RETURNING id", ["x", 1]],
      ["INSERT INTO cards (owner_id, name) VALUES (?, ?), (?, ?)", [1, "a", 1, "b"]],
      ["INSERT INTO cards (owner_id, name) SELECT 1, 'x'", []],
      ["INSERT INTO cards (id, name) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET name = 'x'", [1, "a"]],
      ["DELETE FROM show_cards WHERE id = ?", [1]],
    ] as const) expect(rowOf(sql, args, made), sql).toBeNull();
    expect(rowOf("INSERT OR IGNORE INTO show_cards (show_vendor_id, card_id) VALUES (?, ?)", [1, 2], { changes: 0, lastInsertRowid: 7 })).toBeNull();
  });
});

describe("the lists of a case after every kind of write", () => {
  beforeEach(() => freshDb());

  it.each(["here", "on Cloudflare"])("say what the tables say, %s", (where) => {
    if (where !== "here") {
      const raw = new Database(":memory:");
      raw.pragma("foreign_keys = ON");
      installDurableDb({
        sql: { exec: (query, ...values) => { if (/;\s*\n/.test(query)) { raw.exec(query); return { toArray: () => [], rowsRead: 0 }; } const s = raw.prepare(query), rows = s.reader ? s.all(...values) : (s.run(...values), []); return { toArray: () => rows as never, rowsRead: 100 }; } },
        transactionSync: (fn) => raw.transaction(fn)(),
      }, "one");
    }
    const boss = makeUser("Boss"), a = makeUser("Ann"), b = makeUser("Ben"), fan = makeUser("Fan");
    const show = getShow(createShow(boss.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" }).id)!;
    const regs = [a, b].map((v, i) => { registerForShow(v.id, show.id, `A${i}`); return getRegistration(v.id, show.id)!.id; });
    const people = [a, b];
    let seed = 42;
    const dice = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    const one = <T>(list: readonly T[]) => list[dice(list.length)];
    const names = ["Mew", "abra", "Zubat", "Lugia", "Élan", "pikachu"];
    const db = getDb();
    const truth = () => regs.map((reg, i) => ({
      listed: db.prepare("SELECT sc.id, sc.card_id, sc.status, sc.location, c.name, c.grade, c.intent, COALESCE(k.slot, '') AS slot FROM show_cards sc JOIN cards c ON c.id = sc.card_id LEFT JOIN card_slots k ON k.card_id = c.id WHERE sc.show_vendor_id = ? ORDER BY sc.id").all(reg),
      cards: db.prepare("SELECT c.* FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? ORDER BY c.id").all(reg),
      own: db.prepare("SELECT c.id, t.text FROM cards c JOIN card_search t ON t.card_id = c.id WHERE c.owner_id = ? ORDER BY c.name COLLATE NOCASE, c.id").all(people[i].id),
      pocket: db.prepare("SELECT sc.id, c.name FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? ORDER BY sc.id").all(reg),
      at: db.prepare("SELECT added_at FROM show_cards WHERE show_vendor_id = ? ORDER BY id").pluck().all(reg),
    }));
    const kept = () => regs.map((reg, i) => ({
      listed: listedIn(reg, people[i].id).map(({ id, card_id, status, location, name, grade, intent, slot }) => ({ id, card_id, status, location, name, grade, intent, slot })),
      cards: [...cardsIn(reg).values()].sort((x, y) => x.id - y.id),
      own: ownCards(people[i].id).map((c) => ({ id: c.card_id, text: c.text })),
      pocket: printedIn(reg).map((p) => ({ id: p.show_card_id, name: p.name })),
      at: howIn(reg).map((h) => (h.at ? new Date(h.at).toISOString() : "")),
    }));
    for (let i = 0; i < 400; i++) {
      const v = dice(2), who = people[v], mine = db.prepare("SELECT id FROM cards WHERE owner_id = ?").pluck().all(who.id) as number[], entries = db.prepare("SELECT id FROM show_cards WHERE show_vendor_id = ?").pluck().all(regs[v]) as number[];
      const what = dice(12);
      const step = () => {
        if (what < 3 || !mine.length) createCard(who.id, { name: one(names), category: "Pokemon", set_name: "Jungle", card_number: `${1 + dice(60)}/64` });
        else if (what === 3) saveQuick(who.id, show.id, [{ key: `b-${i}xyz`, text: `${one(names)} Jungle PSA ${1 + dice(9)}` }]);
        else if (what === 4) addCardsToCase(who.id, show.id, [one(mine), one(mine)]);
        else if (what === 5) updateCard(who.id, one(mine), { name: one(names), grade: String(dice(9)), grader: "PSA" });
        else if (what === 6 && entries.length) setStatus(who.id, one(entries), one(["available", "sold", "traded"] as const));
        else if (what === 7 && entries.length) setLocation(who.id, one(entries), one(["on_floor", "behind_case", "off_site"] as const));
        else if (what === 8 && entries.length) removeFromCase(who.id, one(entries));
        else if (what === 9 && dice(3) === 0) deleteCard(who.id, one(mine));
        else if (what === 10 && entries.length) bulkUpdateCase(who.id, [one(entries), one(entries)], { location: "on_floor" });
        else if (entries.length) addToWalk(fan.id, one(entries));
      };
      // Now and then something goes wrong after it was written, and asked for on the way.
      if (dice(8) === 0) expect(() => tx(() => { step(); expect(kept()).toEqual(truth()); throw new Error("taken back"); })).toThrow("taken back");
      else { try { step(); } catch (e) { if (!(e as Error).message) throw e; } }
      // Not after every step: several writes in a row are one change to whoever asks later.
      if (dice(3)) { expect(kept(), `step ${i}: ${what}`).toEqual(truth()); }
      const walks = db.prepare("SELECT DISTINCT user_id FROM walk_cards").pluck().all() as number[];
      expect(comingTo(show.id).filter((x) => x === fan.id)).toEqual(walks.length || db.prepare("SELECT 1 FROM walks WHERE user_id = ?").get(fan.id) ? [fan.id] : []);
    }
    expect(kept()).toEqual(truth());
  }, 60_000);
});

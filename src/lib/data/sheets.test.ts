// The lists of the cases (./sheets.ts) must give what the tables say.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, bulkSetIntent, countBoothMatches, countShowSearch, createShow, getCase, getRegistration, listShowCategories, registerForShow, removeFromCase, saveImport, searchShow, searchShowIds,
  searchShowPage, setLocation, setStatus, updateCard, type ShowSearch,
} from "./index";
import { compareNocase, listedAt, listedById, sameNocase } from "./sheets";
import { freshDb, imported, makeUser } from "./testkit";
import { atShow } from "./util";

let show: Show, vendors: User[];
// Always the same "random" cards.
let seed = 7;
const roll = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const of = <T,>(xs: readonly T[]): T => xs[roll(xs.length)];
const NAMES = ["Charizard", "charizard", "CHARIZARD ex", "Émile", "éclair", "Zubat", "_ditto", "[Mew]", "Mew", "mew two", "ピカチュウ", "😀 card", "", "Abra"];
const SETS = ["Base Set", "base set", "Jungle", "", "Évolutions", "151"];

function sql(f: ShowSearch): { show_card_id: number; card_id: number; show_vendor_id: number; location: string; status: string }[] {
  const where = ["sv.show_id = ?", "sv.removed_at = ''"], params: (string | number)[] = [show.id];
  if (f.category) { where.push("c.category = ? COLLATE NOCASE"); params.push(f.category); }
  if (f.intent) where.push(`c.intent IN (${f.intent === "pc" || f.intent === "sale_or_trade" ? `'${f.intent}'` : `'${f.intent}', 'sale_or_trade'`})`);
  if (f.location) { where.push("sc.location = ?"); params.push(f.location); }
  if (f.status) { where.push("sc.status = ?"); params.push(f.status); }
  if (f.vendorId) { where.push("sv.user_id = ?"); params.push(f.vendorId); }
  return getDb().prepare(
    `SELECT sc.id AS show_card_id, c.id AS card_id, sv.id AS show_vendor_id, sc.location AS location, sc.status AS status FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
     WHERE ${where.join(" AND ")} ORDER BY CASE WHEN sc.status IN ('sold','traded') THEN 3 WHEN sc.location = 'off_site' THEN 2 WHEN sc.status = 'reserved' THEN 1 ELSE 0 END, c.name COLLATE NOCASE, c.set_name COLLATE NOCASE, sc.id`,
  ).all(...params) as never;
}

beforeEach(() => {
  freshDb();
  seed = 7;
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: "2026-07-01", ends_on: "2026-07-02" });
  vendors = ["Ann", "Bo", "Cy"].map((name, i) => {
    const v = makeUser(name);
    registerForShow(v.id, show.id, `A${i}`);
    const ids = saveImport(v.id, "generic", Array.from({ length: 60 }, (_, k) => imported({ name: of(NAMES) || "x", set_name: of(SETS), category: of(["Pokemon", "pokemon", "Baseball", ""]), card_number: String(roll(200)), dedupe_key: `${k}` }))).cardIds;
    for (const intent of ["for_sale", "for_trade", "sale_or_trade", "pc"] as const) bulkSetIntent(v.id, ids.filter(() => roll(4) === 0), intent);
    addCardsToCase(v.id, show.id, ids);
    return v;
  });
});

describe("the lists of the cases", () => {
  const same = () => {
    const filters: ShowSearch[] = [{}, { category: "POKEMON" }, { category: "baseball" }, { intent: "for_sale" }, { intent: "for_trade" }, { intent: "sale_or_trade" }, { intent: "pc" }, { location: "off_site" }, { status: "sold" },
      { status: "available", intent: "for_sale", category: "pokemon" }, { vendorId: vendors[1].id }, { vendorId: vendors[2].id, status: "reserved" }];
    for (const f of filters) {
      const want = sql(f);
      expect(searchShowIds(show.id, f), JSON.stringify(f)).toEqual(want.map((r) => ({ show_card_id: r.show_card_id, card_id: r.card_id })));
      expect(countShowSearch(show.id, f)).toBe(want.length);
      expect(searchShow(show.id, { ...f, limit: 7, offset: 5 }).map((e) => e.show_card_id)).toEqual(want.slice(5, 12).map((r) => r.show_card_id));
      const booths = new Map<number, number>();
      for (const r of want) if (r.location !== "off_site" && (r.status === "available" || r.status === "reserved")) booths.set(r.show_vendor_id, (booths.get(r.show_vendor_id) ?? 0) + 1);
      expect(new Map(countBoothMatches(show.id, f).map((b) => [b.show_vendor_id, b.count]))).toEqual(booths);
    }
    for (const v of vendors) {
      const reg = getRegistration(v.id, show.id)!.id;
      expect(getCase(reg).map((e) => [e.show_card_id, e.status, e.location, e.name])).toEqual(
        sql({ vendorId: v.id }).map((r) => [r.show_card_id, r.status, r.location, getDb().prepare("SELECT name FROM cards WHERE id = ?").pluck().get(r.card_id)]));
    }
    expect(listShowCategories(show.id).reduce((n, c) => n + c.count, 0)).toBeLessThanOrEqual(180);
    expect(listedById(show.id).map((l) => l.id)).toEqual([...sql({}).map((r) => r.show_card_id)].sort((a, b) => a - b));
  };
  it("give what the tables say, whatever was done in between", () => {
    same();
    for (let round = 0; round < 8; round++) {
      for (let i = 0; i < 6; i++) {
        const v = of(vendors), l = of(sql({ vendorId: v.id }));
        const what = roll(5);
        if (what === 0) setStatus(v.id, l.show_card_id, of(["sold", "available"]));
        if (what === 1) setLocation(v.id, l.show_card_id, of(["off_site", "on_floor", "behind_case"]));
        if (what === 2) removeFromCase(v.id, l.show_card_id);
        if (what === 3) updateCard(v.id, l.card_id, { name: of(NAMES) || "x", set_name: of(SETS) });
        if (what === 4) getDb().prepare("DELETE FROM cards WHERE id = ?").run(l.card_id);
      }
      same();
    }
  });
  it("never show a sold card as available", () => {
    const v = vendors[0], [first] = searchShow(show.id, { vendorId: v.id, status: "available" });
    const shown = () => [searchShow(show.id, { status: "available", limit: 500 }), searchShowPage(show.id, { status: "available", limit: 500 }, "high").entries, getCase(first.show_vendor_id).filter((e) => e.status === "available"),
      listedAt(show.id).filter((l) => l.status === "available").map((l) => ({ show_card_id: l.id }))].map((es) => es.some((e) => e.show_card_id === first.show_card_id));
    expect(shown()).toEqual([true, true, true, true]);
    setStatus(v.id, first.show_card_id, "sold");
    expect(shown()).toEqual([false, false, false, false]);
    setStatus(v.id, first.show_card_id, "available");
    expect(shown()).toEqual([true, true, true, true]);
    getDb().prepare("UPDATE show_vendors SET removed_at = '2026-07-01' WHERE user_id = ?").run(v.id);
    expect(searchShow(show.id, { vendorId: v.id })).toEqual([]);
  });
  it("compare text as SQLite's NOCASE does", () => {
    const words = [...NAMES, "Z", "a", "ZZ", "é", "É", "\uFFFD", "😀", "😁", "a\u0301", "[", "`", "@"];
    for (const a of words) for (const b of words) {
      const r = getDb().prepare("SELECT (? = ? COLLATE NOCASE) AS same, (? < ? COLLATE NOCASE) AS less").get(a, b, a, b) as { same: number; less: number };
      expect([sameNocase(a, b), compareNocase(a, b) < 0], `${a} ${b}`).toEqual([r.same === 1, r.less === 1]);
    }
  });
});

it("a small table is gone through first, a big one by the show, with the same rows", () => {
  const cards = sql({}).map((r) => r.show_card_id).sort((a, b) => a - b);
  const add = getDb().prepare("INSERT INTO reservations (id, show_card_id, requester_id) VALUES (?, ?, ?)");
  const rows = () => getDb().prepare(`SELECT x.id AS id FROM ${atShow("reservations")} WHERE sv.show_id = ? ORDER BY x.id`).pluck().all(show.id);
  add.run(1, cards[0], vendors[1].id);
  add.run(2, cards[1], vendors[1].id);
  expect(atShow("reservations")).toContain("CROSS JOIN");
  expect(rows()).toEqual([1, 2]);
  add.run(5000, cards[2], vendors[1].id);
  expect(atShow("reservations")).not.toContain("CROSS JOIN");
  expect(rows()).toEqual([1, 2, 5000]);
});

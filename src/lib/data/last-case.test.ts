import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import * as D from "./index";
import { freshDb, makeUser } from "./testkit";

let v: User;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const show = (name: string, from: number, to = from) => { const s = D.createShow(v.id, { name, starts_on: day(from), ends_on: day(to), timezone: "UTC" }); return { id: s.id, reg: D.registerForShow(v.id, s.id, "A1").id }; };
const card = (name: string, quantity = 1) => D.createCard(v.id, { name, quantity }).id;
const inCase = (reg: number) => D.getCase(reg).map((e) => [e.name, e.location]).sort();
beforeEach(() => { freshDb(); v = makeUser("Marcus"); });

it("has the last case with floor, behind and home as they were, without what was sold, and leaves the old show alone", () => {
  const old = show("Older", -30), last = show("Last", -1, 0), next = show("Next", 6);
  D.addCardsToCase(v.id, old.id, [card("Older only")]);
  const [a, b, c, d, five, packed] = [card("Floor"), card("Behind"), card("Home"), card("Sold"), card("Five", 5), card("Packed up")];
  D.addCardsToCase(v.id, last.id, [a, d, five], "on_floor"); D.addCardsToCase(v.id, last.id, [b, packed], "behind_case"); D.addCardsToCase(v.id, last.id, [c], "off_site");
  const entry = (id: number) => D.getCase(last.reg).find((e) => e.id === id)!.show_card_id;
  D.setStatus(v.id, entry(d), "sold"); D.setStatus(v.id, entry(five), "sold");
  // The last day: into the box, and the public case says it is not there any more.
  D.applyPackTicks(v.id, last.id, [{ cardId: packed, do: "back", device: "x", clock: 1, ageMs: 0 }]);
  expect(D.getCase(last.reg).find((e) => e.id === packed)!.location).toBe("off_site");
  const before = JSON.stringify(getDb().prepare("SELECT * FROM show_cards WHERE show_vendor_id = ? ORDER BY id").all(last.reg));

  const l = D.lastCase(v.id, next.id)!;
  expect(l.name).toBe("Last");
  expect(new Map(l.cards.map((x) => [x.card_id, x.location]))).toEqual(new Map([[a, "on_floor"], [five, "on_floor"], [b, "behind_case"], [packed, "behind_case"], [c, "off_site"]]));
  for (const x of l.cards) D.addCardsToCase(v.id, next.id, [x.card_id], x.location);
  expect(inCase(next.reg)).toEqual([["Behind", "behind_case"], ["Five", "on_floor"], ["Floor", "on_floor"], ["Home", "off_site"], ["Packed up", "behind_case"]]);
  expect(D.lastCase(v.id, next.id)).toBeNull();
  expect(JSON.stringify(getDb().prepare("SELECT * FROM show_cards WHERE show_vendor_id = ? ORDER BY id").all(last.reg))).toBe(before);
});
it("is not there for somebody's first show, nor from a show that comes later", () => {
  const first = show("First", 2);
  card("Mine");
  expect(D.lastCase(v.id, first.id)).toBeNull();
  const later = show("Later", 9);
  D.addCardsToCase(v.id, later.id, [card("Later")]);
  expect(D.lastCase(v.id, first.id)).toBeNull();
  expect(D.lastCase(makeUser("Else").id, later.id)).toBeNull();
});
it("picks only slabs, of every company, and the highest value first", () => {
  const s = show("Show", 1);
  const make = (name: string, grader: string, cents: number) => D.saveImport(v.id, "collectr", [{ ...blank, name, grader, grade: grader ? "9" : "", market_cents: cents, dedupe_key: name }]).cardIds[0];
  const [raw, psa, cgc] = [make("Raw", "", 900), make("P", "PSA", 100), make("C", "CGC", 500)];
  expect(D.listMyCardIds(v.id, { graded: true, notAtShow: s.id }).sort()).toEqual([psa, cgc].sort());
  expect(D.myCardsByValue(v.id, { notAtShow: s.id }, 2).cards.map((c) => c.id)).toEqual([raw, cgc]);
});
const blank = { category: "Pokemon", set_name: "", card_number: "", year: null, variant: "", condition: "", cert_number: "", quantity: 1, image_url: "", notes: "", intent: "for_sale" as const, external_id: "" };

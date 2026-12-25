// How many cards a case has is one number, wherever it stands: what is still there.
import { expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { caseCount } from "@/app/my-shows/_lib/caseCount";
import { addCardsToCase, casesSay, countCase, createCard, createShow, getCase, getShow, getVendor, listShows, listVendors, registerForShow, saveQuick, setStatus, whatNow } from ".";
import { freshDb, makeUser } from "./testkit";

it("counts what is still for sale on every page alike, and says when all of it is gone", () => {
  freshDb();
  const me = makeUser("Dwayne"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(me.id, show, "A1").id;
  addCardsToCase(me.id, show, ["Yount", "Largent", "Sanders", "Yzerman"].map((name) => createCard(me.id, { name, category: "Baseball" }).id));
  const case_ = getCase(reg), says = () => {
    const v = getVendor(reg)!;
    return {
      hall: casesSay(listVendors(show).find((x) => x.id === reg)!, false), table: casesSay(v, false), atTable: v.on_floor_count + v.behind_case_count + v.off_site_count,
      mine: countCase(reg, me.id).there, quick: saveQuick(me.id, show, []).shown,
      now: (() => { const f = whatNow(getShow(show)!, me.id); return Number(/Your case has (\d+) card/.exec(JSON.stringify(f))?.[1] ?? NaN); })(),
    };
  };
  const all = (n: number) => ({ hall: n, table: n, atTable: n, mine: n, quick: n, now: n });
  expect(says()).toEqual(all(4));
  setStatus(me.id, case_[0].show_card_id, "sold");
  setStatus(me.id, case_[1].show_card_id, "traded");
  expect(says()).toEqual(all(2));
  // Once the show is over it is what was in the case.
  expect(casesSay(getVendor(reg)!, true)).toBe(4);
  for (const e of case_.slice(2)) setStatus(me.id, e.show_card_id, "sold");
  expect(getDb().prepare("SELECT COUNT(*) AS n FROM show_cards").get()).toEqual({ n: 4 });
  expect(JSON.stringify(whatNow(getShow(show)!, me.id))).toContain("Everything in your case is sold or traded");
});

it("a card that is there twice is two pieces to its vendor, and one card to everybody else", () => {
  freshDb();
  const me = makeUser("Dwayne"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(me.id, show, "A1").id;
  const add = (name: string, quantity: number) => createCard(me.id, { name, category: "Baseball", quantity }).id;
  addCardsToCase(me.id, show, [add("Ozzie Smith", 2), add("Yount", 1), add("Marino", 1)]);
  const line = getCase(reg).find((e) => e.name === "Ozzie Smith")!.show_card_id, mine = () => caseCount(countCase(reg, me.id));
  const theirs = () => [listVendors(show).find((x) => x.id === reg)!, getVendor(reg)!, listShows().find((s) => s.id === show)!] as const;
  expect(mine()).toBe("3 cards, 4 pieces in your case");
  expect(JSON.stringify(whatNow(getShow(show)!, me.id))).toContain("3 cards, 4 pieces");
  const [hall, table, whole] = theirs();
  expect([casesSay(hall, false), casesSay(table, false), whole.card_count]).toEqual([3, 3, 3]);
  expect(JSON.stringify(theirs())).not.toMatch(/pieces|"quantity"|"copies"/);
  // One of the two goes: for visitors no number moves, which would tell them that there had been two.
  setStatus(me.id, line, "sold");
  expect(mine()).toBe("3 cards in your case, 1 sold or traded");
  const after = theirs();
  expect([casesSay(after[0], false), casesSay(after[1], false), casesSay(after[1], true), after[2].card_count]).toEqual([3, 3, 3, 3]);
});

// How many cards a case has is one number, wherever it stands: what is still there.
import { expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { addCardsToCase, casesSay, countCase, createCard, createShow, getCase, getShow, getVendor, listVendors, registerForShow, saveQuick, setStatus, whatNow } from ".";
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

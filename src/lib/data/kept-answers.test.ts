// Doors and "who cannot deal with whom" are kept between two writes (src/lib/db/kept.ts). Whatever changes them has to show in the next answer.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { setUpDb, type Db } from "@/lib/db/setup";
import { todayIso } from "@/lib/format";
import {
  addCardsToCase, besideKind, blockPerson, claimDesk, createCard, createShow, doorsNow, getCase, getRegistration, getShow, pausePerson, registerForShow,
  report, setShowHours, slabsToGuess, coverSlab, unblockPerson, unpausePerson,
} from "@/lib/data";
import { closedTo } from "./standing";
import { freshDb, makeUser } from "./testkit";

const midday = new Date(`${todayIso()}T12:00:00Z`);
const KEY = "0123456789abcdef0123456789abcdef";
beforeEach(() => freshDb());
afterEach(() => vi.unstubAllEnvs());

function hall() {
  const boss = makeUser("Boss"), vendor = makeUser("Vendor"), fan = makeUser("Fan");
  const show = getShow(createShow(boss.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" }).id)!;
  registerForShow(vendor.id, show.id, "A1");
  const card = createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, grader: "PSA", grade: "8" });
  addCardsToCase(vendor.id, show.id, [card.id]);
  return { boss, vendor, fan, show, reg: () => getRegistration(vendor.id, show.id)! };
}
it("a changed door time counts at once, for the doors and for what hangs on them", () => {
  const { boss, vendor, show, reg } = hall();
  coverSlab(vendor.id, getCase(reg().id)[0].show_card_id);
  const now = () => [doorsNow(show, midday)?.state, slabsToGuess(show, reg(), midday)];
  setShowHours(boss.id, show.id, [{ opens: 600, closes: 1000 }]);
  expect(now()).toEqual(["open", 1]);
  setShowHours(boss.id, show.id, [{ opens: 780, closes: 1000 }]);
  expect(now()).toEqual(["before", 0]);
  setShowHours(boss.id, show.id, [{ opens: 600, closes: 700 }]);
  expect(now()).toEqual(["closed", 0]);
  setShowHours(boss.id, show.id, []);
  expect(now()).toEqual(["open", 1]);
  setShowHours(boss.id, show.id, [{ opens: 780, closes: 1000 }]);
  // The kept rows are the caller's own: whoever changes theirs changes nobody else's.
  doorsNow(show, midday)!.opens = 1;
  expect(doorsNow(show, midday)!.opens).toBe(780);
});
it("a block, a pause and what takes them back count at once, both ways", () => {
  const { boss, vendor, fan, show } = hall();
  // The third is what a page makes of it: is there a slab to look at for this card?
  const raw = createCard(fan.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999 });
  const seen = () => [closedTo(fan.id).has(vendor.id), closedTo(vendor.id).has(fan.id), besideKind(show, raw, fan.id, midday) === null];
  expect(seen()).toEqual([false, false, false]);
  blockPerson(vendor.id, fan.id); expect(seen()).toEqual([true, true, true]);
  unblockPerson(vendor.id, fan.id); expect(seen()).toEqual([false, false, false]);
  blockPerson(fan.id, vendor.id); expect(seen()).toEqual([true, true, true]);
  unblockPerson(fan.id, vendor.id); expect(seen()).toEqual([false, false, false]);
  vi.stubEnv("SHOWSWAP_OWNERS", `${boss.email}=${KEY}`);
  claimDesk(boss.id, KEY);
  report(fan.id, "vendor", getRegistration(vendor.id, show.id)!.id, "rude");
  pausePerson(boss.id, vendor.id); expect(seen()).toEqual([true, false, true]);
  unpausePerson(boss.id, vendor.id); expect(seen()).toEqual([false, false, false]);
});
it("a card whose category says Japan gets its Japanese set in a database from before, and nothing else is written again", () => {
  const { fan } = hall(), db = getDb(), jp = createCard(fan.id, { name: "Charizard", category: "Pokemon Japan", set_name: "Base Set", card_number: "4/102" }).id, en = createCard(fan.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102" }).id;
  const key = (id: number) => (db.prepare("SELECT set_key FROM card_slots WHERE card_id = ?").get(id) as { set_key: string }).set_key;
  const right = key(jp);
  expect(right).not.toBe(key(en));
  db.prepare("UPDATE card_slots SET set_key = 'old'").run();
  db.prepare("INSERT OR REPLACE INTO db_state (key, value) VALUES ('indexed', '1')").run();
  setUpDb(db as unknown as Db);
  expect([key(jp), key(en)]).toEqual([right, "old"]);
  setUpDb(db as unknown as Db);
  expect(key(en)).toBe("old");
});

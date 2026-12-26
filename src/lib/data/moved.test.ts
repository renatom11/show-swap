// A table changes its number during the show (PRIYA-30, ADA-5): who hears it, once, and where it says "was B10".
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, answerFix, blockPerson, confirmReservation, createShow, fixBooth, getCase, getRegistration, getWalk, listForRequester, listNotifications, markNotificationsRead, myLine, pocketMine, registerForShow, rememberWalk,
  requestReservation, requestTogether, saveImport, setNumbers, swapBooths, takeNumber, updateRegistration,
} from ".";
import { finishStop } from "./walk";
import { STANDS_MIN, boothWas, toldWords } from "./moved";
import { atBooth, turnSays } from "@/lib/line/words";
import { freshDb, imported, makeUser } from "./testkit";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
let org: User, mike: User, ada: User, sam: User, grand: User, show: Show, table: number, cards: number[], other: { user: User; at: number };
function vendor(name: string, booth: string) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", ["Luffy", "Mew", "Zoro"].map((c) => imported({ name: `${c} ${booth}`, dedupe_key: `${name}${c}` }))).cardIds);
  return { user, at: getRegistration(user.id, show.id)!.id };
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("11:00") });
  freshDb();
  [org, mike, ada, sam] = ["Org", "Mike", "Ada", "Sam"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Motor City", city: "Detroit", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  const g = vendor("Grand Line Singles", "B10");
  grand = g.user; table = g.at; cards = getCase(table).map((c) => c.show_card_id);
  other = vendor("Bob Marsh", "33");
});
afterEach(() => { vi.useRealTimers(); });
const moved = (u: User) => listNotifications(u.id).filter((n) => n.kind === "moved").map((n) => n.text);
const fix = (to: string, seen: string) => fixBooth(org.id, table, to, seen);
const mine = (to: string) => updateRegistration(grand.id, table, { booth: to });
const NEWS = "Grand Line Singles is at B12 now, not B10.";

it("tells an open hold, a number and the walk once, with both numbers, and the organizer how many", () => {
  requestReservation(mike.id, cards[0]);
  setNumbers(grand.id, show.id, true); takeNumber(ada.id, table); addToWalk(ada.id, cards[1]);
  expect(fix("B12", "B10")).toMatchObject({ told: "2 people who are on their way are told." });
  expect([moved(mike), moved(ada), moved(sam), moved(grand), moved(org)]).toEqual([[NEWS], [NEWS], [], [], []]);
  expect(listForRequester(mike.id)[0]).toMatchObject({ booth: "B12", was_at: "B10" });
  expect(getWalk(ada.id, show.id).stops[0]).toMatchObject({ booth: "B12", was: "B10" });
  expect(pocketMine(ada.id, show.slug)!.stops[0]).toMatchObject({ booth: "B12", was: "B10" });
  const [n] = myLine(ada.id, show).numbers;
  expect([atBooth(n), turnSays(n, true).title]).toEqual(["booth B12 (was B10)", "Your turn is close, and you are at B12 (was B10)"]);
  // The next morning the number alone is enough.
  go("09:00", 2);
  expect([boothWas(table, "B12"), listForRequester(mike.id)[0].was_at]).toEqual(["", undefined]);
});
it("it does not matter that the vendor changes it, and a number of digits is called a booth", () => {
  requestReservation(mike.id, getCase(other.at)[0].show_card_id);
  updateRegistration(other.user.id, other.at, { booth: "8" });
  expect(moved(mike)).toEqual(["Bob Marsh is at booth 8 now, not 33."]);
  go("12:00");
  registerForShow(other.user.id, show.id, "9");
  expect(moved(mike)).toEqual(["Bob Marsh is at booth 9 now, not 8."]);
  expect(boothWas(other.at, "9")).toBe("33, then 8");
});
it("the walk: a card they put there or were shown, until they have been to the table", () => {
  getDb().prepare("INSERT INTO wants (user_id, query) VALUES (?, 'Luffy')").run(sam.id);
  rememberWalk(sam.id, show.id);
  addToWalk(mike.id, cards[0]); addToWalk(ada.id, cards[0]);
  finishStop(ada.id, show.id, table);
  mine("B12");
  expect([moved(sam), moved(mike), moved(ada)]).toEqual([[NEWS], [NEWS], []]);
});
it("a number that is changed back within a few minutes was never another: no alert stays, and nothing says “was”", () => {
  requestReservation(mike.id, cards[0]);
  mine("B21"); mine("B10");
  expect([moved(mike), boothWas(table, "B10")]).toEqual([[], ""]);
  // A slip on the way to the right one is not named either.
  mine("B21"); go("11:03"); mine("B12");
  expect([moved(mike), boothWas(table, "B12")]).toEqual([[NEWS], "B10"]);
  go(`11:${String(4 + STANDS_MIN).padStart(2, "0")}`); mine("B10");
  expect([moved(mike), boothWas(table, "B10")]).toEqual([["Grand Line Singles is at B10 now, not B12."], "B12"]);
});
it("only on the days of the show and the day before", () => {
  requestReservation(mike.id, cards[0]);
  vi.setSystemTime(new Date("2030-05-30T12:00:00-04:00")); mine("B11");
  expect([moved(mike), boothWas(table, "B11")]).toEqual([[], ""]);
  vi.setSystemTime(new Date("2030-05-31T12:00:00-04:00")); mine("B12");
  expect([moved(mike), boothWas(table, "B12")]).toEqual([["Grand Line Singles is at B12 now, not B11."], "B11"]);
});
it("an alert that said where the card is kept says the new number, whenever it was changed, and stays read", () => {
  const { id } = requestReservation(mike.id, cards[0]);
  confirmReservation(grand.id, id);
  for (const h of requestTogether(ada.id, [cards[1], cards[2]])) confirmReservation(grand.id, h.id);
  markNotificationsRead(mike.id);
  const kept = (u: User) => listNotifications(u.id).filter((n) => n.kind === "hold");
  expect(kept(mike)[0].text).toContain("booth B10");
  const before = kept(ada).map((n) => n.text);
  mine("B12");
  expect(kept(mike)).toEqual([expect.objectContaining({ text: "Grand Line Singles is holding Luffy B10 for you: Motor City, booth B12.", read_at: expect.any(String) })]);
  expect(kept(ada).map((n) => n.text)).toEqual(before.map((t) => t.replace("booth B10", "booth B12")));
});
it("two that change places: the visitors of both hear it, and somebody of both is one person", () => {
  requestReservation(mike.id, cards[0]); addToWalk(ada.id, getCase(other.at)[0].show_card_id); addToWalk(mike.id, getCase(other.at)[0].show_card_id);
  expect(swapBooths(org.id, table, other.at, ["B10", "33"])).toBe("2 people who are on their way are told.");
  expect(moved(mike).sort()).toEqual(["Bob Marsh is at B10 now, not 33.", "Grand Line Singles is at booth 33 now, not B10."]);
  expect(moved(ada)).toEqual(["Bob Marsh is at B10 now, not 33."]);
});
it("the vendor puts it back later: that is said too; and who blocked the vendor hears nothing", () => {
  addToWalk(mike.id, cards[0]); addToWalk(ada.id, cards[0]);
  blockPerson(ada.id, grand.id);
  fix("B12", "B10");
  go("11:30");
  answerFix(grand.id, table, false);
  expect([moved(mike), moved(ada)]).toEqual([["Grand Line Singles is at B10 now, not B12."], []]);
});
it("one more table, or the same number written another way, is no move; one of several that goes is named alone", () => {
  requestReservation(mike.id, cards[0]);
  mine("b10"); mine("B10, B11");
  expect([moved(mike), boothWas(table, "B10, B11")]).toEqual([[], ""]);
  mine("B10, B14");
  expect(moved(mike)).toEqual(["Grand Line Singles is at B10 and B14 now, not B11."]);
  expect([boothWas(table, "B10"), boothWas(table, "B14"), boothWas(table, "B10, B14")]).toEqual(["", "B10 and B11", "B11"]);
});
it("without a number nobody is sent anywhere; the next number says where it was", () => {
  requestReservation(mike.id, cards[0]);
  mine("");
  expect([moved(mike), boothWas(table, "")]).toEqual([[], "B10"]);
  go("11:30"); mine("B12");
  expect(moved(mike)).toEqual([NEWS]);
});
it("keeps one row for a table and none for a visitor", () => {
  for (const u of [mike, ada, sam]) addToWalk(u.id, cards[0]);
  mine("B12"); go("12:00"); mine("B14");
  expect(getDb().prepare("SELECT COUNT(*) AS n FROM booth_moves").get()).toEqual({ n: 1 });
  expect([toldWords([]), toldWords([4, 4]), toldWords([4, 5])]).toEqual(["", "1 person who is on their way is told.", "2 people who are on their way are told."]);
});

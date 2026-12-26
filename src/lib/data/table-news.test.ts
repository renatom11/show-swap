// What whoever stands behind a table hears on any page: that somebody asks for a hold, and the first number of a line.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  addCardsToCase, callNumber, cancelReservation, confirmReservation, createShow, getCase, getRegistration, helpAct, joinHelp, listNotifications, myHelp, newsOf, newsSince, openHelp, registerForShow, requestReservation, saveImport, setShowHours, stopHelp, takeNumber,
} from "@/lib/data";
import type { Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";

let org: User, vault: User, nina: User, dana: User, eli: User, show: Show, table: number, cards: number[];
const asks = (u: User) => (newsOf(u.id).asks ?? []).map((a) => `${a.who}: ${a.card}${a.help ? ` (${a.help === show.slug})` : ""}`);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-06-01T13:00:00-04:00") });
  freshDb();
  [org, vault, nina, dana, eli] = ["Org", "Vault", "Nina two", "Dana", "Eli"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(vault.id, show.id, "A3");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", [imported({ name: "Al Kaline" }), imported({ name: "Gengar" })]).cardIds);
  table = getRegistration(vault.id, show.id)!.id; cards = [...getCase(table)].sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.show_card_id);
  openHelp(vault.id, show.id); joinHelp(eli.id, show.id, myHelp(vault.id, show.id)!.code!.code);
});
afterEach(() => { vi.useRealTimers(); });

it("a hold is news for the vendor and who helps today, until it is answered, and leaves no row", () => {
  const knew = [vault, eli, dana].map((u) => newsOf(u.id).v), rows = listNotifications(vault.id).length;
  expect(knew.map((v, i) => newsSince([vault, eli, dana][i].id, v))).toEqual([null, null, null]);
  const r = requestReservation(nina.id, cards[0]);
  expect([newsSince(vault.id, knew[0])!.asks, asks(eli), newsSince(dana.id, knew[2])]).toEqual([[{ id: r.id, who: "Nina two", card: "Al Kaline" }], ["Nina two: Al Kaline (true)"], null]);
  expect(listNotifications(vault.id)).toHaveLength(rows);
  confirmReservation(vault.id, r.id);
  expect([asks(vault), asks(eli)]).toEqual([[], []]);
  const other = requestReservation(dana.id, cards[1]).id; expect(asks(vault)).toEqual(["Dana: Gengar"]);
  cancelReservation(dana.id, other); expect(asks(vault)).toEqual([]);
});
it("a helper hears nothing of their own request, and nothing more once they have stopped", () => {
  requestReservation(eli.id, cards[0]);
  expect([asks(vault), asks(eli)]).toEqual([["Eli: Al Kaline"], []]);
  expect(newsOf(eli.id).waits).toBe(true);
  stopHelp(vault.id, myHelp(vault.id, show.id)!.helpers[0].id);
  requestReservation(nina.id, cards[1]);
  expect(asks(eli)).toEqual([]);
});
it("only the first number of a line is news, and only as long as it waits", () => {
  takeNumber(nina.id, table);
  expect([newsOf(vault.id).number, newsOf(eli.id).number]).toMatchObject([{ n: 1, whose: "", href: `/my-shows/${show.slug}#line` }, { n: 1, whose: "Vault", href: `/shows/${show.slug}/help?table=1#line` }]);
  const v = newsOf(eli.id).v;
  takeNumber(dana.id, table);
  expect(newsSince(eli.id, v)).toBeNull(); expect(newsOf(vault.id).number!.n).toBe(1);
  vi.setSystemTime(Date.now() + 60_000);
  helpAct(eli.id, { help: myHelp(vault.id, show.id)!.helpers[0].id, act: "line", ref: 1, say: "free", sure: false, tap: "x", ageMs: 0 });
  expect([newsSince(vault.id, "")!.number, newsOf(eli.id).number]).toEqual([undefined, undefined]);
  vi.setSystemTime(Date.now() + 60_000); callNumber(vault.id, show.id, { n: 2, tap: "y", ageMs: 0 });
  expect(newsOf(vault.id).number).toBeUndefined();
});
it("says how many wait at their own table, to them alone, and nothing while nobody does", () => {
  expect(newsOf(vault.id).line).toBeUndefined();
  takeNumber(nina.id, table); takeNumber(dana.id, table);
  expect([vault, eli, nina].map((u) => newsOf(u.id).line)).toEqual([{ waiting: 2, next: 1, last: 2, href: `/my-shows/${show.slug}#line` }, undefined, undefined]);
});

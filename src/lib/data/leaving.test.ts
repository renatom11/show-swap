import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import * as D from "@/lib/data";
import { vendorsAt } from "./show-size";
import { freshDb, makeUser } from "./testkit";

let vendor: User, x: User, y: User, show: Show;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const mk = (o: User, name: string, more: object = {}) => D.createCard(o.id, { name, intent: "for_trade", ...more } as never);
const put = (owner: User, c: Card, loc: "on_floor" | "off_site" = "on_floor", at = show) => {
  D.addCardsToCase(owner.id, at.id, [c.id], loc);
  return D.getCase(D.getRegistration(owner.id, at.id)!.id).find((e) => e.id === c.id)!.show_card_id;
};
const alerts = (u: User) => D.listNotifications(u.id).map((n) => [n.kind, n.href, n.text]);
beforeEach(() => {
  freshDb();
  vendor = makeUser("Vault"); x = makeUser("Xan"); y = makeUser("Yuri");
  show = D.createShow(vendor.id, { name: "Big", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  D.registerForShow(vendor.id, show.id, "A1");
});

it("people told 'coming' hear when the card is deleted from the inventory", () => {
  const c = mk(vendor, "Lugia"); const id = put(vendor, c, "off_site");
  D.requestBring(y.id, id, { day: "", time: "" }); D.setLocation(vendor.id, id, "on_floor");
  D.deleteCard(vendor.id, c.id);
  expect(D.listNotifications(y.id).map((n) => n.text).join()).toMatch(/not|home/i);
});

it.each(["one", "many", "case", "show"])("a held card that goes (%s): the holder hears it, and no alert opens a page that is gone", (how) => {
  D.createWant(y.id, { query: "lugia" });
  const c = mk(vendor, "Lugia"), id = put(vendor, c), reg = D.getRegistration(vendor.id, show.id)!.id;
  D.confirmReservation(vendor.id, D.requestReservation(y.id, id).id);
  expect(alerts(y)).toMatchObject([["hold", `/shows/${show.slug}/cards/${id}`, "Vault is holding Lugia for you: Big, booth A1."], ["want", `/shows/${show.slug}/cards/${id}`, expect.anything()]]);
  if (how === "one") D.deleteCard(vendor.id, c.id);
  else if (how === "many") D.bulkDeleteCards(vendor.id, [c.id, mk(vendor, "Mew").id]);
  else if (how === "case") D.removeFromCase(vendor.id, id);
  else D.leaveShow(vendor.id, show.id);
  expect(alerts(y)).toEqual([
    ["hold", "/reservations", `Vault was holding Lugia for you at Big. ${how === "show" ? "They do not have a table there any more" : "It is no longer in their case"}, so your hold has ended.`],
    ["want", how === "show" ? `/shows/${show.slug}` : `/shows/${show.slug}/vendors/${reg}`, expect.anything()],
  ]);
});

it("a show that is over is quiet, but its links still move", () => {
  D.createWant(y.id, { query: "lugia" });
  const c = mk(vendor, "Lugia"), id = put(vendor, c);
  D.confirmReservation(vendor.id, D.requestReservation(y.id, id).id);
  getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ?").run(day(-3), day(-2));
  D.deleteCard(vendor.id, c.id);
  // What was said while the show was on, and nothing new.
  expect(alerts(y)).toMatchObject([["hold", expect.stringContaining("/vendors/"), "Vault is holding Lugia for you: Big, booth A1."], ["want", expect.stringContaining("/vendors/"), expect.anything()]]);
});

it("a card promised in an agreed trade: the vendor hears that it is not coming, and an agreed loop is called off as before", () => {
  const mine = mk(x, "Typhlosion"), sc = put(vendor, mk(vendor, "Lugia"));
  D.acceptTrade(vendor.id, D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id);
  expect(() => D.deleteCard(y.id, mine.id)).toThrow(D.NotAllowedError);
  D.deleteCard(x.id, mine.id);
  expect(alerts(vendor)).toEqual([["trade", "/trades", "Typhlosion is no longer available for your agreed trade with Xan. Look at what is left before you go ahead."]]);
});

it("deletes hundreds at once within Cloudflare's limits", () => {
  const cards = Array.from({ length: 250 }, (_, i) => mk(vendor, `Card ${i}`));
  D.addCardsToCase(vendor.id, show.id, cards.map((c) => c.id));
  D.confirmReservation(vendor.id, D.requestReservation(y.id, put(vendor, cards[200])).id);
  expect(D.bulkDeleteCards(vendor.id, cards.map((c) => c.id))).toBe(250);
  expect(alerts(y)).toHaveLength(1);
});

it("the number of a hold that is gone is given out again, and its alert is still sent", () => {
  const ids = ["Lugia", "Mew"].map((name) => {
    const id = put(vendor, mk(vendor, name));
    const hold = D.requestReservation(y.id, id).id;
    D.confirmReservation(vendor.id, hold);
    D.removeFromCase(vendor.id, id);
    expect(alerts(y).flat().join()).toContain(`holding ${name} for you`);
    return hold;
  });
  expect(ids[0]).toBe(ids[1]); // what made this go wrong
});

it("a show that is over keeps the size it had when a vendor takes their case away", () => {
  const count = () => vendorsAt([show.id]).get(show.id);
  const vendors = [vendor, x, y];
  for (const v of vendors) {
    if (v !== vendor) D.registerForShow(v.id, show.id, "B");
    put(v, mk(v, `Card of ${v.name}`));
  }
  expect(count()).toBe(3);
  D.leaveShow(x.id, show.id); // before the end it is one vendor fewer
  expect(count()).toBe(2);
  // Over, and the cards were there in time.
  getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-9), day(-8), show.id);
  getDb().prepare("UPDATE show_cards SET added_at = ?").run(`${day(-9)}T10:00:00.000Z`);
  D.leaveShow(y.id, show.id);
  expect(count()).toBe(2);
  D.removeFromCase(vendor.id, D.getCase(D.getRegistration(vendor.id, show.id)!.id)[0].show_card_id);
  expect(count()).toBe(2);
});

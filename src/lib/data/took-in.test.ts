// What was sold or traded, by name and everywhere the vendor looks, and what came in for it: src/lib/data/took-in.ts, wentOf in ./copies.ts.
import { beforeEach, describe, expect, it } from "vitest";
import { wentWords } from "@/app/cards/_lib/went";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import * as D from "./index";
import { freshDb, makeUser } from "./testkit";

let dwayne: User, other: User, show: Show, next: Show, reg: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ids: Record<string, number> = {};
const entry = (name: string) => D.getCase(reg).find((e) => e.id === ids[name])!.show_card_id;
const pack = () => D.packList(dwayne.id, show.id);
const went = (name: string) => { const w = D.wentOf(dwayne.id, [ids[name]]).get(ids[name]); return [w?.as ?? null, wentWords(w, D.getCard(ids[name])!.quantity)]; };
const pickable = (at = next.id) => D.listMyCards(dwayne.id, { notAtShow: at }).map((c) => c.name);

beforeEach(() => {
  freshDb();
  dwayne = makeUser("Dwayne"); other = makeUser("Other");
  show = D.createShow(dwayne.id, { name: "Hall", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  next = D.createShow(dwayne.id, { name: "Next", starts_on: day(20), ends_on: day(20), timezone: "UTC" });
  reg = D.registerForShow(dwayne.id, show.id, "A1").id;
  D.registerForShow(dwayne.id, next.id, "B1");
  for (const [name, quantity] of [["Jordan", 1], ["Ryan", 1], ["Clemente", 1], ["Mantle", 1], ["Griffey", 4]] as const) ids[name] = D.createCard(dwayne.id, { name, category: "Baseball", quantity }).id;
  D.addCardsToCase(dwayne.id, show.id, Object.values(ids));
});

describe("what is sold or traded", () => {
  it("is named at packing up and in My cards, is not offered for the next show, and Undo puts all of it back", () => {
    D.setStatus(dwayne.id, entry("Jordan"), "sold");
    D.setStatus(dwayne.id, entry("Ryan"), "sold");
    D.setStatus(dwayne.id, entry("Clemente"), "traded");
    expect(pack().gone.map((g) => `${g.name} ${g.status}`).sort()).toEqual(["Clemente traded", "Jordan sold", "Ryan sold"]);
    expect(["Jordan", "Ryan", "Clemente", "Mantle"].map(went)).toEqual([["sold", ""], ["sold", ""], ["traded", ""], [null, ""]]);
    expect(pickable()).toEqual(["Griffey", "Mantle"]);
    expect(D.countMyCards(dwayne.id, { notAtShow: next.id, went: true })).toBe(3);
    // In this case already, so not counted as left out of it.
    expect(D.countMyCards(dwayne.id, { notAtShow: show.id, went: true })).toBe(0);
    expect(D.myCardsByValue(dwayne.id, { notAtShow: next.id }, 9).cards.map((c) => c.name).sort()).toEqual(["Griffey", "Mantle"]);
    for (const n of ["Jordan", "Ryan", "Clemente"]) D.setStatus(dwayne.id, entry(n), "available");
    expect(pack().gone).toEqual([]);
    expect(["Jordan", "Ryan", "Clemente"].map(went)).toEqual([[null, ""], [null, ""], [null, ""]]);
    expect(pickable()).toHaveLength(5);
  });
  it("says of several copies how many went and how many are left", () => {
    const line = entry("Griffey"), sold = D.setStatus(dwayne.id, line, "sold").id;
    D.setStatus(dwayne.id, line, "traded");
    expect(went("Griffey")).toEqual([null, "1 sold, 1 traded, 2 left"]);
    expect(pack().gone.map((g) => g.name)).toEqual(["Griffey", "Griffey"]);
    expect(pickable()).toContain("Griffey");
    D.setStatus(dwayne.id, line, "sold"); D.setStatus(dwayne.id, line, "sold");
    expect(went("Griffey")).toEqual(["sold", "3 sold, 1 traded, none left"]);
    expect(pickable()).not.toContain("Griffey");
    D.setStatus(dwayne.id, sold, "available");
    expect(pickable()).toContain("Griffey");
  });
  it("is nobody else's to read", () => {
    D.setStatus(dwayne.id, entry("Jordan"), "sold");
    expect(D.wentOf(other.id, [ids.Jordan]).size).toBe(0);
  });
});

describe("what came in for a trade", () => {
  const line = "Koufax 1955 Topps PSA 5";
  it("is in the case and in My cards, and the end list says what went for what", () => {
    D.setStatus(dwayne.id, entry("Clemente"), "traded");
    const came = D.takeIn(dwayne.id, entry("Clemente"), line);
    expect(D.getCard(came.card_id)).toMatchObject({ owner_id: dwayne.id, grader: "PSA", grade: "5", year: 1955, market_cents: null });
    expect(came.name).toMatch(/^Koufax/);
    expect(D.getCase(reg).find((e) => e.id === came.card_id)).toMatchObject({ status: "available", location: "on_floor" });
    expect(D.listMyCards(dwayne.id).map((c) => c.id)).toContain(came.card_id);
    expect(pack().gone).toEqual([{ show_card_id: entry("Clemente"), name: "Clemente", status: "traded", came: came.name }]);
    // A second tap makes no second card.
    expect(D.takeIn(dwayne.id, entry("Clemente"), line)).toEqual(came);
    expect(D.cameFor(other.id, [ids.Clemente]).size).toBe(0);
  });
  it("is asked of nobody but the vendor, only for a trade, and has no room for money", () => {
    expect(() => D.takeIn(dwayne.id, entry("Jordan"), line)).toThrow("not marked traded");
    D.setStatus(dwayne.id, entry("Jordan"), "traded");
    expect(() => D.takeIn(other.id, entry("Jordan"), line)).toThrow("not yours");
    expect(() => D.takeIn(dwayne.id, entry("Jordan"), " ")).toThrow("Skip");
    expect(() => D.takeIn(dwayne.id, entry("Jordan"), "Koufax $400")).toThrow("Leave out the price");
    expect(D.getCase(reg)).toHaveLength(5);
  });
  it("goes or stays when the trade is taken back, as they say", () => {
    for (const out of [true, false]) {
      D.setStatus(dwayne.id, entry("Clemente"), "traded");
      const came = D.takeIn(dwayne.id, entry("Clemente"), line);
      expect(D.tradeBack(dwayne.id, entry("Clemente"), "available", out).status).toBe("available");
      expect(D.getCard(came.card_id) === null).toBe(out);
      expect(pack().gone).toEqual([]);
    }
    // Put back some other way and traded again: nothing is said about the first time.
    D.setStatus(dwayne.id, entry("Clemente"), "traded");
    expect(D.cameFor(dwayne.id, [ids.Clemente]).size).toBe(0);
  });
  it("stays when it was sold on since, and works for one of several copies", () => {
    const copy = D.setStatus(dwayne.id, entry("Griffey"), "traded"), came = D.takeIn(dwayne.id, copy.id, line);
    D.setStatus(dwayne.id, D.getCase(reg).find((e) => e.id === came.card_id)!.show_card_id, "sold");
    expect(pack().gone.map((g) => g.came ?? g.name).sort()).toEqual([came.name, came.name].sort());
    D.tradeBack(dwayne.id, copy.id, "available", true);
    expect(D.getCard(came.card_id)).not.toBeNull();
    expect(D.getCard(ids.Griffey)!.quantity).toBe(4);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM took_in").get() as { n: number }).n).toBe(0);
  });
});

// DWAYNE-NEW-12.
describe("what came in through a trade on the site", () => {
  const give = (name: string) => D.createCard(other.id, { name, category: "Baseball", intent: "for_trade" }).id;
  const trade = (mine: string[], theirs: string[]) => {
    for (const name of mine) D.updateCard(dwayne.id, ids[name], { intent: "sale_or_trade" });
    const t = D.proposeTrade(other.id, { attendeeCards: theirs.map(give), vendorCards: mine.map(entry), note: "" }).id;
    D.acceptTrade(dwayne.id, t); D.completeTrade(dwayne.id, t);
    return t;
  };
  const out = () => pack().gone.map((g) => [g.name, g.came]).sort();
  it("says both halves at packing up, on the page of sales and in the list to download", () => {
    trade(["Clemente"], ["Maddux"]);
    expect(out()).toEqual([["Clemente", "Maddux"]]);
    expect(D.soldLines(dwayne.id, show)!.lines[0]).toMatchObject({ came: "Maddux", asks: false });
    expect(D.soldCsv(dwayne.id, show)).toMatch(/Came in[\s\S]*Clemente.*Maddux/);
    D.setStatus(dwayne.id, entry("Jordan"), "traded"); D.takeIn(dwayne.id, entry("Jordan"), line2);
    expect(D.soldLines(dwayne.id, show)!.lines.map((l) => l.asks).sort()).toEqual([false, true]);
  });
  it("with several on either side", () => {
    trade(["Clemente", "Ryan"], ["Maddux", "Glavine"]);
    expect(out()).toEqual([["Clemente", "Maddux and Glavine (one trade, with Ryan)"], ["Ryan", "Maddux and Glavine (one trade, with Clemente)"]]);
  });
  it("waits at the top of the case from the other one's yes until it is added, or stays out", () => {
    const t = trade(["Clemente"], ["Maddux", "Glavine"]), waits = () => D.cameToAdd(dwayne.id, show.id).map((d) => d.name);
    expect(waits()).toEqual([]);
    D.tradeHappened(other.id, t, true);
    expect(waits()).toEqual(["Maddux", "Glavine"]);
    expect(D.cameToAdd(dwayne.id, next.id)).toEqual([]);
    const [maddux, glavine] = D.cameToAdd(dwayne.id, show.id);
    expect(() => D.leaveDeal(other.id, maddux.deal)).toThrow();
    D.claimDeal(dwayne.id, maddux.deal);
    expect(waits()).toEqual(["Glavine"]);
    D.leaveDeal(dwayne.id, glavine.deal); D.leaveDeal(dwayne.id, glavine.deal);
    expect(waits()).toEqual([]);
    expect(D.listMyCards(dwayne.id).map((c) => c.name)).toContain("Maddux");
    expect(D.listMyCards(dwayne.id).map((c) => c.name)).not.toContain("Glavine");
    expect(() => D.claimDeal(dwayne.id, glavine.deal)).toThrow(/stays out/);
  });
});
const line2 = "Griese 1975 Topps";

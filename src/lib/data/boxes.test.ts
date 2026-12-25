import { beforeEach, describe, expect, it } from "vitest";
import { plainBox } from "@/lib/boxes/plan";
import type { Box } from "@/lib/boxes/types";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, boxesAt, buyerPlace, changeBoxes, confirmReservation, createShow, getCase, getCaseEntry, getRegistration, getWalk, makeLot, myBoxes, pullAt, registerForShow, requestReservation, saveImport,
  setLocation, setStatus, todayIso,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, other: User, fan: User, show: Show;
const box = (over: Partial<Box> = {}): Box => ({ ...plainBox("white"), name: "White box", sort: "set", ...over });
const save = (b: Box, by = vendor) => changeBoxes(by.id, [{ op: "save", box: b }]);
const id = (name: string) => getCase(getRegistration(vendor.id, show.id)!.id).find((c) => c.name === name)!.show_card_id;
const near = (name: string) => { const p = boxesAt(vendor.id, show.id)!.where(id(name)); return p && [p.after, p.before]; };
const line = (name: string) => buyerPlace(getCaseEntry(id(name))!);

beforeEach(() => {
  freshDb();
  [vendor, other, fan] = ["Vault", "Other", "Casey"].map((n) => makeUser(n));
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), ends_on: todayIso() });
  for (const [who, booth] of [[vendor, "A1"], [other, "A2"]] as const) registerForShow(who.id, show.id, booth);
  const cards = Array.from({ length: 9 }, (_, i) => imported({ name: `N${i + 1}`, set_name: "Lost Origin", card_number: `${i + 1}/196`, market_cents: 300 }));
  cards.push(imported({ name: "Slab", set_name: "Lost Origin", card_number: "20/196", grader: "PSA", grade: "10" }), imported({ name: "Dear", set_name: "Lost Origin", card_number: "21/196", market_cents: 50_000 }));
  addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "collectr", cards).cardIds);
});

describe("a vendor's boxes", () => {
  it("are nobody else's, and one row", () => {
    expect(boxesAt(vendor.id, show.id)).toBeNull();
    save(box());
    save(box({ name: "Blue box" }));
    changeBoxes(vendor.id, [{ op: "save", box: box({ key: "two" }) }, { op: "drop", key: "two" }, { op: "drop", key: "never" }]);
    expect(myBoxes(vendor.id).boxes.map((b) => b.name)).toEqual(["Blue box"]);
    expect(myBoxes(other.id)).toEqual({ boxes: [], at: "" });
    expect(boxesAt(other.id, show.id)).toBeNull();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM box_plans").get()).toEqual({ n: 1 });
  });
  it("write nothing when nothing changes", () => {
    save(box());
    getDb().prepare("UPDATE box_plans SET updated_at = 'before'").run();
    expect(save(box()).at).toBe("before");
  });
  it("are still there when the text cannot be read", () => {
    save(box());
    getDb().prepare("UPDATE box_plans SET boxes = '{oops'").run();
    expect(myBoxes(vendor.id).boxes).toEqual([]);
    expect(save(box()).boxes).toHaveLength(1);
  });
  it("need no case at a show", () => {
    save(box(), fan);
    expect(boxesAt(fan.id, show.id)).toBeNull();
    expect(boxesAt(fan.id, 999)).toBeNull();
  });
  it("follow what happens at the table", () => {
    save(box());
    expect(near("N5")).toEqual(["N4 4", "N6 6"]);
    setStatus(vendor.id, id("N4"), "sold");
    setLocation(vendor.id, id("N6"), "off_site");
    confirmReservation(vendor.id, requestReservation(fan.id, id("N7")).id);
    expect(near("N5")).toEqual(["N3 3", "N8 8"]);
    expect(near("N4")).toBeNull();
    expect(boxesAt(vendor.id, show.id)!.where(id("N7"))).toMatchObject({ aside: true, after: "N5 5", before: "N8 8" });
    setStatus(vendor.id, id("N4"), "available");
    setLocation(vendor.id, id("N6"), "on_floor");
    makeLot(vendor.id, show.id, { name: "Pair", showCardIds: [id("N6"), id("N8")] });
    expect(near("N5")).toEqual(["N4 4", "N9 9"]);
    expect(near("Slab")).toBeNull();
  });
});

describe("several cards for one person", () => {
  it("come in the order they lie, without what is kept aside, at home or somebody else's", () => {
    save(box());
    confirmReservation(vendor.id, requestReservation(fan.id, id("N2")).id);
    setLocation(vendor.id, id("N3"), "off_site");
    const pull = pullAt(vendor.id, show.id, ["N8", "N2", "N3", "N5"].map(id))!;
    expect(pull.items.map((i) => i.title.match(/N\d/)![0])).toEqual(["N5", "N8"]);
    expect(pull.rest.map((r) => r.why)).toEqual(["Kept aside already", "At home"]);
    expect(pullAt(vendor.id, show.id, [id("N2")])).toBeNull();
    save(box(), other);
    expect(pullAt(other.id, show.id, [id("N5")])).toBeNull();
  });
});

describe("what buyers read", () => {
  it("is nothing until the vendor allows it, and never a slab, a dear card or one that is not on the floor", () => {
    save(box());
    expect(line("N5")).toBe("");
    save(box({ tell: true, rule: { ...box().rule, form: "any", behind: true } }));
    expect(line("N5")).toBe("Ask for the white box");
    expect([line("Slab"), line("Dear")]).toEqual(["", ""]);
    setLocation(vendor.id, id("N5"), "behind_case");
    expect(line("N5")).toBe("");
    setLocation(vendor.id, id("N5"), "on_floor");
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE name = 'N5'").run();
    expect(line("N5")).toBe("");
  });
});

describe("My walk", () => {
  it("says the same place as the card's own page, and “take a look” only for what is in the glass", () => {
    save(box({ tell: true }));
    for (const n of ["N5", "Slab", "Dear"]) addToWalk(fan.id, id(n));
    const ask = () => Object.fromEntries(getWalk(fan.id, show.id).stops[0].items.map((i) => [i.cards[0].name, i.ask]));
    expect(line("N5")).toBe("Ask for the white box");
    expect(ask()).toMatchObject({ N5: expect.stringMatching(/^Ask for the white box\./), Slab: expect.stringMatching(/^In the case: take a look\./), Dear: expect.stringMatching(/^In the case: take a look\./) });
    requestReservation(fan.id, id("N5"));
    expect(ask().N5).toContain("have not answered yet. Ask for the white box.");
    save(box({ tell: false }));
    expect(ask().N5).toContain("In the case: take a look.");
  });
});

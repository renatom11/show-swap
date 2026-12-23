import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import { NotAllowedError, addCardsToCase, bulkUpdateCase, createShow, getCase, getRegistration, listMyCards, registerForShow, saveImport, scanDesk, setCert, slabsAtShow } from ".";
import { PausedError } from "./standing";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, other: User, show: Show;
const slab = (name: string, cert_number: string, grader = "PSA") => imported({ name, cert_number, grader, grade: "9" });
const card = (u: User, name: string) => listMyCards(u.id).find((c) => c.name === name)!;
const inShow = (u: User, name: string) => getCase(getRegistration(u.id, show.id)!.id).find((c) => c.name === name)!;
const row = (name: string) => scanDesk(vendor.id, show.id).cards.find((c) => c.name === name);

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vendor");
  other = makeUser("Other");
  const day = showToday("America/Detroit");
  show = createShow(makeUser("Org").id, { name: "Hall Show", venue: "Hall", address: "", city: "Detroit", state: "MI", timezone: "America/Detroit", starts_on: day, ends_on: day, description: "" } as Parameters<typeof createShow>[1]);
  registerForShow(vendor.id, show.id, "A1");
  registerForShow(other.id, show.id, "B2");
  saveImport(vendor.id, "generic", [slab("In case", "48123456"), slab("At home", "48123457"), slab("No number", ""), imported({ name: "Raw" })]);
  saveImport(other.id, "generic", [slab("Theirs", "77123456")]);
  addCardsToCase(vendor.id, show.id, [card(vendor, "In case").id, card(vendor, "Raw").id], "behind_case");
  addCardsToCase(other.id, show.id, [card(other, "Theirs").id], "on_floor");
});

describe("scanDesk", () => {
  it("has every card of theirs with a number, in the case or not, and nobody else's", () => {
    const desk = scanDesk(vendor.id, show.id);
    expect(desk.cards.map((c) => c.name)).toEqual(["At home", "In case"]);
    expect(row("In case")).toMatchObject({ cert: "48123456", location: "behind_case", status: "available" });
    expect(row("In case")!.show_card_id).toBe(inShow(vendor, "In case").show_card_id);
    expect(row("At home")).toMatchObject({ show_card_id: null, group: "suggest", elsewhere: false });
    expect(desk.noCert.map((c) => c.card_id)).toEqual([card(vendor, "No number").id]);
  });
  it("is for vendors at the show", () => { expect(() => scanDesk(makeUser("Fan").id, show.id)).toThrow(); });
  it("knows what was sold", () => {
    bulkUpdateCase(vendor.id, [inShow(vendor, "In case").show_card_id], { status: "sold" });
    expect(row("In case")!.status).toBe("sold");
  });
});

describe("setCert", () => {
  it("fills in a missing number, and never replaces one", () => {
    const id = card(vendor, "No number").id;
    expect(setCert(vendor.id, id, " 61234567 ").cert_number).toBe("61234567");
    expect(setCert(vendor.id, id, "0061234567").cert_number).toBe("61234567");
    expect(() => setCert(vendor.id, id, "61234568")).toThrow("already has cert");
  });
  it("refuses somebody else's card, a number of another card, and what is no number", () => {
    const id = card(vendor, "No number").id;
    expect(() => setCert(other.id, id, "61234567")).toThrow(NotAllowedError);
    expect(() => setCert(vendor.id, id, "48123456")).toThrow("In case");
    for (const s of ["", "12", "n/a"]) expect(() => setCert(vendor.id, id, s)).toThrow("not a cert number");
    expect(card(vendor, "No number").cert_number).toBe("");
  });
  it("is not for an account on pause", () => {
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '2026-01-01T00:00:00.000Z')").run(vendor.id);
    expect(() => setCert(vendor.id, card(vendor, "No number").id, "61234567")).toThrow(PausedError);
  });
});

describe("slabsAtShow", () => {
  it("has the slabs in cases, with the booth, and not what stayed at home", () => {
    expect(slabsAtShow(show.id).map((s) => [s.name, s.cert, s.vendor_name, s.booth])).toEqual([["In case", "48123456", "Vendor", "A1"], ["Theirs", "77123456", "Other", "B2"]]);
    expect(slabsAtShow(999)).toEqual([]);
  });
  it("leaves out a case that was taken down, and a show that was", () => {
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE user_id = ?").run(other.id);
    expect(slabsAtShow(show.id).map((s) => s.name)).toEqual(["In case"]);
    getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE id = ?").run(show.id);
    expect(slabsAtShow(show.id)).toEqual([]);
  });
});

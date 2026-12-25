// "Sold it" inside "Change" in My cards.
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { soldItAction, undoSoldAction } from "@/app/cards/actions";
import { addCardsToCase, confirmReservation, createShow, getCard, getCase, getRegistration, listMyCards, registerForShow, saveImport, setStatus, todayIso, requestReservation, wentOf } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";

let marcus: User, casey: User, show: Show;
const FILE = [imported({ name: "Griffey", quantity: 1 }), imported({ name: "Jeter", quantity: 5 })];
const load = () => saveImport(marcus.id, "generic", FILE);
const id = (name: string) => listMyCards(marcus.id, { q: name })[0].id;
const went = (name: string) => wentOf(marcus.id, [id(name)]).get(id(name));
const entry = (name: string) => getCase(getRegistration(marcus.id, show.id)!.id).find((c) => c.id === id(name))!;

beforeEach(() => {
  freshDb();
  [marcus, casey] = [makeUser("Marcus"), makeUser("Casey")];
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(marcus.id, show.id, "E3");
  load();
  asks.who = marcus;
});

describe("a card at home", () => {
  it("is sold with one tap, stays so after the old export, and is not for the next case", async () => {
    expect(await soldItAction(id("Griffey"), 1, 1)).toMatchObject({ ok: true, sold: { n: 1 } });
    load();
    expect(went("Griffey")?.as).toBe("sold");
    expect(addCardsToCase(marcus.id, show.id, [id("Griffey"), id("Jeter")])).toMatchObject({ added: 1, skippedSold: 1 });
    expect(await soldItAction(id("Griffey"), 1, 1)).toMatchObject({ ok: false, message: "That is marked sold or traded already" });
  });
  it("counts again after Undo", async () => {
    await soldItAction(id("Griffey"), 1, 1);
    expect(await undoSoldAction(id("Griffey"), 1)).toMatchObject({ ok: true });
    expect(went("Griffey")).toBeUndefined();
    expect(addCardsToCase(marcus.id, show.id, [id("Griffey")]).added).toBe(1);
    expect((await undoSoldAction(id("Griffey"), 1)).ok).toBe(false);
  });
  it("can be some of several, and all of them", async () => {
    expect(await soldItAction(id("Jeter"), 2, 5)).toMatchObject({ ok: true, message: "2 marked sold" });
    load();
    expect([getCard(id("Jeter"))!.quantity, went("Jeter")]).toEqual([3, { as: null, sold: 2, traded: 0 }]);
    expect((await soldItAction(id("Jeter"), 2, 5)).message).toContain("changed on another phone");
    for (const n of [0, 4, 1.5]) expect((await soldItAction(id("Jeter"), n, 3)).ok, String(n)).toBe(false);
    await soldItAction(id("Jeter"), 3, 3);
    expect(went("Jeter")).toEqual({ as: "sold", sold: 5, traded: 0 });
    await undoSoldAction(id("Jeter"), 3);
    expect([getCard(id("Jeter"))!.quantity, went("Jeter")]).toEqual([3, { as: null, sold: 2, traded: 0 }]);
    await undoSoldAction(id("Jeter"), 2);
    expect([getCard(id("Jeter"))!.quantity, went("Jeter")]).toEqual([5, undefined]);
    expect(getDb().prepare("SELECT (SELECT COUNT(*) FROM sales_kept) AS kept, (SELECT COUNT(*) FROM cards) AS cards").get()).toEqual({ kept: 0, cards: 2 });
  });
  it("is nobody else's to mark", async () => {
    asks.who = casey;
    const card = getDb().prepare("SELECT id FROM cards WHERE name = 'Griffey'").get() as { id: number };
    expect((await soldItAction(card.id, 1, 1)).ok).toBe(false);
    expect((await undoSoldAction(card.id, 1)).ok).toBe(false);
  });
});

describe("a card in a case", () => {
  beforeEach(() => { addCardsToCase(marcus.id, show.id, [id("Griffey"), id("Jeter")]); });
  it("asks first, and is then sold there as well", async () => {
    expect((await soldItAction(id("Griffey"), 1, 1)).ask).toEqual({ question: "It is in your case at Hall. Mark it sold there too?", effect: "", who: [] });
    expect(entry("Griffey").status).toBe("available");
    await soldItAction(id("Griffey"), 1, 1, true);
    expect(entry("Griffey").status).toBe("sold");
    await undoSoldAction(id("Griffey"), 1);
    expect(entry("Griffey").status).toBe("available");
  });
  it("asks who took one that is on hold", async () => {
    const hold = requestReservation(casey.id, entry("Griffey").show_card_id, "");
    confirmReservation(marcus.id, hold.id);
    expect((await soldItAction(id("Griffey"), 1, 1)).ask).toMatchObject({ question: "Who took it?", who: [{ id: hold.id, name: "Casey" }] });
    const other = requestReservation(casey.id, entry("Jeter").show_card_id, "");
    confirmReservation(marcus.id, other.id);
    expect((await soldItAction(id("Griffey"), 1, 1, true, other.id)).ok).toBe(false);
    await soldItAction(id("Griffey"), 1, 1, true, hold.id);
    const status = () => (getDb().prepare("SELECT status FROM reservations WHERE id = ?").get(hold.id) as { status: string }).status;
    expect([entry("Griffey").status, status()]).toEqual(["sold", "completed"]);
    await undoSoldAction(id("Griffey"), 1);
    expect([entry("Griffey").status, status()]).toEqual(["reserved", "confirmed"]);
  });
  it("can be some of several there", async () => {
    await soldItAction(id("Jeter"), 2, 5, true);
    expect([entry("Jeter").quantity, went("Jeter")?.sold]).toEqual([3, 2]);
    await undoSoldAction(id("Jeter"), 2);
    expect(entry("Jeter").quantity).toBe(5);
    setStatus(marcus.id, entry("Jeter").show_card_id, "sold");
    expect(went("Jeter")?.sold).toBe(1);
  });
});

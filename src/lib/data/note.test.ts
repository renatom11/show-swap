// "For whom, or a note" on a want and a set: read out to its owner, and in nothing that a vendor or a friend is given.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addMissingList, addToWalk, carryAlong, caseDemand, createShow, createWant, getAlong, getBinder, getCase, getHunt, getRegistration, getWalk, joinHunt, listMySets, listNotifications, listWants,
  peekAlong, peekHunt, registerForShow, requestReservation, saveImport, sendAlong, startHunt, stopSet, updateSet, updateWant,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit", at = new Date(`${showToday(ZONE)}T16:00:00Z`), SECRET = "Zebulon";
let show: Show, casey: User, sam: User, vault: User, id: Record<string, number>;
const asks = (u: User) => getWalk(u.id, show.id, at).stops.flatMap((s) => s.items).map((i) => i.ask);

beforeEach(() => {
  vi.useFakeTimers({ now: at, toFake: ["Date"] });
  freshDb();
  casey = makeUser("Casey"); sam = makeUser("Sam"); vault = makeUser("Vault");
  show = createShow(makeUser("Org").id, { name: "Expo", starts_on: showToday(ZONE), timezone: ZONE });
  registerForShow(vault.id, show.id, "A05");
  const { cardIds } = saveImport(vault.id, "generic", [imported({ name: "Gengar" }), imported({ name: "Umbreon", category: "Pokemon", set_name: "Evolving Skies", card_number: "4/203" })]);
  addCardsToCase(vault.id, show.id, cardIds, "on_floor");
  getDb().prepare("UPDATE cards SET intent = 'for_sale'").run();
  id = Object.fromEntries(getCase(getRegistration(vault.id, show.id)!.id).map((e) => [e.name, e.show_card_id]));
});
afterEach(() => { vi.useRealTimers(); });

describe("a note on a want", () => {
  it("is in the list and said at the stop, also once the card is on hold", () => {
    const w = createWant(casey.id, { query: "gengar", note: "  for   Zebulon " });
    expect(listWants(casey.id, at)[0].note).toBe("for Zebulon");
    expect(asks(casey)).toEqual(["In the case: take a look. You want “gengar”. Your note: for Zebulon."]);
    requestReservation(casey.id, id.Gengar);
    expect(asks(casey)[0]).toMatch(/not answered yet.* Your note: for Zebulon\.$/);
    // Left out it stays, emptied it goes.
    expect(updateWant(casey.id, w.id, { query: "gengar" }).note).toBe("for Zebulon");
    expect(updateWant(casey.id, w.id, { query: "gengar", note: "" }).note).toBe("");
    expect(asks(casey)[0]).not.toContain("note");
    expect(() => updateWant(casey.id, w.id, { query: "gengar", note: "x".repeat(101) })).toThrow(/under 100/);
  });
  it("reaches no friend and no vendor", () => {
    const w = createWant(casey.id, { query: "gengar", note: SECRET });
    startHunt(casey.id, show.id, { name: "Casey", wants: [w.id] }, at);
    const { code } = getHunt(casey.id, show.id, at)!;
    const list = sendAlong(casey.id, show.id, [w.id], at), sent = getAlong(casey.id, show.id, at).sent.find((l) => l.id === list)!.code!;
    const seen: unknown[] = [peekHunt(sam.id, show.id, code!, at), peekAlong(sam.id, show.id, sent, at)];
    joinHunt(sam.id, show.id, code!, { name: "Sam", wants: [] }, at);
    carryAlong(sam.id, show.id, sent, at);
    seen.push(getHunt(sam.id, show.id, at), getAlong(sam.id, show.id, at), getWalk(sam.id, show.id, at), listNotifications(sam.id));
    requestReservation(casey.id, id.Gengar);
    seen.push(caseDemand(vault.id, show.id, at), listNotifications(vault.id), getCase(getRegistration(vault.id, show.id)!.id), getWalk(vault.id, show.id, at));
    expect(JSON.stringify(seen)).toContain("engar");
    expect(JSON.stringify(seen)).not.toContain(SECRET);
  });
});

describe("a note on a set", () => {
  it("is with the set and said at the stop of a card saved for it", () => {
    const set = addMissingList(casey.id, { name: "Evolving Skies", numbers: "4, 17", note: "for Zebulon" });
    expect(listMySets(casey.id).chasing[0].note).toBe("for Zebulon");
    expect(getBinder(casey.id, set.id).set.note).toBe("for Zebulon");
    addToWalk(casey.id, id.Umbreon);
    expect(asks(casey).join()).toMatch(/Fills 4 in your Evolving Skies\. Your note: for Zebulon\./);
    updateSet(casey.id, set.id, { checklist: "4, 18" });
    expect(getBinder(casey.id, set.id).set.note).toBe("for Zebulon");
    updateSet(casey.id, set.id, { note: "" });
    expect(getBinder(casey.id, set.id).set.note).toBeUndefined();
    stopSet(casey.id, set.id);
    addMissingList(casey.id, { name: "Evolving Skies", numbers: "9", note: "again" });
    expect(listMySets(casey.id).chasing[0].note).toBe("again");
  });
  it("reaches no friend who looks for its numbers", () => {
    const set = addMissingList(casey.id, { name: "Evolving Skies", numbers: "4, 17", note: SECRET });
    startHunt(casey.id, show.id, { name: "Casey", wants: [], sets: { [set.id]: ["4", "17"] } }, at);
    joinHunt(sam.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Sam", wants: [] }, at);
    const seen = JSON.stringify([getHunt(sam.id, show.id, at), getWalk(sam.id, show.id, at)]);
    expect(seen).toContain("Evolving Skies");
    expect(seen).not.toContain(SECRET);
  });
});

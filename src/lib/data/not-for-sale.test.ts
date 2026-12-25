// A card nobody can have has nothing to keep: no hold, but a look at it and a message.
import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { addCardsToCase, cancelReservation, createShow, getMyOpenReservation, getOrCreateThread, onTrail, getCaseEntry, registerForShow, requestReservation, saveImport } from ".";
import { freshDb, imported, makeUser } from "./testkit";

let show: Show, casey: User, vault: User, card: number;
const intent = (i: string) => getDb().prepare("UPDATE cards SET intent = ?").run(i);
beforeEach(() => {
  freshDb();
  casey = makeUser("Casey"); vault = makeUser("Vault");
  show = createShow(makeUser("Org").id, { name: "Expo", starts_on: "2030-01-10" });
  registerForShow(vault.id, show.id, "A05");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", [imported({ name: "Lugia" })]).cardIds, "on_floor");
  card = (getDb().prepare("SELECT id FROM show_cards").get() as { id: number }).id;
});

it("takes no hold on a card that is not for sale, and says what can be done", () => {
  intent("pc");
  expect(() => requestReservation(casey.id, card)).toThrow("not for sale, so it can’t be held. You can still go and see it");
  expect(getMyOpenReservation(casey.id, card)).toBeNull();
  expect(onTrail(getCaseEntry(card)!)).toBe(true);
  expect(getOrCreateThread(casey.id, vault.id, { showCardId: card }).id).toBeGreaterThan(0);
});
it("leaves a hold alone that was there before the card was taken off sale", () => {
  intent("for_sale");
  const { id } = requestReservation(casey.id, card);
  intent("pc");
  expect(requestReservation(casey.id, card, "At two").id).toBe(id);
  cancelReservation(casey.id, id);
  expect(() => requestReservation(casey.id, card)).toThrow(/not for sale/);
});

// "Held for you" in the lists: only for whoever asked, only while it is so.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it } from "vitest";
import { CardRow, CardTile } from "@/components/CardTile";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import * as D from ".";
import { freshDb, makeUser } from "./testkit";

let omar: User, vault: User, card: number;
beforeEach(() => {
  freshDb();
  vault = makeUser("Vault"); omar = makeUser("Omar");
  const show = D.createShow(vault.id, { name: "Hall", starts_on: showToday(null) }).id;
  D.registerForShow(vault.id, show, "A1");
  const id = D.createCard(vault.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", intent: "for_sale" }).id;
  D.addCardsToCase(vault.id, show, [id]);
  card = (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
});
/** The card as the lists show it to somebody (null: signed out). */
const seen = (who: number | null) => [CardTile, CardRow].map((C) => {
  const e = D.getCaseEntry(card)!, html = renderToStaticMarkup(createElement(C, { card: e, status: e.status, mine: D.myHolds(who).get(card) }));
  return { grey: html.includes("grayscale"), says: ["Held for you", "On hold", "You asked, no answer yet"].filter((w) => html.includes(w)) };
});
const both = (grey: boolean, ...says: string[]) => [{ grey, says }, { grey, says }];

it("says who it is held for to that person alone, and not a word after they cancel", () => {
  const h = D.requestReservation(omar.id, card);
  expect(seen(omar.id)).toEqual(both(false, "You asked, no answer yet"));
  D.confirmReservation(vault.id, h.id);
  const other = makeUser("Eve");
  expect(seen(omar.id)).toEqual(both(false, "Held for you"));
  for (const who of [other.id, vault.id, null]) expect(seen(who)).toEqual(both(true, "On hold"));
  // In line behind it: it is on hold for somebody else, and their own request has no answer.
  D.requestReservation(other.id, card);
  expect(seen(other.id)).toEqual(both(true, "On hold", "You asked, no answer yet"));
  D.cancelReservation(omar.id, h.id);
  expect(D.myHolds(omar.id).size).toBe(0);
  for (const s of seen(omar.id)) expect(s.says).not.toContain("Held for you");
  expect(seen(null)).toEqual(both(false));
});

// A hold counts until the show's own last evening is over, though in Greenwich it is the next day already.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as D from "@/lib/data";
import { freshDb, makeUser } from "./testkit";
import { unavailableCollectionCards } from "./trades";

afterEach(() => { vi.useRealTimers(); });

describe("a card on hold", () => {
  it.each([
    ["on the last evening in Detroit", "2030-01-12T01:30:00Z", true],
    ["the morning after", "2030-01-12T14:00:00Z", false],
  ])("%s", (_, now, held) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-11T15:00:00Z") });
    freshDb();
    const vendor = makeUser("Vintage Vault"), fan = makeUser("Casey");
    const show = D.createShow(vendor.id, { name: "Motor City", starts_on: "2030-01-10", ends_on: "2030-01-11", timezone: "America/Detroit" });
    const reg = D.registerForShow(vendor.id, show.id, "A12"), card = D.createCard(vendor.id, { name: "Lugia", intent: "for_trade" });
    D.addCardsToCase(vendor.id, show.id, [card.id]);
    const hold = D.requestReservation(fan.id, D.getCase(reg.id)[0].show_card_id, "");
    D.confirmReservation(vendor.id, hold.id);
    vi.setSystemTime(new Date(now));
    expect(unavailableCollectionCards([card.id]).has(card.id)).toBe(held);
  });
});

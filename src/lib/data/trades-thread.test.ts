// Starting a trade from a conversation: whoever wrote first, you may ask for what the other person lets you see.
import { beforeEach, describe, expect, it } from "vitest";
import type { Show, User } from "@/lib/types";
import {
  NotAllowedError, NotFoundError, ValidationError, acceptTrade, addCardsToCase, canProposeIn, createShow, createWant, draftTradeForThread, endTable, getCase, getOrCreateThread, getRegistration,
  proposeTrade, registerForShow, saveImport, sendMessage, showTable, todayIso,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let casey: User, vault: User, pulls: User, show: Show;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const card = (who: User, name: string) => saveImport(who.id, "collectr", [imported({ name, intent: "sale_or_trade" })]).cardIds[0];
function inCase(v: User, name: string): number {
  const id = card(v, name);
  addCardsToCase(v.id, show.id, [id]);
  return getCase(getRegistration(v.id, show.id)!.id).find((e) => e.id === id)!.show_card_id;
}

beforeEach(() => {
  freshDb();
  [casey, vault, pulls] = ["Casey", "Vintage Vault", "Paldea Pulls"].map(makeUser);
  show = createShow(vault.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(vault.id, show.id, "A12");
  registerForShow(pulls.id, show.id, "B07");
});

describe("two vendors", () => {
  it("can each ask for cards from the other's case, whoever wrote first", () => {
    const lugia = inCase(vault, "Lugia");
    const mew = inCase(pulls, "Mew");
    const thread = getOrCreateThread(vault.id, pulls.id, { showId: show.id });
    sendMessage(vault.id, thread.id, "hi");
    expect([canProposeIn(vault.id, thread), canProposeIn(pulls.id, thread)]).toEqual([true, true]);
    const d = draftTradeForThread(pulls.id, thread.id);
    expect(d).toMatchObject({ i_am_vendor: false, vendor_id: vault.id, other_name: "Vintage Vault", booth: "A12" });
    expect(d.get.map((o) => o.id)).toEqual([lugia]);
    const mewCard = getCase(getRegistration(pulls.id, show.id)!.id)[0].id;
    const t = proposeTrade(pulls.id, { threadId: thread.id, attendeeCards: [mewCard], vendorCards: [lugia] });
    expect(t).toMatchObject({ thread_id: thread.id, attendee_id: pulls.id, vendor_id: vault.id });
    expect([canProposeIn(vault.id, thread), canProposeIn(pulls.id, thread)]).toEqual([false, false]);
    expect(acceptTrade(vault.id, t.id).status).toBe("accepted");
    expect(mew).toBeGreaterThan(0);
  });
});

describe("a vendor and a visitor", () => {
  it("the vendor can start one only while they are being shown cards, and only with those", () => {
    const lugia = inCase(vault, "Lugia");
    const [jolteon, secret] = [card(casey, "Jolteon"), card(casey, "Secret Mew")];
    const thread = getOrCreateThread(casey.id, vault.id, { showCardId: lugia });
    expect([canProposeIn(casey.id, thread), canProposeIn(vault.id, thread)]).toEqual([true, false]);
    expect(() => draftTradeForThread(vault.id, thread.id)).toThrow(/private until they show you/);
    const ask = { threadId: thread.id, asVendor: true, attendeeCards: [jolteon], vendorCards: [lugia] };
    expect(() => proposeTrade(vault.id, ask)).toThrow(/no longer showing/);
    // Without saying which side they are on they would be asking for a visitor's private cards as if from a case.
    expect(() => proposeTrade(vault.id, { ...ask, asVendor: false })).toThrow();

    createWant(vault.id, { query: "jolteon" });
    const table = showTable(casey.id, getRegistration(vault.id, show.id)!.id, { booth: [], bag: [jolteon] });
    expect(canProposeIn(vault.id, thread)).toBe(true);
    const d = draftTradeForThread(vault.id, thread.id);
    expect(d).toMatchObject({ i_am_vendor: true, other_name: "Casey", selected_give: [lugia], selected_get: [] });
    expect(d.get.map((o) => o.name)).toEqual(["Jolteon"]);
    expect(() => proposeTrade(vault.id, { ...ask, attendeeCards: [secret] })).toThrow(NotAllowedError);
    const t = proposeTrade(vault.id, ask);
    expect(t).toMatchObject({ thread_id: thread.id, attendee_id: casey.id, vendor_id: vault.id, i_am_vendor: true });
    endTable(casey.id, table);
    expect(() => proposeTrade(vault.id, ask)).toThrow(ValidationError);
  });

  it("nobody else can, and a visitor cannot pose as the vendor", () => {
    const lugia = inCase(vault, "Lugia");
    const jolteon = card(casey, "Jolteon");
    const thread = getOrCreateThread(casey.id, vault.id, { showCardId: lugia });
    for (const asVendor of [true, false]) {
      expect(() => proposeTrade(pulls.id, { threadId: thread.id, asVendor, attendeeCards: [jolteon], vendorCards: [lugia] })).toThrow(NotFoundError);
    }
    expect(() => proposeTrade(casey.id, { threadId: thread.id, asVendor: true, attendeeCards: [jolteon], vendorCards: [lugia] })).toThrow(ValidationError);
    expect(canProposeIn(pulls.id, thread)).toBe(false);
  });
});

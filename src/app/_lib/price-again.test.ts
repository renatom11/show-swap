import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => at.me }));
import { MarketQuotes } from "@/components/MarketQuotes";
import { addCardsToCase, cardMarket, createCard, createShow, getCase, registerForShow } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { setPricingFetch } from "@/lib/pricing";
import { fakeNetwork } from "@/lib/pricing/testkit";
import { refreshMarketValues } from "../cards/actions";
import { tryPriceAgain } from "./price-again";

const form = new FormData();
let up = false;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  freshDb(); up = false;
  fakeNetwork({ override: () => (up ? undefined : new Response("", { status: 503 })) });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { setPricingFetch(null); vi.useRealTimers(); vi.restoreAllMocks(); });

it("a card says that a price site has not answered, and asks again on a tap, for whoever may open it", async () => {
  const zoe = makeUser("Zoe"), show = createShow(zoe.id, { name: "Hall", starts_on: new Date().toISOString().slice(0, 10) }), reg = registerForShow(zoe.id, show.id, "A1");
  const card = createCard(zoe.id, { name: "Nobody Knows", category: "Pokemon", set_name: "Surging Sparks", card_number: "239/191", condition: "NM" });
  addCardsToCase(zoe.id, show.id, [card.id]);
  const entry = getCase(reg.id)[0].show_card_id, page = () => { const m = cardMarket(card); return renderToStaticMarkup(createElement(MarketQuotes, { ...m, now: "", again: "TRY", fold: true })); };
  at.me = zoe;
  expect((await refreshMarketValues()).message).toBe("No answer from the price sites about 1 card. Wait a minute and tap again.");
  expect(page()).toContain("TCGplayer has not answered yet.");
  expect(page()).toContain("TRY");
  expect(page()).not.toContain("None of the sources");
  // Somebody without an account, at the card in the case. Not with the number of a card that is only in a collection.
  at.me = null;
  expect((await tryPriceAgain(card.id, 0, {}, form)).error).toBe("We could not find this card.");
  vi.setSystemTime(Date.now() + 61_000);
  expect((await tryPriceAgain(0, entry, {}, form)).error).toMatch(/^Still no answer/);
  up = true;
  vi.setSystemTime(Date.now() + 20 * 60_000);
  expect(await tryPriceAgain(0, entry, {}, form)).toEqual({ said: "They have no price for this card" });
  expect(page()).toContain("None of the sources has a figure");
  expect(page()).not.toContain("TRY");
});

// Into a trade with nothing in My cards, and out of one with a tap that may be a slip.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/trades", useSearchParams: () => new URLSearchParams(), redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), requireUser: async () => at.me }));
vi.mock("@/app/_lib/prices", () => ({ refreshPricesLater: () => {} }));
import { acceptTrade, addCardsToCase, completeTrade, createCard, createShow, getCard, getTrade, listMyCards, proposeTrade, registerForShow, saySwapped, withdrawTrade } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import { addTradeCard } from "./actions";
import { TradeCard } from "./_components/TradeCard";
import NewTradePage from "./new/page";

let vault: User, linh: User, show: number, theirs: number;
beforeEach(() => {
  freshDb();
  [vault, linh] = ["Vault", "Linh"].map((n) => makeUser(n));
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id;
  registerForShow(vault.id, show, "C03");
  addCardsToCase(vault.id, show, [createCard(vault.id, { name: "Mewtwo GX", category: "Pokemon", intent: "for_trade" }).id]);
  theirs = (getDb().prepare("SELECT id FROM show_cards").get() as { id: number }).id;
  at.me = linh;
});
const words = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const page = async () => renderToStaticMarkup(await NewTradePage({ params: Promise.resolve({}), searchParams: Promise.resolve({ card: String(theirs) }) } as never));
const add = (text: string) => { const f = new FormData(); f.set("card", text); f.set("show", String(show)); return addTradeCard({}, f); };
const card = (me: User, id: number) => words(renderToStaticMarkup(createElement(TradeCard, { trade: getTrade(me.id, id), me: me.id, values: {} })));

it("takes a card in one line where the trade is, and it can be given at once", async () => {
  const empty = await page();
  expect(words(empty)).toContain("Which card do you want to give? Its name is enough. It goes into My cards, which only you can see. Add this card");
  expect(empty).not.toContain("/cards/new");
  expect((await add("  ")).error).toMatch(/name of your card/);
  expect((await add("Pikachu $5")).error).toMatch(/Leave out the price/);
  expect(listMyCards(linh.id)).toEqual([]);
  const { card: id, error } = await add("Pikachu PSA 9");
  expect(error).toBeUndefined();
  expect(getCard(id!)).toMatchObject({ owner_id: linh.id, name: "Pikachu", grader: "PSA", grade: "9", intent: "for_trade" });
  expect(words(await page())).toContain("Pick from your collection Add a card that is not there yet");
  expect(proposeTrade(linh.id, { attendeeCards: [id!], vendorCards: [theirs], note: "" }).give.map((c) => c.name)).toEqual(["Pikachu"]);
});
it("does not offer the line to a vendor who picks from their case", async () => {
  at.me = vault;
  const mine = createCard(linh.id, { name: "Pikachu", intent: "for_trade" }).id, t = proposeTrade(linh.id, { attendeeCards: [mine], vendorCards: [theirs], note: "" });
  const html = words(renderToStaticMarkup(await NewTradePage({ params: Promise.resolve({}), searchParams: Promise.resolve({ counter: String(t.id) }) } as never)));
  expect(html).not.toMatch(/Which card do you want|not there yet/);
});
it("says in easy words how to take a trade back, and what became of it", () => {
  const mine = createCard(linh.id, { name: "Pikachu", intent: "for_trade" }).id, t = proposeTrade(linh.id, { attendeeCards: [mine], vendorCards: [theirs], note: "" });
  expect(card(linh, t.id)).toContain("Take this back");
  expect(card(linh, t.id)).not.toMatch(/withdraw/i);
  withdrawTrade(linh.id, t.id);
  expect(card(linh, t.id)).toContain("Taken back You took this back.");
  expect(card(vault, t.id)).toContain("Taken back Linh took this back.");
});
it("keeps “Stop this trade” for both, beside “Trade done” for the vendor", () => {
  const mine = createCard(linh.id, { name: "Pikachu", intent: "for_trade" }).id, t = proposeTrade(linh.id, { attendeeCards: [mine], vendorCards: [theirs], note: "" });
  acceptTrade(vault.id, t.id);
  expect(card(vault, t.id)).toMatch(/ Trade done Stop this trade /);
  expect(card(linh, t.id)).toMatch(/ We swapped the cards Stop this trade /);
  // The visitor said it first: one question to the vendor, one way back for the visitor.
  saySwapped(linh.id, t.id, true);
  expect(card(linh, t.id)).toMatch(/^You say you swapped Vault has not answered yet\..* Now ask Vault to tap “Yes, we swapped” on their own phone, while you stand together\. Take that back /);
  expect(card(vault, t.id)).toMatch(/^Linh says you swapped the cards Is that right\?.* Your card stays on hold until you say yes\. Yes, we swapped No, we did not swap /);
  // The vendor says yes to that, and the question is over. In the next trade the vendor is first, and asks the visitor.
  completeTrade(vault.id, t.id);
  for (const u of [linh, vault]) expect(card(u, t.id)).not.toContain("Now ask");
  getDb().prepare("UPDATE trades SET says = '' WHERE id = ?").run(t.id);
  expect(card(vault, t.id)).toContain("Now ask Linh to tap “Yes, we swapped” on their own phone, while you stand together.");
  expect(card(linh, t.id)).not.toContain("Now ask");
});

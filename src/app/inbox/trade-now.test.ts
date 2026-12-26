// How the trade of a conversation stands is read at the top of it, and an older hold that was refused is not taken for it. Both people, and the pages that say what is promised.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const at = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/inbox", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), requireUser: async () => at.me, getCurrentUser: async () => at.me }));
vi.mock("@/app/_lib/prices", () => ({ refreshPricesLater: () => {} }));
import {
  acceptTrade, addCardsToCase, addToSell, cancelTrade, completeTrade, createCard, createShow, declineReservation, declineTrade, getShow, getTrade, proposeTrade, registerForShow, requestReservation, tradeHappened, tradeStands,
} from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import SellPage from "../shows/[slug]/sell/page";
import ThreadPage from "./[threadId]/page";

let vault: User, omar: User, show: number, theirs: number, mine: number, thread: number, tick: number;
const later = () => vi.setSystemTime(tick += 60_000);
const offer = () => { later(); const t = proposeTrade(omar.id, { attendeeCards: [mine], vendorCards: [theirs], note: "" }); thread = t.thread_id; return t.id; };
beforeEach(() => {
  tick = Date.parse(`${showToday(null)}T17:00:00Z`);
  vi.useFakeTimers({ now: tick, toFake: ["Date"] });
  freshDb();
  [vault, omar] = ["Vault", "Omar"].map((n) => makeUser(n));
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id;
  registerForShow(vault.id, show, "C03");
  const card = (u: User, name: string) => createCard(u.id, { name, category: "Basketball", set_name: "Prizm", intent: "for_trade" }).id;
  addCardsToCase(vault.id, show, [card(vault, "Alex Sarr")]);
  theirs = (getDb().prepare("SELECT id FROM show_cards").get() as { id: number }).id;
  mine = card(omar, "Cade");
  return () => { vi.useRealTimers(); };
});
const page = async (me: User) => { at.me = me; return renderToStaticMarkup(await ThreadPage({ params: Promise.resolve({ threadId: String(thread) }), searchParams: Promise.resolve({}) } as never)).replace(/<!-- -->/g, ""); };
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** What stays in sight at the top. */
const top = async (me: User) => words((await page(me)).split("</header>")[0]);

it("says the trade's own state at the top for both, and no old answer to a hold", async () => {
  const hold = requestReservation(omar.id, theirs).id;
  later(); declineReservation(vault.id, hold);
  const t = offer();
  expect(await top(omar)).toMatch(/Waiting for an answer Your trade$/);
  expect(await top(vault)).toMatch(/Needs your answer Your trade$/);
  for (const u of [omar, vault]) expect(await top(u)).not.toMatch(/Declined|Hold\b/);
  later(); acceptTrade(vault.id, t);
  for (const u of [omar, vault]) expect(await top(u)).toMatch(/Agreed: meet at booth C03 Your trade$/);
  later(); completeTrade(vault.id, t);
  // Nothing is over before they have said so too.
  expect(await top(omar)).toMatch(/Needs your answer Your trade$/);
  expect(await top(omar)).not.toMatch(/Completed/);
});
it("names a hold that stands beside an unanswered trade, and one asked for after the trade was refused", async () => {
  requestReservation(omar.id, theirs);
  const t = offer();
  expect(await top(omar)).toMatch(/Waiting for an answer Your trade Waiting for an answer Hold$/);
  later(); declineTrade(vault.id, t);
  expect(await top(omar)).toMatch(/Declined Your trade Waiting for an answer Hold$/);
  later(); getDb().prepare("UPDATE reservations SET status = 'cancelled'").run();
  requestReservation(omar.id, theirs);
  expect(await top(omar)).toMatch(/Waiting for an answer Hold$/);
  expect(await top(omar)).not.toContain("Your trade");
});
it("asks whether the trade took place before it offers to add the card", async () => {
  const t = offer(); acceptTrade(vault.id, t); completeTrade(vault.id, t);
  const before = words(await page(omar));
  expect(before).toContain("Did you swap the cards, as Vault says? What you gave stays yours in My cards until you say yes. Yes, we swapped No, we did not swap");
  expect(before).not.toMatch(/Add Alex Sarr|Completed/);
  const wait = words(await page(vault));
  expect(wait).toContain("You can add Cade to My cards once Omar has said so too.");
  expect(wait).not.toContain("Add Cade to my cards");
  tradeHappened(omar.id, t, true);
  expect(words(await page(omar))).toContain("Add Alex Sarr to my cards");
  expect(getTrade(vault.id, t).unsaid).toBe(false);
});
it("offers the vendor an answer, once, and no card, after “No, we did not swap”", async () => {
  const t = offer(); acceptTrade(vault.id, t); completeTrade(vault.id, t); tradeHappened(omar.id, t, false);
  expect(words(await page(vault))).toContain("We did swap");
  expect(words(await page(vault))).not.toContain("Add Cade");
  expect(words(await page(omar))).toContain("We did swap after all");
  tradeStands(vault.id, t);
  const after = words(await page(vault));
  expect(after).toContain("You answered: you did swap. ShowSwap counts no trade as long as you do not agree.");
  expect(words(await page(omar))).toContain("Vault answered: you did swap.");
  expect(await page(vault)).not.toMatch(/value="stands"/);
});
it("names what is promised on the page for selling, also when nothing else is on the list", async () => {
  const sell = async (add = "") => { at.me = omar; return words(renderToStaticMarkup(await SellPage({ params: Promise.resolve({ slug: getShow(show)!.slug }), searchParams: Promise.resolve({ add }) })).replace(/<!-- -->/g, "")); };
  addToSell(omar.id, show, [mine]);
  const t = offer(); acceptTrade(vault.id, t);
  expect(await sell()).toContain("Promised in a trade, so not on your round: Cade. If the trade is stopped, it is back here.");
  expect(await sell("1")).not.toContain("I marked for sale or trade");
  cancelTrade(omar.id, t);
  expect(await sell()).not.toContain("Promised");
});

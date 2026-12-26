// Judge 9, C5: a lot is found at its vendor and on its cards, one's own under Holds; what ShowSwap thinks somebody likes stands at the end of the warm-up. Old addresses lead on.
import { type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown, cookie: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (asks.cookie ? { value: asks.cookie } : undefined), set: () => {}, delete: () => { asks.cookie = ""; } }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import AccountPage from "@/app/account/page";
import HoldsPage from "@/app/reservations/page";
import ShowPage from "@/app/shows/[slug]/page";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import KidsPage from "@/app/shows/[slug]/kids/page";
import LotsPage from "@/app/shows/[slug]/lots/page";
import VendorPage from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import WarmUpPage from "@/app/shows/[slug]/warm-up/page";
import { forgetTasteAction } from "@/app/shows/[slug]/warm-up/actions";
import TastePage from "@/app/taste/page";
import { addCardsToCase, answerSplit, createCard, createShow, createWant, getCase, getLotPage, getRegistration, getTaste, holdLot, makeLot, mySplits, registerForShow, saveRound, seekSplit, setKidsLine } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

const NAMES = ["Alakazam", "Blastoise", "Chansey", "Dratini", "Electabuzz", "Flareon", "Gyarados", "Hitmonchan", "Jigglypuff", "Kabuto", "Lapras", "Magmar", "Nidoking", "Onix"];
let vendor: User, casey: User, sam: User, show: Show, cards: number[], lot: number, at: number;
const TODAY = new Date().toISOString().slice(0, 10), AHEAD = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
async function html(page: unknown, who: User | null, params: Record<string, string> = {}, query: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) });
  const stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");

beforeEach(() => {
  freshDb();
  asks.cookie = "";
  [vendor, casey, sam] = ["Vic", "Casey", "Sam"].map((x) => makeUser(x));
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: TODAY, ends_on: AHEAD, timezone: "UTC" });
  registerForShow(vendor.id, show.id, "A12");
  addCardsToCase(vendor.id, show.id, NAMES.map((name) => createCard(vendor.id, { name, intent: "for_sale" }).id));
  at = getRegistration(vendor.id, show.id)!.id;
  cards = NAMES.map((name) => getCase(at).find((e) => e.name === name)!.show_card_id);
  lot = 0;
});
const makeIt = () => { lot = makeLot(vendor.id, show.id, { name: "First four", showCardIds: cards.slice(0, 4) }); };

it("the list of lots leads to the show, which has no line for it", async () => {
  makeIt();
  await expect(html(LotsPage, null)).rejects.toThrow(`sent to /shows/${show.slug}`);
  const page = await html(ShowPage, casey);
  expect(text(page)).not.toContain("Share a lot");
  expect(page).not.toContain(`/shows/${show.slug}/lots"`);
});
it("a lot stands at the vendor and on each of its cards", async () => {
  makeIt();
  const href = `/shows/${show.slug}/lots/${lot}`, vendorPage = await html(VendorPage, null, { showVendorId: String(at) });
  expect(vendorPage).toContain(`href="${href}"`);
  expect(text(vendorPage)).toContain("One lot, sold together");
  for (const id of cards.slice(0, 4)) { const page = await html(CardPage, null, { showCardId: String(id) }); expect(page).toContain(`href="${href}"`); expect(text(page)).toContain("In a lot of 4"); }
  expect(await html(CardPage, null, { showCardId: String(cards[5]) })).not.toContain(href);
});
it("one's own lot stands under Holds, from looking for others until it is held, and at nobody else's", async () => {
  const href = () => `/shows/${show.slug}/lots/${lot}`, holds = (u: User) => html(HoldsPage, u);
  makeIt();
  expect(await holds(casey)).not.toContain(href());
  seekSplit(casey.id, lot, [getLotPage(casey.id, show.id, lot)!.lot.cards[0].id]);
  expect(text(await holds(casey))).toContain("First four ShowSwap is looking for somebody for the rest. Big Show.");
  // Two people who want all of it between them.
  freshDb();
  [vendor, casey, sam] = ["Vic", "Casey", "Sam"].map((x) => makeUser(x));
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: TODAY, ends_on: AHEAD, timezone: "UTC" });
  registerForShow(vendor.id, show.id, "A12");
  addCardsToCase(vendor.id, show.id, NAMES.slice(0, 4).map((name) => createCard(vendor.id, { name, intent: "for_sale" }).id));
  cards = getCase(getRegistration(vendor.id, show.id)!.id).map((e) => e.show_card_id);
  for (const [u, names] of [[casey, NAMES.slice(0, 2)], [sam, NAMES.slice(2, 4)]] as const) for (const query of names) createWant(u.id, { query, show_id: show.id });
  makeIt();
  const id = getLotPage(casey.id, show.id, lot)!.split!.id;
  expect(text(await holds(casey))).toContain("Want to split this lot? Your answer is missing. Big Show.");
  answerSplit(casey.id, id, true);
  expect(text(await holds(casey))).toContain("You said yes. Waiting for the others. Big Show.");
  answerSplit(sam.id, id, true);
  for (const u of [casey, sam]) { const page = await holds(u); expect(text(page)).toContain("Everybody is in. Next the vendor holds it. Big Show."); expect(page).toContain(`href="${href()}"`); }
  expect(mySplits(vendor.id)).toEqual([]);
  holdLot(vendor.id, id);
  const page = await holds(casey);
  expect(text(page)).toContain("The whole lot is held for you and your group.");
  expect(page.split(`href="${href()}"`)).toHaveLength(2);
  // Until the show's own day is over: at 7 PM in Detroit it is tomorrow in UTC.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-06-02T01:00:00Z") });
  try {
    getDb().prepare("UPDATE shows SET starts_on = '2030-06-01', ends_on = '2030-06-01', timezone = 'America/Detroit' WHERE id = ?").run(show.id);
    expect(mySplits(casey.id)).toHaveLength(1);
    vi.setSystemTime(new Date("2030-06-02T05:00:00Z"));
    expect(mySplits(casey.id)).toEqual([]);
  } finally { vi.useRealTimers(); }
});

const play = (u: User) => saveRound(u.id, show.id, cards.map((id, i) => ({ id, liked: i % 3 === 0 })));
it("what ShowSwap thinks they like is at the end of the warm-up, with what they said and the way to erase it", async () => {
  play(casey);
  const page = await html(WarmUpPage, casey), said = text(page), from = page.indexOf('id="taste"');
  expect(from).toBeGreaterThan(page.lastIndexOf("walk-title"));
  expect(said).toContain("What ShowSwap thinks you like Only you see this. It is kept with your account");
  for (const w of ["Erase it", `What you said (${cards.length})`, "Forget what you said about Alakazam"]) expect(text(page.slice(from))).toContain(w);
  expect(page).toContain('href="#taste"');
  asks.who = casey;
  await forgetTasteAction(cards[0]);
  expect(getTaste(casey.id)).toHaveLength(cards.length - 1);
  await expect(forgetTasteAction(null, show.id)).rejects.toThrow(`sent to /shows/${show.slug}/warm-up?erased=1#top`);
  expect(getTaste(casey.id)).toEqual([]);
  const after = text(await html(WarmUpPage, casey, {}, { erased: "1" }));
  expect(after).toContain("Erased. ShowSwap knows nothing about what you like.");
  expect(after).not.toContain("What ShowSwap thinks you like");
});
it("signed out it is kept on the device, and said so", async () => {
  asks.cookie = cards.map((id, i) => `${id}${i % 3 ? "n" : "y"}`).join(".");
  const page = text(await html(WarmUpPage, null));
  expect(page).toContain("You are not signed in, so it is kept on this device and not by us");
  expect(page).toContain("Erase it");
});
it("its old address leads there, and without a show to ask about it can still be erased", async () => {
  play(casey);
  await expect(html(TastePage, casey)).rejects.toThrow(`sent to /shows/${show.slug}/warm-up#taste`);
  const account = await html(AccountPage, casey);
  expect(text(account)).not.toContain("thinks you like");
  expect(account).not.toContain('href="/taste"');
  getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-01' WHERE id = ?").run(show.id);
  const page = text(await html(TastePage, casey));
  for (const w of ["What ShowSwap thinks you like", "Erase it", "What you said (14)"]) expect(page).toContain(w);
  await expect(html(TastePage, sam)).rejects.toThrow("sent to /shows");
});
it("both old addresses for a child still open", async () => {
  expect(text(await html(KidsPage, null))).toContain("Kids’ hunt");
  expect(text(await html(KidsPage, null, {}, { tables: "1" }))).toContain("Tables glad to see kids");
  setKidsLine(vendor.id, at, "Kids are welcome, ask me anything");
  const page = await html(ShowPage, null);
  expect(page.match(/href="[^"]*\/kids[^"]*"/g)).toEqual([`href="/shows/${show.slug}/kids?tables=1"`]);
  expect(text(page)).toContain("For a child 1 table where a beginner is welcome, and which of them trade");
});

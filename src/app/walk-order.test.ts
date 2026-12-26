// "Change the order": the link on My walk, and the page behind it with the figure of each card. On the walk itself there is none.
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, prefetch: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("not found"); }, redirect: (to: string) => { throw new Error(`to ${to}`); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "x" }), cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {}, getAll: () => [], has: () => false }) }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import { walkOrderAction } from "@/app/shows/[slug]/walk/actions";
import OrderPage from "@/app/shows/[slug]/walk/order/page";
import WalkPage from "@/app/shows/[slug]/walk/page";
import { addCardsToCase, addToWalk, createShow, getCase, getWalk, registerForShow, saveImport, todayIso } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

let fan: User, show: Show, cards: number[];
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:”])/g, "$1");
const at = () => ({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) });
/** With the parts that a page waits for. */
const whole = async (node: Parameters<typeof renderToReadableStream>[0]) => { const s = await renderToReadableStream(node); await s.allReady; return (await new Response(s).text()).replace(/<!--.*?-->/g, ""); };
const order = async () => whole(await OrderPage(at())), walk = async () => whole(await WalkPage(at()));
beforeEach(() => {
  freshDb();
  fan = makeUser("Reggie");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  cards = [["Vault", "1", "Mew", 29500], ["Pulls", "2", "Lugia", 0], ["Hoops", "3", "Cade", 4300]].map(([who, booth, name, cents]) => {
    const u = makeUser(String(who)), reg = registerForShow(u.id, show.id, String(booth)).id;
    addCardsToCase(u.id, show.id, saveImport(u.id, "generic", [imported({ name: String(name), ...(cents ? { market_cents: Number(cents) } : {}) })]).cardIds);
    getDb().prepare("UPDATE cards SET source = 'collectr' WHERE owner_id = ?").run(u.id);
    return getCase(reg)[0].show_card_id;
  });
  for (const c of cards) addToWalk(fan.id, c);
  asks.who = fan;
});

it("is one link above “After that”, and the walk has no figure", async () => {
  const page = await walk();
  expect(page).toMatch(new RegExp(`href="/shows/${show.slug}/walk/order"[^>]*>Change the order</a></p><h2 id="later-title"`));
  expect(text(page)).not.toMatch(/\$\d|No market value/);
});
it("has each card's figure and who says it, the same as on the card's page, and no sum", async () => {
  const words = text(await order());
  expect(words).toContain("$295 Value in the vendor’s own file");
  expect(words).toContain("$43 Value in the vendor’s own file");
  expect(words).toContain("Lugia No market value yet");
  expect(words.match(/\$[\d,.]+/g)).toHaveLength(2);
  const card = text(await whole(await CardPage({ params: Promise.resolve({ slug: show.slug, showCardId: String(cards[0]) }), searchParams: Promise.resolve({}) } as never)));
  expect(card).toContain("Value in the vendor’s own file $295");
});
it("goes there first with one tap, and back with another", async () => {
  expect(text(await order())).not.toContain("Back to the shortest way");
  const last = getWalk(fan.id, show.id).stops[2], before = getWalk(fan.id, show.id).stops.map((s) => s.booth);
  expect(await walkOrderAction(show.id, last.id, {}, new FormData())).toEqual({ said: "You go there first now.", at: "order-title" });
  expect(getWalk(fan.id, show.id).stops[0].booth).toBe(last.booth);
  const words = text(await order());
  expect(words).toContain("Back to the shortest way");
  expect(words).toContain("You go here first.");
  expect(words.match(/Go here first/g)).toHaveLength(2);
  expect(text(await walk())).not.toMatch(/\$\d/);
  await walkOrderAction(show.id, null, {}, new FormData());
  expect(getWalk(fan.id, show.id).stops.map((s) => s.booth)).toEqual(before);
});
it("has nothing to change with one stop", async () => {
  asks.who = makeUser("Nobody");
  await expect(order()).rejects.toThrow(`to /shows/${show.slug}/walk`);
});

// The page of a card that its vendor took out of the case: what it says meanwhile, and that it is that card's page again afterwards.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, unstable_rethrow: () => {},
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import CardPage, { generateMetadata } from "@/app/shows/[slug]/cards/[showCardId]/page";
import { backIntoCaseAction, removeFromCaseAction } from "@/app/my-shows/actions";
import { addCardsToCase, createShow, deleteCard, getCase, registerForShow, saveImport, setStatus } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";

let zoe: User, dana: User, show: Show, ids: number[], cards: number[];
const props = (id: number) => ({ params: Promise.resolve({ slug: show.slug, showCardId: String(id) }), searchParams: Promise.resolve({}) });
const open = (id: number) => (CardPage as unknown as (p: unknown) => Promise<ReactNode>)(props(id));
const says = async (id: number) => renderToStaticMarkup(await open(id)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const title = async (id: number) => ((await (generateMetadata as unknown as (p: unknown) => Promise<{ title: string }>)(props(id))).title);

beforeEach(() => {
  freshDb();
  zoe = makeUser("Zoe Cards"); dana = makeUser("Dana");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) });
  const reg = registerForShow(zoe.id, show.id, "A1").id;
  cards = saveImport(zoe.id, "generic", ["Squirtle", "Mew", "Abra"].map((name) => imported({ name }))).cardIds;
  addCardsToCase(zoe.id, show.id, cards);
  ids = cards.map((c) => getCase(reg).find((e) => e.id === c)!.show_card_id);
});

it("says that it is out right now, not which card it was, and is its page again after Undo", async () => {
  asks.who = zoe;
  expect(await removeFromCaseAction([ids[0]])).toMatchObject({ ok: true });
  expect(await says(ids[0])).toContain("You took this card out of your case");
  asks.who = dana;
  const out = await says(ids[0]);
  expect(out).toContain("This card is not in Zoe Cards’s case right now");
  expect(out).toContain("See Zoe Cards’s case");
  expect(out).not.toMatch(/Squirtle|find that show/);
  expect(await title(ids[0])).toBe("Not in the case right now");
  asks.who = null;
  expect(await backIntoCaseAction(show.id, [cards[0]])).toMatchObject({ ok: false });
  asks.who = dana;
  expect(await backIntoCaseAction(show.id, [cards[0]])).toMatchObject({ ok: false });
  asks.who = zoe;
  expect(await backIntoCaseAction(show.id, [cards[0]])).toEqual({ ok: true, message: "It is back in your case." });
  expect(await title(ids[0])).toMatch(/^Squirtle.* at Hall$/);
  expect(await backIntoCaseAction(show.id, [cards[0]])).toMatchObject({ ok: false, message: expect.stringMatching(/in your case already/) });
});

it("a group: what was sold stays, the rest comes back", async () => {
  asks.who = zoe;
  setStatus(zoe.id, ids[2], "sold");
  expect(await removeFromCaseAction(ids)).toMatchObject({ ok: true, message: expect.stringMatching(/^Took 2 cards/) });
  expect(await backIntoCaseAction(show.id, cards.slice(0, 2))).toEqual({ ok: true, message: "2 cards are back in your case." });
  for (const id of ids) expect(await title(id)).toMatch(/ at Hall$/);
});

it("a card that was deleted, or never was, is not there to come back", async () => {
  deleteCard(zoe.id, cards[0]);
  asks.who = dana;
  for (const id of [ids[0], 99999]) { await expect(open(id)).rejects.toThrow("not found"); expect(await title(id)).toBe("Card not found"); }
});

// Kit, 8th visit: a card on hold at a table that is done for today. The page of holds, the card and the walk say when it is back, and send nobody there.
import { type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import HoldsPage from "@/app/reservations/page";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import WalkPage from "@/app/shows/[slug]/walk/page";
import { addCardsToCase, confirmReservation, createCard, createShow, declineReservation, markNotHere, getCase, getRegistration, registerForShow, requestReservation, saveShowMap, setShowHours, tapAway } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { EMPTY_MAP } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";

let org: User, pam: User, casey: User, show: Show, held: number, asked: number, holds: number[];
type Page = (p: unknown) => Promise<ReactNode>;
async function draw(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
}
const holdsPage = async () => draw(await (HoldsPage as Page)({ searchParams: Promise.resolve({}) }));
const cardPage = async (id: number) => draw(await (CardPage as Page)({ params: Promise.resolve({ slug: show.slug, showCardId: String(id) }), searchParams: Promise.resolve({}) }));
const walkPage = async () => draw(await (WalkPage as Page)({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) }));
const done = () => tapAway(pam.id, show.id, { op: "done", line: "", tap: "d1", ageMs: 0 });
const BACK = "Gone for today. Back Saturday, 10 AM", THERE = /Go to booth A4|At the table|at booth A4|Behind the case/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-31T15:00:00-04:00") });
  freshDb();
  [org, pam, casey] = ["Org", "Pam", "Casey"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Big Show", starts_on: "2030-05-31", ends_on: "2030-06-01", timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 600, closes: 1080 }, { opens: 600, closes: 1080 }]);
  saveShowMap(org.id, show.id, { ...EMPTY_MAP, booths: [{ label: "A4", x: 1, y: 1 }, { label: "A5", x: 4, y: 1 }] });
  registerForShow(pam.id, show.id, "A4");
  addCardsToCase(pam.id, show.id, ["Lugia", "Ho-Oh"].map((name) => createCard(pam.id, { name, intent: "for_sale" }).id));
  const cards = getCase(getRegistration(pam.id, show.id)!.id);
  [held, asked] = ["Lugia", "Ho-Oh"].map((n) => cards.find((c) => c.name === n)!.show_card_id);
  holds = [held, asked].map((c) => requestReservation(casey.id, c).id);
  confirmReservation(pam.id, holds[0]);
  asks.who = casey;
});
afterEach(() => { vi.useRealTimers(); });

it("leads to the table while somebody is there", async () => {
  const page = await holdsPage();
  expect(page).toContain("Go to booth A4. Pam is holding it for you.");
  expect(page).toContain("No answer? Send a message, or ask at booth A4.");
  expect(page).toContain("At the table");
  expect(await cardPage(held)).toContain("Go to booth A4");
  expect(await walkPage()).toContain("Lugia");
});
it("says when it is back on the page of holds, on the card and on the walk", async () => {
  done();
  const page = await holdsPage();
  expect(page).toContain(`On hold for you ${BACK}. It stays on hold for you.`);
  expect(page).toContain(`Not kept for you yet. ${BACK}. No answer? Send a message.`);
  expect(page).not.toMatch(THERE);
  const card = await cardPage(held), other = await cardPage(asked);
  for (const p of [card, other]) { expect(p.match(/.{60}(?:Go to booth|At the table(?!:)|ask at booth|walk up).{40}/g)).toBeNull(); expect(p).toContain(`Booth A4. ${BACK}`); expect(p).not.toMatch(/Go to booth|At the table(?!:)|ask at booth|walk up/); }
  expect(card).toContain(`On hold for you. ${BACK}. It stays on hold for you.`);
  expect(card).toContain("When are you coming? (optional) Saturday");
  expect(card).not.toContain("Today 4 PM");
  const walk = await walkPage();
  expect(walk).toContain(`Pam ${BACK}. What they hold for you stays on hold.`);
  expect(walk).not.toMatch(/Go to booth|At the table/);
  declineReservation(pam.id, holds[1]);
  expect(await cardPage(asked)).not.toMatch(/walk over/);
});
it("says it as well when the organizer has said that nobody is there, and leads there again the next morning", async () => {
  markNotHere(org.id, getRegistration(pam.id, show.id)!.id);
  expect(await holdsPage()).toContain("Nobody is at the table today. It stays on hold for you.");
  vi.setSystemTime(new Date("2030-06-01T10:30:00-04:00"));
  expect(await holdsPage()).toContain("Go to booth A4. Pam is holding it for you.");
});

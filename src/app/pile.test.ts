// The pile at one table: all matching cards to pick from, and one block under Holds for what was asked together.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/reservations", useSearchParams: () => new URLSearchParams(), redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import ReservationsPage from "@/app/reservations/page";
import TablePage from "@/app/shows/[slug]/vendors/[showVendorId]/table/page";
import { addCardsToCase, answerTogether, cancelReservation, confirmReservation, createShow, createWant, getCase, getRegistration, getReservation, pocketMine, registerForShow, requestReservation, requestTogether, saveImport, takeBackWaiting, todayIso } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { heldTogether } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";

let ines: User, vault: User, show: Show, reg: number;
const inCase = (name: string) => {
  const id = saveImport(vault.id, "collectr", [imported({ name, intent: "for_sale", dedupe_key: `${name}-${Math.random()}` })]).cardIds[0];
  addCardsToCase(vault.id, show.id, [id], "on_floor");
  return getCase(reg).find((e) => e.id === id)!.show_card_id;
};
beforeEach(() => {
  freshDb();
  [ines, vault] = ["Ines", "Vintage Vault"].map(makeUser);
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: todayIso(), timezone: "UTC" });
  reg = registerForShow(vault.id, show.id, "A12").id;
  asks.who = ines;
});
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("picking from all matching cards", () => {
  const page = async () => renderToStaticMarkup(await TablePage({ params: Promise.resolve({ slug: show.slug, showVendorId: String(reg) }), searchParams: Promise.resolve({}) }));
  const boxes = (html: string) => (html.match(/<input type="checkbox"[^>]*>/g) ?? []).map((b) => b.includes("checked"));
  it("has ten open and ticked, the others one tap away, and the cheapest first with one more", async () => {
    for (let i = 0; i < 19; i++) inCase(`Gengar ${i}`);
    createWant(ines.id, { query: "gengar" });
    const html = await page();
    expect(boxes(html)).toEqual(Array(10).fill(true));
    expect(plain(html)).toContain("Show 9 more");
    expect(plain(html)).toContain("Cheapest first");
    expect(plain(html)).toContain("Ask them to hold these 10");
  });
  it("ticks no more than may be asked for, and says why before anything is sent", async () => {
    const other = makeUser("Pete"), there = registerForShow(other.id, show.id, "B07").id;
    addCardsToCase(other.id, show.id, saveImport(other.id, "collectr", Array.from({ length: 13 }, (_, i) => imported({ name: `Mew ${i}`, intent: "for_sale", dedupe_key: `mew${i}` }))).cardIds, "on_floor");
    const mews = getCase(there).map((e) => e.show_card_id);
    requestTogether(ines.id, mews.slice(0, 10)); requestTogether(ines.id, mews.slice(10));
    for (let i = 0; i < 6; i++) inCase(`Gengar ${i}`);
    createWant(ines.id, { query: "gengar" });
    // The list to show stands as it was: only asking has a limit, and it waits for fewer ticks.
    const live = await page();
    expect(boxes(live)).toEqual(Array(6).fill(true));
    expect(plain(live)).toContain("13 of your cards wait for an answer at this show, and 15 is the most. Untick 4 to ask.");
    expect(live).not.toContain('value="hold"');
    // Before the day there is only the asking.
    getDb().prepare("UPDATE shows SET starts_on = '2999-01-01', ends_on = '2999-01-02'").run();
    const early = await page();
    expect(boxes(early)).toEqual([true, true, false, false, false, false]);
    // How many are left stands above the cards, and once.
    expect(plain(early)).toMatch(/You can ask for 2 more cards at this show\. 13 are still waiting for an answer\. Your holds .*Gengar 0.*Ask them to hold these 2/);
    expect(plain(early)).not.toContain("15 is the most");
    expect(early).toMatch(/data-sends="hold" data-about="2 cards at Vintage Vault"/);
  });
  it("looks as before with ten or fewer", async () => {
    for (let i = 0; i < 10; i++) inCase(`Gengar ${i}`);
    createWant(ines.id, { query: "gengar" });
    const html = await page();
    expect(boxes(html)).toEqual(Array(10).fill(true));
    expect(plain(html)).not.toMatch(/Show \d+ more|Cheapest first|Untick all|You can ask for/);
  });
});

describe("cards asked for together, under Holds", () => {
  const page = async () => renderToStaticMarkup(await ReservationsPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ tab: "mine" }) }));
  const closed = (html: string) => (html.match(/<summary[\s\S]*?<\/summary>/g) ?? []).map(plain).filter((s) => /\d cards/.test(s));
  it("is one block that says the booth, how many and that they wait, with each hold in it", async () => {
    requestTogether(ines.id, ["Gengar", "Mew", "Lugia", "Umbreon"].map(inCase));
    const html = await page();
    expect(closed(html)).toHaveLength(1);
    expect(closed(html)[0]).toMatch(/A12 .*4 cards, waiting for an answer .*Vintage Vault.*Gengar, Mew, Lugia, Umbreon|A12 .*4 cards, waiting for an answer .*Vintage Vault.*Umbreon, Lugia, Mew, Gengar/);
    expect(html.match(/Cancel hold/g)).toHaveLength(4);
  });
  it("has one way to take back everything that one table has not answered, and only that", async () => {
    const other = makeUser("Pete");
    registerForShow(other.id, show.id, "B07");
    const [a, b, c] = requestTogether(ines.id, ["Gengar", "Mew", "Lugia"].map(inCase)), alone = requestReservation(ines.id, inCase("Umbreon"));
    expect(plain(await page()).match(/Take back all \d+ waiting at [^<]*?booth \S+/g)).toEqual(["Take back all 4 waiting at booth A12"]);
    confirmReservation(vault.id, a.id);
    const html = await page(), ids = [a.id, b.id, c.id, alone.id];
    expect(plain(html)).toContain("Take back all 3 waiting at booth A12");
    expect(takeBackWaiting(other.id, ids)).toBe(0);
    // Answered while the question stood there: what they hold stays.
    expect([takeBackWaiting(ines.id, ids), takeBackWaiting(ines.id, ids)]).toEqual([3, 0]);
    expect(ids.map((id) => getReservation(id)!.status)).toEqual(["confirmed", "cancelled", "cancelled", "cancelled"]);
    expect(plain(await page())).not.toContain("Take back all");
  });
  it("says yes and no without being opened, and stays one block until all is over", async () => {
    const [a, b] = requestTogether(ines.id, ["Gengar", "Mew"].map(inCase));
    answerTogether(vault.id, [a.id, b.id], [a.id]);
    const html = await page();
    expect(closed(html)).toHaveLength(1);
    expect(closed(html)[0]).toMatch(/✓ On hold for you: Gengar/);
    expect(closed(html)[0]).toMatch(/✕ Declined: Mew/);
    expect(html).not.toContain(">Earlier<");
    cancelReservation(ines.id, a.id);
    const over = await page();
    expect(over).toContain(">Earlier<");
    expect(closed(over)).toHaveLength(1);
  });
  it("stands in the copy for a phone without signal in the same order and the same blocks", async () => {
    const day = new Date(), at = () => getDb().prepare("UPDATE reservations SET updated_at = ? WHERE id = ?");
    const one = requestReservation(ines.id, inCase("Gengar")), [a, b] = requestTogether(ines.id, ["Mew", "Lugia"].map(inCase)), last = requestReservation(ines.id, inCase("Umbreon")), yes = requestReservation(ines.id, inCase("Celebi"));
    confirmReservation(vault.id, yes.id);
    [one, a, last, b, yes].forEach((r, i) => at().run(new Date(day.getTime() + i * 1000).toISOString(), r.id));
    const saved = heldTogether(pocketMine(ines.id, show.slug)!.holds).map((g) => g.map((h) => h.show_card_id));
    expect(saved).toEqual([[b, a], [last], [one], [yes]].map((g) => g.map((r) => r.show_card_id)));
    const html = await page(), names = ["Lugia", "Mew", "Umbreon", "Gengar", "Celebi"].map((n) => html.indexOf(n, html.indexOf(">Open<")));
    expect(names).toEqual([...names].sort((x, y) => x - y));
  });
  it("tells two of one name apart", async () => {
    const ids = ["Mew", "Mew"].map((n, i) => {
      const id = saveImport(vault.id, "collectr", [imported({ name: n, grader: "PSA", grade: String(8 + i), intent: "for_sale", dedupe_key: `m${i}` })]).cardIds[0];
      addCardsToCase(vault.id, show.id, [id], "on_floor");
      return getCase(getRegistration(vault.id, show.id)!.id).find((e) => e.id === id)!.show_card_id;
    });
    const [a, b] = requestTogether(ines.id, ids);
    answerTogether(vault.id, [a.id, b.id], [b.id]);
    expect(closed(await page())[0]).toMatch(/On hold for you: Mew PSA 9.*Declined: Mew PSA 8/);
  });
  it("leaves holds asked for one by one as they were", async () => {
    for (const n of ["Gengar", "Mew"]) requestReservation(ines.id, inCase(n));
    const html = await page();
    expect(html).not.toContain("data-asked-together");
    expect(html.match(/<article/g)).toHaveLength(2);
  });
});

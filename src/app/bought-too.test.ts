// Four of a card, one more bought at a show, and then a file that says 5: the case shows five, whichever way it is said.
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import type { ImportPreview, ImportSaved } from "@/app/cards/import/types";
import { addCardsToCase, createCard, createShow, getCase, getRegistration, listMyCards, registerForShow, requestReservation, saveQuick, setStatus, todayIso, twiceFor, twoAgain } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { BOUGHT } from "@/lib/tables/line";
import type { Show, User } from "@/lib/types";

const HEAD = "Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-12-26),Watchlist";
const MEW = "Main,Pokemon,Paldean Fates,Mew ex,015/091,Illustration Rare,Holofoil,Ungraded,Near Mint,0,", UMBREON = "Main,Pokemon,Prismatic Evolutions,Umbreon ex,161/131,Special Illustration Rare,Holofoil,Ungraded,Near Mint,0,";
const csv = (mew: number, umbreon = 0) => [HEAD, `${MEW}${mew},40.00,false`, "Main,Pokemon,Jungle,Clefable,1/64,Holo Rare,Holofoil,Ungraded,Near Mint,0,1,12.00,false", ...(umbreon ? [`${UMBREON}${umbreon},900.00,false`] : [])].join("\n");
let me: User, you: User, show: Show, listing = 0;
const post = async <T,>(to: (r: Request) => Promise<Response>, body: object) => { const r = await to(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify(body) })); return { ...((await r.json()) as T), status: r.status }; };
const look = (file: string, same?: string) => post<ImportPreview>(preview, { csv: file, answers: same ? { same } : {} });
const put = (file: string, same?: string, more: object = {}) => post<ImportSaved>(save, { csv: file, source: "collectr", answers: same ? { same } : {}, ...more });
const mew = () => listMyCards(me.id, { q: "mew" }).map((c) => c.quantity).sort((a, b) => b - a);
const reg = () => getRegistration(me.id, show.id)!.id, entries = () => getCase(reg()).filter((e) => e.name === "Mew ex");
const buy = (key: string, o: object = {}) => saveQuick(me.id, show.id, [{ key: `${BOUGHT}line${key}`, text: "Mew ex Paldean Fates 015/091 Holofoil", of: listing, ...o }]).lines[`${BOUGHT}line${key}`];
const loose = () => entries().find((e) => e.source === "manual")!;

beforeEach(async () => {
  freshDb();
  [me, you] = [makeUser("Hector"), makeUser("Other")];
  asks.who = me;
  show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: todayIso(), ends_on: todayIso() });
  registerForShow(me.id, show.id, "A1"); registerForShow(you.id, show.id, "B07");
  const theirs = createCard(you.id, { name: "Mew ex", category: "Pokemon", set_name: "Paldean Fates", card_number: "015/091", variant: "Holofoil" });
  addCardsToCase(you.id, show.id, [theirs.id], "on_floor");
  listing = getCase(getRegistration(you.id, show.id)!.id)[0].show_card_id;
  await put(csv(4));
  addCardsToCase(me.id, show.id, listMyCards(me.id, {}).map((c) => c.id), "on_floor");
});

describe("a file with the new total", () => {
  it("asks, and after a yes ends at its number, with Undo", async () => {
    buy("1");
    expect(mew()).toEqual([4, 1]);
    const p = await look(csv(5));
    expect(p.question).toMatchObject({ must: true, text: "Mew ex: the file says 5. You have 4 here and 1 you bought at Motor City. Is that one of the 5?" });
    expect((await put(csv(5))).status).toBe(409);
    expect((await look(csv(5), "same")).changes.rows).toMatchObject([{ was: 4, now: { "": 5 } }]);
    expect((await put(csv(5), "same")).status).toBe(200);
    expect([mew(), entries().map((e) => e.quantity)]).toEqual([[5], [5]]);
    expect((await look(csv(5))).question).toBeNull();
    expect(twiceFor(me.id)).toMatchObject({ pairs: [], undo: 1 });
    expect(twoAgain(me.id)).toBe(1);
    expect([mew(), entries().length, twiceFor(me.id)]).toEqual([[4, 1], 2, null]);
  });
  it("a no adds, and the same file asks no more", async () => {
    buy("1");
    await put(csv(5), "add");
    expect(mew()).toEqual([5, 1]);
    expect((await look(csv(5))).question).toBeNull();
    // It is in the app now.
    await put(csv(6), "same");
    expect(mew()).toEqual([6]);
  });
  it("an old file, that says 4, asks nothing and changes nothing", async () => {
    buy("1");
    expect((await look(csv(4))).question).toBeNull();
    await put(csv(4));
    expect(mew()).toEqual([4, 1]);
  });
  it("another condition is another card", async () => {
    buy("1", { condition: "LP" });
    expect((await look(csv(5))).question).toBeNull();
  });
  it("one question with the cards that are new in the file", async () => {
    buy("1");
    createCard(me.id, { name: "Umbreon ex", category: "Pokemon", set_name: "Prismatic Evolutions", card_number: "161/131", variant: "Holofoil" });
    const { question } = await look(csv(5, 1));
    expect(question).toMatchObject({ text: "Are these 2 the same cards that you have here already?" });
    expect(question!.pairs!.map((x) => x.have)).toEqual(["4 here and 1 you bought at Motor City", expect.stringMatching(/^Umbreon ex/)]);
    await put(csv(5, 1), "same");
    expect([mew(), listMyCards(me.id, { q: "umbreon" }).length]).toEqual([[5], 1]);
  });
  it("several, and one of them sold again", async () => {
    buy("1"); buy("2"); buy("3");
    const [a] = entries().filter((e) => e.source === "manual");
    setStatus(me.id, a.show_card_id, "sold");
    expect((await look(csv(7))).question!.text).toBe("Mew ex: the file says 7. You have 4 here, 2 you bought at Motor City and 1 more that you bought and sold again. Are those 3 of the 7?");
    await put(csv(7), "same");
    // Six are there. The sale is still written down.
    expect(entries().filter((e) => e.status === "available").map((e) => e.quantity)).toEqual([6]);
    expect(entries().filter((e) => e.status === "sold")).toHaveLength(1);
    // The app has caught up with the sale: from here on it is no part of any question.
    expect((await look(csv(6))).question).toBeNull();
    await put(csv(6));
    expect((await look(csv(7))).question).toBeNull();
  });
  it("one with a hold stays as it is, and all of them together are the file's number", async () => {
    buy("1"); buy("2");
    requestReservation(you.id, loose().show_card_id, "");
    await put(csv(6), "same");
    expect(entries().reduce((n, e) => n + e.quantity, 0)).toBe(6);
    expect(mew()).toEqual([5, 1]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations").get()).toEqual({ n: 1 });
  });
  it("goes with the question about copies sold at the table", async () => {
    buy("1");
    setStatus(me.id, entries().find((e) => e.source === "collectr")!.show_card_id, "sold");
    expect((await look(csv(5), "same")).sales).toMatchObject({ n: 1 });
    await put(csv(5), "same", { sales: "no" });
    expect(entries().filter((e) => e.status === "available").map((e) => e.quantity)).toEqual([4]);
  });
});

describe("one more of the same, said with a tap", () => {
  it("is told how many there are, becomes one of them, and comes apart again", () => {
    expect(buy("1")).toMatchObject({ copies: 4 });
    expect(mew()).toEqual([4, 1]);
    expect(buy("1", { one: true })).toEqual({ copies: 5 });
    // The same tap once more, after an answer that got lost.
    expect(buy("1", { one: true })).toEqual({ copies: 5 });
    expect([mew(), entries().length, twiceFor(me.id)]).toEqual([[5], 1, null]);
    expect(buy("1", { one: true, gone: true }).error).toBeUndefined();
    expect([mew(), entries().length]).toEqual([[4], 1]);
  });
  it("and no file asks about it after that", async () => {
    buy("1"); buy("1", { one: true });
    expect((await look(csv(5))).question).toBeNull();
    await put(csv(5));
    expect(mew()).toEqual([5]);
  });
  it("two of a card nobody had: the second is a copy of the first, which cannot go before it", () => {
    const say = (key: string, o: object = {}) => saveQuick(me.id, show.id, [{ key: `${BOUGHT}line${key}`, text: "Lugia Aquapolis #149", ...o }]).lines[`${BOUGHT}line${key}`];
    expect(say("a").copies).toBeUndefined();
    expect(say("b")).toMatchObject({ copies: 1 });
    say("b", { one: true });
    expect(say("a", { gone: true }).error).toMatch(/Undo those first/);
    say("b", { one: true, gone: true });
    expect(say("a", { gone: true }).error).toBeUndefined();
    expect(listMyCards(me.id, { q: "lugia" })).toEqual([]);
  });
  it("one with a hold stays a card of its own", () => {
    buy("1");
    requestReservation(you.id, loose().show_card_id, "");
    expect(buy("1", { one: true }).error).toMatch(/hold/);
    expect(mew()).toEqual([4, 1]);
  });
  it("another condition, or two lines it could be, asks nothing", async () => {
    expect(buy("1", { condition: "LP" }).copies).toBeUndefined();
    expect(buy("2").copies).toBeUndefined();
  });
});

describe("“Add cards”, with everything in the case", () => {
  it("leads to the card just bought with one tap", async () => {
    const { default: Add } = await import("@/app/my-shows/[slug]/add/page"), { renderToReadableStream } = await import("react-dom/server");
    const s = await renderToReadableStream(await Add({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) } as never));
    await s.allReady;
    const html = await new Response(s).text();
    expect(html).toContain("Your whole collection is in your case");
    expect(html).toMatch(new RegExp(`href="/my-shows/${show.slug}\\?offer=#case-find"[^>]*>Enter a card I just bought`));
  });
});

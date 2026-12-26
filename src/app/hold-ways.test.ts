// A hold on both sides, on the pages: how long it is kept, "late", "can't come", "Undo" after "Sold", a table without a number, and asking again after a no.
import { type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));

import ThreadPage from "@/app/inbox/[threadId]/page";
import HoldsPage from "@/app/reservations/page";
import { sayBoothAction, updateReservation } from "@/app/reservations/actions";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import WalkPage from "@/app/shows/[slug]/walk/page";
import * as D from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

let org: User, hal: User, walt: User, drew: User, show: Show, card: number;
type Page = (p: unknown) => Promise<ReactNode>;
async function html(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
}
const words = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
const buttons = (h: string) => [...h.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => words(m[1]).trim());
const holds = (who: User, tab = "mine") => { asks.who = who; return (HoldsPage as Page)({ searchParams: Promise.resolve({ tab }) }).then(html); };
const cardPage = (who: User, id = card) => { asks.who = who; return (CardPage as Page)({ params: Promise.resolve({ slug: show.slug, showCardId: String(id) }), searchParams: Promise.resolve({}) }).then(html); };
const walk = (who: User) => { asks.who = who; return (WalkPage as Page)({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) }).then(html); };
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const tap = (who: User, id: number, op: string, more = {}) => { asks.who = who; return updateReservation({}, form({ reservationId: String(id), op, ...more })); };
const row = (id: number) => { const { status, note, eta, asks: a, copies, outcome, was } = D.getReservation(id)!; return { status, note, eta, a, copies, outcome, was }; };
const inCase = (name: string, booth = "G14", quantity = 1) => {
  if (!D.getRegistration(hal.id, show.id)) D.registerForShow(hal.id, show.id, booth);
  D.addCardsToCase(hal.id, show.id, [D.createCard(hal.id, { name, intent: "for_sale", quantity }).id]);
  return D.getCase(D.getRegistration(hal.id, show.id)!.id).find((c) => c.name === name)!.show_card_id;
};
const PROMISE = "No end time promised.", FIRST = "Free, and you don’t have to buy it. They decide how long to keep it. Late, or can’t come? Tell them with one tap.";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-31T15:00:00-04:00") });
  freshDb();
  [org, hal, walt, drew] = ["Org", "Hal", "Walt", "Drew"].map((x) => makeUser(x));
  show = D.createShow(org.id, { name: "Big Show", starts_on: "2030-05-31", ends_on: "2030-06-01", timezone: "America/Detroit" });
  D.setShowHours(org.id, show.id, [{ opens: 600, closes: 1080 }, { opens: 600, closes: 1080 }]);
  card = inCase("Umbreon ex");
});
afterEach(() => { vi.useRealTimers(); });

describe("how long it is kept", () => {
  it("says it before asking, and not while nobody has answered", async () => {
    expect(words(await cardPage(walt))).toContain(FIRST);
    D.requestReservation(walt.id, card);
    for (const p of [await holds(walt), await cardPage(walt)]) { expect(p).not.toMatch(/promised|I’ll be late/); expect(words(p)).toContain("Not kept for you yet."); }
    expect(await walk(walt)).not.toMatch(/promised|I’ll be late/);
  });
  it("is the same sentence with the same two answers on the card, under Holds and on the walk", async () => {
    D.confirmReservation(hal.id, D.requestReservation(walt.id, card).id);
    const part = (h: string) => h.match(/<div[^>]*data-kept-for-you.*?somebody else can have it\.<\/p>/)?.[0];
    const all = [part(await cardPage(walt)), part(await holds(walt)), part(await walk(walt))];
    for (const p of all) { expect(words(p!)).toContain(PROMISE); expect(p).toContain("I’ll be late"); expect(buttons(p!)).toEqual(["I can’t come"]); expect(p).toContain("&ask=late"); }
    expect(new Set(all.map((p) => words(p!))).size).toBe(1);
  });
  it("has the message about being late written already, and only for a card that is kept", async () => {
    const r = D.requestReservation(walt.id, card), thread = D.getOrCreateThread(walt.id, hal.id, { showCardId: card }).id;
    const open = async () => { asks.who = walt; return html(await (ThreadPage as Page)({ params: Promise.resolve({ threadId: String(thread) }), searchParams: Promise.resolve({ ask: "late" }) })); };
    expect(await open()).not.toContain("I am running late");
    D.confirmReservation(hal.id, r.id);
    expect(await open()).toContain("I am running late for Umbreon ex. Can you still keep it?");
  });
  it("frees the card at once with “I can’t come”, and the vendor reads it", async () => {
    const r = D.requestReservation(walt.id, card);
    D.confirmReservation(hal.id, r.id);
    await tap(walt, r.id, "cancel");
    expect(D.getCaseEntry(card)!.status).toBe("available");
    expect(words(await holds(hal, "requests"))).toContain("Walt is not coming for it any more.");
  });
  it("tells the vendor in one line of their alerts, not on a request nobody answered, and not after “I bought it”", async () => {
    const lines = () => D.listNotifications(hal.id).filter((n) => n.kind === "not-coming").map((n) => [n.text, n.href, n.read_at]);
    await tap(walt, D.requestReservation(walt.id, card).id, "cancel");
    expect(lines()).toEqual([]);
    const hold = () => { const r = D.requestReservation(walt.id, card); D.confirmReservation(hal.id, r.id); return r.id; };
    await tap(walt, hold(), "cancel");
    expect(lines()).toEqual([["Walt is not coming for Umbreon ex. It is free again.", "/reservations?tab=requests", null]]);
    // They want it after all: then it is not so any more.
    const again = hold();
    expect(lines()).toEqual([]);
    D.cancelThese(walt.id, [again]);
    expect(lines()).toHaveLength(1);
    const lugia = inCase("Lugia"), kept = D.requestReservation(walt.id, lugia);
    D.confirmReservation(hal.id, kept.id);
    D.buyIt(walt.id, lugia, { tap: "tap000000001walt" });
    expect([D.getReservation(kept.id)!.status, lines().length]).toEqual(["cancelled", 1]);
  });
  it("does not call it free when it is kept for somebody else too", async () => {
    const two = inCase("Pikachu", "", 2), [a, b] = [walt, drew].map((u) => { const r = D.requestReservation(u.id, two); D.confirmReservation(hal.id, r.id); return r; });
    D.setStatus(hal.id, card, "available");
    await tap(walt, a.id, "cancel");
    expect(D.listNotifications(hal.id).find((n) => n.kind === "not-coming")!.text).toMatch(/^Walt is not coming for Pikachu\./);
    expect(D.getReservation(b.id)!.status).toBe("confirmed");
  });
  it("asks the vendor for nothing more, and tells them that they decide", async () => {
    const r = D.requestReservation(walt.id, card), before = await holds(hal, "requests");
    expect(buttons(before)).toEqual(expect.arrayContaining(["Hold it for them", "Decline"]));
    expect(before).not.toMatch(/<input(?![^>]*type="hidden")|<select/);
    expect(before).not.toContain("You decide how long");
    await tap(hal, r.id, "confirm");
    const after = await holds(hal, "requests");
    expect(words(after)).toContain("You decide how long you keep it. Let it go whenever you need to.");
    expect(after).not.toMatch(/type="time"|<select/);
    // Above the buttons, so “Sold” is not where “Hold it for them” was.
    expect(after.indexOf("You decide how long")).toBeLessThan(after.indexOf(">Sold<"));
    expect(words(await holds(walt))).not.toContain("You decide");
  });
});

describe("“Undo” beside a hold that was closed as sold", () => {
  const news = () => D.newsOf(walt.id).holds.map((h) => h.text);
  it.each(["sold", "traded", "other"])("brings back the card and the hold as it was: %s", async (op) => {
    const r = D.requestReservation(walt.id, card, "Is it creased?", "Today 4 PM"), other = D.requestReservation(drew.id, card);
    await tap(hal, r.id, "confirm");
    const was = [row(r.id), row(other.id)];
    await tap(hal, r.id, op);
    expect(D.getCaseEntry(card)!.status).toBe(op === "other" ? "sold" : op);
    const page = await holds(hal, "requests");
    expect(buttons(page)).toContain("Undo");
    expect(buttons(await cardPage(hal))).toContain("Undo");
    expect((await tap(hal, r.id, "undo")).error).toBeUndefined();
    expect([D.getCaseEntry(card)!.status, row(r.id), row(other.id)]).toEqual(["reserved", ...was]);
    expect(buttons(await holds(hal, "requests"))).toContain("Sold");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM handovers WHERE status = 'offered'").get()).toEqual({ n: 0 });
    expect(news().filter((t) => /gone|sold/i.test(t))).toEqual([]);
    expect((await tap(hal, r.id, "undo")).error).toMatch(/can’t be undone/);
  });
  it("brings back all of several", async () => {
    const four = inCase("Pikachu", "", 6), r = D.requestReservation(walt.id, four, "", "", false, false, 4);
    await tap(hal, r.id, "confirm", { copies: "4" });
    const was = row(r.id), left = () => D.getCase(D.getRegistration(hal.id, show.id)!.id).filter((c) => c.name === "Pikachu").map((c) => [c.status, c.quantity]);
    const before = left();
    await tap(hal, r.id, "sold", { copies: "4" });
    expect(left()).not.toEqual(before);
    await tap(hal, r.id, "undo");
    expect([left(), row(r.id)]).toEqual([before, was]);
  });
  it("is the vendor’s alone, and for an hour", async () => {
    const r = D.requestReservation(walt.id, card);
    await tap(hal, r.id, "confirm"); await tap(hal, r.id, "sold");
    expect((await tap(walt, r.id, "undo")).error).toMatch(/Only the vendor/);
    expect(buttons(await holds(walt))).not.toContain("Undo");
    vi.setSystemTime(new Date("2030-05-31T16:01:00-04:00"));
    expect(buttons(await holds(hal, "requests"))).not.toContain("Undo");
    expect((await tap(hal, r.id, "undo")).error).toMatch(/Open the card in your case/);
  });
});

describe("a table without a number", () => {
  const ASKS = "You have no booth number here yet, so whoever you hold a card for can’t find you.";
  beforeEach(() => { D.updateRegistration(hal.id, D.getRegistration(hal.id, show.id)!.id, { booth: "" }); });
  it("is asked for once, where the vendor answers, and then the customer reads it", async () => {
    const r = D.requestReservation(walt.id, card), second = D.requestReservation(drew.id, inCase("Lugia"));
    expect((await holds(hal, "requests")).split(ASKS)).toHaveLength(2);
    await tap(hal, r.id, "confirm"); await tap(hal, second.id, "confirm");
    expect((await holds(hal, "requests")).split(ASKS)).toHaveLength(2);
    expect(await cardPage(hal)).toContain(ASKS);
    expect(await holds(walt)).not.toContain(ASKS);
    const reg = D.getRegistration(hal.id, show.id)!.id;
    asks.who = hal;
    expect((await sayBoothAction(reg, {}, form({ booth: " " }))).error).toMatch(/Type the number/);
    expect((await sayBoothAction(reg, {}, form({ booth: "B7" }))).said).toBe("Saved. Visitors read booth B7 now.");
    expect(await holds(hal, "requests")).not.toContain(ASKS);
    expect(words(await holds(walt))).toContain("Go to booth B7. Hal is holding it for you.");
    asks.who = walt;
    expect((await sayBoothAction(reg, {}, form({ booth: "Z9" }))).error).toBeTruthy();
    expect(D.getRegistration(hal.id, show.id)!.booth).toBe("B7");
  });
  it("is not asked for before the show is open", async () => {
    D.requestReservation(walt.id, card);
    vi.setSystemTime(new Date("2030-05-20T15:00:00-04:00"));
    expect(await holds(hal, "requests")).not.toContain(ASKS);
  });
});

describe("asking again", () => {
  const NO = "They said no twice. Go over to booth G14 and talk.", ask = (id = card) => D.requestReservation(walt.id, id), no = (id = card) => D.declineReservation(hal.id, ask(id).id);
  const open = (p: string) => /Ask again|Ask them to hold it/.test(p);
  it("is there after one no, and not after the second, not even from an old page", async () => {
    no();
    expect(await cardPage(walt)).toContain("Ask again");
    no();
    const page = await cardPage(walt);
    expect([open(page), words(page).includes(NO)]).toEqual([false, true]);
    expect(() => ask()).toThrow(NO);
    expect(() => D.requestTogether(walt.id, [card])).toThrow(NO);
    expect(D.listForVendor(hal.id, { status: "pending" })).toEqual([]);
    // Another card at the same table, and another person, as before.
    const other = inCase("Lugia");
    expect([open(await cardPage(walt, other)), ask(other).status, D.requestReservation(drew.id, card).status]).toEqual([true, "pending", "pending"]);
  });
  it("counts taking it back three times the same way", async () => {
    for (let i = 0; i < 3; i++) { expect(open(await cardPage(walt))).toBe(true); D.cancelReservation(walt.id, ask().id); }
    const page = await cardPage(walt);
    expect([open(page), words(page).includes("You took it back three times. Go over to booth G14 and talk.")]).toEqual([false, true]);
    expect(() => ask()).toThrow(/three times/);
  });
  it("counts no hold that ended because the card was taken out or sold", () => {
    for (let i = 0; i < 3; i++) {
      const c = D.getCase(D.getRegistration(hal.id, show.id)!.id).find((x) => x.name === "Umbreon ex")!;
      D.confirmReservation(hal.id, ask(c.show_card_id).id);
      if (i === 1) { D.setStatus(hal.id, c.show_card_id, "sold"); D.setStatus(hal.id, c.show_card_id, "available"); getDb().prepare("DELETE FROM reservations WHERE status IN ('pending','confirmed')").run(); }
      else { D.removeFromCase(hal.id, c.show_card_id); D.addCardsToCase(hal.id, show.id, [c.id]); }
    }
    expect(ask(D.getCase(D.getRegistration(hal.id, show.id)!.id).find((x) => x.name === "Umbreon ex")!.show_card_id).status).toBe("pending");
  });
  it("keeps the count when the card is taken out and put back", () => {
    no(); no();
    const id = D.getCaseEntry(card)!.id;
    D.removeFromCase(hal.id, card); D.addCardsToCase(hal.id, show.id, [id]);
    expect(() => ask(D.getCase(D.getRegistration(hal.id, show.id)!.id).find((x) => x.id === id)!.show_card_id)).toThrow(NO);
  });
  it("names no booth where there is none", () => {
    no(); no();
    D.updateRegistration(hal.id, D.getRegistration(hal.id, show.id)!.id, { booth: "" });
    expect(() => ask()).toThrow("They said no twice. Go over to their table and talk.");
  });
});

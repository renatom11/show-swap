import { beforeEach, expect, it, vi } from "vitest";
import type { News } from "@/lib/data";

const heard = vi.hoisted(() => [] as string[]);
vi.mock("../aloud", () => ({ aloudNews: (t: string) => { if (t) heard.push(t); } }));
const hold = (id: number, text: string) => ({ id, key: `${id}@x`, text, href: `/shows/a/cards/${id}` });
const news = (n: number, more: Partial<News> = {}): News => ({ v: `b.${n}`, alerts: 0, unread: 0, holds: [], waits: true, wrote: null, ...more });
let N: typeof import("./news"), sent: { url: string; body?: string }[];
beforeEach(async () => {
  vi.resetModules();
  heard.length = 0; sent = [];
  vi.stubGlobal("location", { pathname: "/shows" });
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => { sent.push({ url, body: init?.body }); return Response.json({ numbers: [], news: null }); });
  N = await import("./news");
});

it("says once, out loud, what came while a page was open, and nothing that the page had", () => {
  N.pageNews(7, news(1, { holds: [hold(1, "Vault is holding Mew for you.")] }));
  expect(heard).toEqual([]);
  const next = news(2, { holds: [hold(2, "Vault can’t hold Abra for you."), hold(1, "Vault is holding Mew for you.")], unread: 1, wrote: { id: 5, who: "Vault", thread: 3 } });
  N.hearNews(next); N.hearNews(next); N.hearNews(null);
  // The next page brings the same.
  N.pageNews(7, next);
  expect(heard).toEqual(["Vault can’t hold Abra for you. Vault wrote to you."]);
});
it("only the card itself counts as opened, and Alerts knows what was put away since it was drawn", () => {
  N.pageNews(7, news(1, { alerts: 2, holds: [hold(1, "yes"), { ...hold(2, "no"), href: "/reservations" }] }));
  N.leftPage("/reservations"); expect([N.isRead(1), N.isRead(2)]).toEqual([false, false]);
  N.leftPage("/shows/a/cards/1"); expect([N.isRead(1), N.isRead(2)]).toEqual([true, false]);
  N.readHolds([2]); expect(N.isRead(2)).toBe(true);
});
it("does not say that somebody wrote in the very conversation that is open", () => {
  N.pageNews(7, news(1));
  vi.stubGlobal("location", { pathname: "/inbox/3" });
  N.hearNews(news(2, { unread: 1, wrote: { id: 5, who: "Vault", thread: 3 } }));
  expect(heard).toEqual([]);
});
it("says that a trade is done, once, and not that somebody wrote", () => {
  N.pageNews(7, news(1));
  const next = news(2, { unread: 1, done: { ...hold(4, "The trade is done."), href: "/inbox/3#trade-9" }, wrote: { id: 5, who: "Vault", thread: 3, step: true } });
  N.hearNews(next); N.hearNews({ ...next, v: "b.3" });
  expect(heard).toEqual(["The trade is done."]);
  // Words they typed are still told.
  N.hearNews({ ...next, v: "b.4", wrote: { id: 6, who: "Vault", thread: 3 } });
  expect(heard[1]).toBe("Vault wrote to you.");
});
it("an older answer that comes late takes nothing back, and one from after a restart counts", () => {
  N.pageNews(7, news(5));
  N.hearNews(news(4, { holds: [hold(1, "old")] }));
  expect(heard).toEqual([]);
  N.hearNews({ ...news(1, { holds: [hold(2, "new")] }), v: "c.1" });
  expect(heard).toEqual(["new"]);
});
it("asks nothing when a page or another question has just brought the news", async () => {
  expect(N.withNews("/x?of=line")).toBe("/x?of=line");
  N.pageNews(7, news(1));
  await N.askNews();
  expect(sent).toEqual([]);
  await N.askNews(0);
  expect(sent).toEqual([{ url: "/shows/-/live?of=line&n=b.1", body: undefined }]);
});
const asks = (...a: [number, string, string][]) => a.map(([id, who, card]) => ({ id, who, card }));
it("says that somebody asks for a hold, once, and together at most once a minute", () => {
  vi.useFakeTimers();
  try {
    const a = asks([3, "Bo", "Mew"]), b = asks([4, "Nina two", "Al Kaline"]);
    N.pageNews(7, news(1, { asks: a })); expect(heard).toEqual([]);
    N.hearNews(news(2, { asks: [...b, ...a] })); N.pageNews(7, news(2, { asks: [...b, ...a] }));
    expect(heard).toEqual(["Nina two asks you to hold Al Kaline."]);
    N.hearNews(news(3, { asks: [...asks([5, "Cy", "Abra"]), ...b, ...a] }));
    N.hearNews(news(4, { asks: [...asks([7, "Dee", "Onix"], [6, "Cy", "Muk"], [5, "Cy", "Abra"]), ...a] }));
    vi.advanceTimersByTime(30_000); expect(heard).toHaveLength(1);
    // The first of the three is answered in the meantime, on another phone.
    N.hearNews(news(5, { asks: asks([7, "Dee", "Onix"], [6, "Cy", "Muk"]) }));
    vi.advanceTimersByTime(31_000); expect(heard.slice(1)).toEqual(["2 people ask you to hold cards."]);
    // One that was answered and is open again is not new.
    vi.advanceTimersByTime(90_000); N.hearNews(news(6)); N.hearNews(news(7, { asks: asks([7, "Dee", "Onix"]) })); expect(heard).toHaveLength(2);
    expect(N.askWords(asks([1, "Cy", "Muk"], [2, "Cy", "Abra"]))).toBe("Cy asks you to hold 2 cards.");
  } finally { vi.useRealTimers(); }
});
it("says the first number of a line on any page but the one that says every number", () => {
  const first = (id: number) => ({ number: { id, n: id, whose: "", href: "/my-shows/a#line" } });
  N.pageNews(7, news(1));
  N.hearNews(news(2, first(5))); N.hearNews(news(3, first(5)));
  expect(heard).toEqual(["Number 5 is waiting at your table."]);
  vi.stubGlobal("location", { pathname: "/my-shows/a" });
  N.hearNews(news(4, first(6))); expect(heard).toHaveLength(1);
  expect(N.numberWords({ id: 1, n: 8, whose: "Vault", href: "" })).toBe("Number 8 is waiting at Vault’s table.");
});

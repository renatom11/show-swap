import { beforeEach, expect, it, vi } from "vitest";
import type { News } from "@/lib/data";

/** `mute`: somebody goes to another page before it is said. */
const aloud = vi.hoisted(() => ({ heard: [] as string[], mute: false }));
vi.mock("../aloud", () => ({ aloudNews: (t: string, _: boolean, said?: () => void) => { if (t && !aloud.mute) { aloud.heard.push(t); said?.(); } } }));

const START = Date.parse("2026-12-26T15:00:00Z"), HREF = "/my-shows/a#line";
const news = (n: number, more: Partial<News> = {}): News => ({ v: `b.${n}`, alerts: 0, unread: 0, holds: [], waits: true, wrote: null, ...more });
const number = (n: number, waiting = 1): Partial<News> => ({ number: { id: 100 + n, n, whose: "", href: HREF }, line: { waiting, next: n, last: n + waiting - 1, href: HREF } });
const hold = (id: number, minute: number, href = `/shows/a/cards/${id}`) => ({ id, key: `${id}@2026-12-26T15:${String(minute).padStart(2, "0")}:00.000Z`, text: `Answer ${id}.`, href });
let box: Map<string, string>;
/** Another page is loaded, in the same tab: only what is stored is left. */
async function open(path: string, brings: News, who = 7) {
  vi.resetModules();
  const [pathname, search = ""] = path.split("?");
  vi.stubGlobal("location", { pathname, search: search && `?${search}` });
  const N = await import("./news");
  N.pageNews(who, brings);
  return N;
}
const heard = () => aloud.heard.splice(0);
beforeEach(() => {
  vi.useFakeTimers({ now: START });
  box = new Map(); aloud.heard.length = 0; aloud.mute = false;
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) });
  return () => { vi.useRealTimers(); vi.unstubAllGlobals(); };
});

it("a number, a message and a request that came just before another page was opened are said there, once", async () => {
  await open("/cards", news(1));
  vi.advanceTimersByTime(2000);
  const now = news(2, { ...number(11), unread: 1, wrote: { id: 5, who: "Bo", thread: 3 }, asks: [{ id: 4, who: "Cy", card: "Mew" }] });
  const N = await open("/account", now);
  expect(heard()).toEqual(["Bo wrote to you.", "Number 11 is waiting at your table.", "Cy asks you to hold Mew."]);
  N.hearNews({ ...now, v: "b.3" });
  await open("/cards", now); await open("/shows", now);
  expect(heard()).toEqual([]);
});
it("what was on its way to be said when the page went is said on the next one", async () => {
  const N = await open("/cards", news(1));
  aloud.mute = true;
  const now = news(2, { ...number(11), holds: [hold(1, 1)] });
  N.hearNews(now); N.hearNews(null);
  await open("/account", now);
  aloud.mute = false;
  await open("/shows", now);
  expect(heard()).toEqual(["Answer 1.", "Number 11 is waiting at your table."]);
});
it("does not say what the page is about, there or later", async () => {
  await open("/cards", news(1));
  const now = news(2, { unread: 1, wrote: { id: 5, who: "Bo", thread: 3 }, holds: [hold(1, 1)], asks: [{ id: 4, who: "Cy", card: "Mew" }] });
  await open("/inbox/3", { ...now, holds: [], asks: undefined });
  await open("/shows/a/cards/1", { ...now, asks: undefined });
  await open("/reservations?tab=requests", now);
  await open("/shows", now);
  expect(heard()).toEqual([]);
  // The other list of the same page is not about it.
  await open("/reservations", news(3, { asks: [{ id: 6, who: "Dee", card: "Abra" }] }));
  vi.advanceTimersByTime(60_000);
  expect(heard()).toEqual(["Dee asks you to hold Abra."]);
});
it("an older answer that moves up when a newer one is read is no news", async () => {
  await open("/cards", news(1, { holds: [hold(9, 9), hold(8, 8)] }));
  await open("/shows", news(2, { holds: [hold(8, 8), hold(3, 3)] }));
  expect(heard()).toEqual([]);
});
it("after a pause it is one sentence, and after signing in only who waits", async () => {
  await open("/cards", news(1, { ...number(4, 3), holds: [hold(1, 1)], asks: [{ id: 1, who: "Cy", card: "Mew" }], wrote: { id: 5, who: "Bo", thread: 3 } }));
  expect(heard()).toEqual(["3 people are waiting at your table."]);
  vi.advanceTimersByTime(3_600_000);
  const now = news(9, { ...number(11, 3), holds: [hold(4, 9), hold(3, 8)], asks: [{ id: 3, who: "Dee", card: "Abra" }, { id: 2, who: "Cy", card: "Muk" }], wrote: { id: 6, who: "Bo", thread: 3 } });
  await open("/shows", now); await open("/cards", now);
  expect(heard()).toEqual(["3 people are waiting at your table, 2 people ask you to hold cards, you have 2 new answers in Alerts and Bo wrote to you."]);
  // Another account in this tab.
  await open("/cards", news(1, number(2)), 8);
  expect(heard()).toEqual(["Number 2 is waiting at your table."]);
});
it("the same after a pause on a page that stayed open, and many at once are counted", async () => {
  const N = await open("/cards", news(1));
  N.hearNews(news(2, { holds: [1, 2, 3, 4].map((i) => hold(i, i)) }));
  expect(heard()).toEqual(["You have 4 new answers in Alerts."]);
  vi.advanceTimersByTime(3_600_000);
  N.hearNews(news(3, { holds: [hold(5, 5), hold(6, 6)] })); N.hearNews(null);
  expect(heard()).toEqual(["You have 2 new answers in Alerts."]);
});
it("a second tab says it once as well, and My case leaves it to the line", async () => {
  await open("/cards", news(1));
  const first = box; box = new Map();
  await open("/shows", news(1));
  const now = news(2, number(11));
  await open("/shows", now); await open("/shows", now);
  expect(heard()).toEqual(["Number 11 is waiting at your table."]);
  box = first;
  await open("/my-shows/a", now); expect(heard()).toEqual([]);
  // Not said there before they went on: so it is said here.
  await open("/cards", now); expect(heard()).toEqual(["Number 11 is waiting at your table."]);
});

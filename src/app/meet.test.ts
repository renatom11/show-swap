// "Come to B12 now" (ADA-4, judge 12, C1): from the page of a group with three taps, and the answers of the others with one.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import { meetAction, meetAnswerAction } from "@/app/shows/[slug]/together/actions";
import TogetherPage from "@/app/shows/[slug]/together/page";
import { GET } from "@/app/shows/[slug]/live/route";
import { answerMeeting, createShow, deleteAccount, getHunt, joinHunt, listNotifications, pocketMine, setHuntMeeting, startHunt } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

let ada: User, kai: User, eve: User, show: Show;
async function html(who: User): Promise<string> {
  asks.who = who;
  const node = await (TogetherPage as (p: never) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node));
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const line = async (who: User) => { asks.who = who; return ((await (await GET(new Request(`http://x/shows/${show.slug}/live?of=meet`), { params: Promise.resolve({ slug: show.slug }) } as never)).json()) as { meet: string }).meet; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T19:10:00Z") });
  freshDb();
  [ada, kai, eve] = ["Ada", "Kai", "Eve"].map((x) => makeUser(x));
  show = createShow(makeUser("Org").id, { name: "Novi Card Show", starts_on: "2031-01-19", timezone: "America/Detroit" });
  startHunt(ada.id, show.id, { name: "Ada", wants: [] });
  joinHunt(kai.id, show.id, getHunt(ada.id, show.id)!.code!, { name: "Kai", wants: [] });
});
afterEach(() => { vi.useRealTimers(); });

it("asks first where to meet, open, with a booth and “Now” chosen: the page, the number and “Tell the others” are three taps", async () => {
  const page = await html(ada), at = page.indexOf("Agree where to meet");
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(page.indexOf("With you"));
  expect(page.slice(0, at)).not.toContain("<details");
  expect(page).toMatch(/<option value="booth" selected="">A booth</);
  expect(page).toMatch(/<input[^>]*name="booth"/);
  expect(page.match(/<input[^>]*name="when"[^>]*checked=""[^>]*>/g)).toEqual([expect.stringContaining('value="0"')]);
  expect(text(page)).toMatch(/When Now In 15 minutes In 30 minutes At a time Tell the others/);
  // The clock is there once it is asked for.
  expect(page).not.toContain('type="time"');
  asks.who = ada;
  // A number that is on no map: this show has none.
  expect(await meetAction(show.id, {}, form({ where: "booth", booth: "b12", when: "0" }))).toEqual({ message: undefined });
  expect(listNotifications(kai.id).map((n) => n.text)).toEqual(["Ada: Meet at booth B12 now, said at 2:10 PM. Novi Card Show"]);
});
it("the other answers with one tap, and whoever asked reads it on the page that is open", async () => {
  setHuntMeeting(ada.id, show.id, { where: "booth", booth: "B12", in: 0 });
  expect(text(await html(ada))).toMatch(/Meet at booth B12 now, said at 2:10 PM Kai: no answer yet Meet somewhere else/);
  expect([await line(ada), await line(kai), await line(eve)]).toEqual(["Meet at booth B12 now, said at 2:10 PM. Kai: no answer yet.", "Meet at booth B12 now, said at 2:10 PM. Tap to answer.", ""]);
  const page = await html(kai);
  expect(text(page)).toMatch(/Meet at booth B12 now, said at 2:10 PM Ada asks you\. On my way Later Meet somewhere else/);
  expect(page).toMatch(/<button(?=[^>]*name="says")(?=[^>]*value="way")/);
  // Reading it tells nobody anything.
  expect(await line(ada)).toBe("Meet at booth B12 now, said at 2:10 PM. Kai: no answer yet.");
  vi.setSystemTime(new Date("2031-01-19T19:14:00Z"));
  asks.who = kai;
  expect(await meetAnswerAction(show.id, getHunt(kai.id, show.id)!.meeting!.key, {}, form({ says: "way" }))).toEqual({ message: undefined });
  expect(await line(ada)).toBe("Meet at booth B12 now, said at 2:10 PM. Kai: on my way, 2:14 PM.");
  expect(text(await html(ada))).toContain("Kai: on my way, 2:14 PM");
  expect(text(await html(kai))).toMatch(/You: on my way, 2:14 PM Later Meet somewhere else/);
  expect(listNotifications(ada.id)).toEqual([]);
  asks.who = eve;
  expect(await meetAnswerAction(show.id, "x", {}, form({ says: "way" }))).toMatchObject({ error: expect.stringContaining("not in a group") });
  expect(text(await html(eve))).not.toMatch(/B12|on my way/);
});
it("the saved copy has the place with its time and the answers that were there, and never “no answer yet”", () => {
  setHuntMeeting(ada.id, show.id, { where: "booth", booth: "B12", in: 0 });
  expect(pocketMine(ada.id, show.slug)!.hunt).toEqual({ others: ["Kai"], meeting: "Meet at booth B12 now, said at 2:10 PM" });
  answerMeeting(kai.id, show.id, getHunt(kai.id, show.id)!.meeting!.key, "later");
  expect(pocketMine(ada.id, show.slug)!.hunt).toEqual({ others: ["Kai"], meeting: "Meet at booth B12 now, said at 2:10 PM", answers: ["Kai: later, 2:10 PM"] });
});
it("the alert loses the name of somebody who deletes their account or leaves, also the one they went by in the group", () => {
  const bo = makeUser("Robert Miller");
  joinHunt(bo.id, show.id, getHunt(ada.id, show.id)!.code!, { name: "Bo", wants: [] });
  setHuntMeeting(bo.id, show.id, { where: "booth", booth: "B12", in: 0 });
  deleteAccount(bo.id, "password1");
  expect(listNotifications(kai.id).map((n) => n.text)).toEqual(["Somebody who left: Meet at booth B12 now, said at 2:10 PM. Novi Card Show"]);
  expect(getHunt(kai.id, show.id)!.meeting).toMatchObject({ by: null, answers: [] });
});

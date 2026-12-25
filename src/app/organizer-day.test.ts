// What the pages say to the organizer, to a vendor whose table the organizer changed, and to a visitor who wants to know when, where and how much.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import { offMap } from "@/app/my-shows/_components/BoothField";
import CasePage from "@/app/my-shows/[slug]/page";
import TablesPage from "@/app/shows/[slug]/edit/tables/page";
import HelpPage from "@/app/shows/[slug]/help/page";
import ShowPage from "@/app/shows/[slug]/page";
import VendorPage from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import { createShowAction, updateShowAction } from "@/app/shows/actions";
import { addCardsToCase, answerFix, createShow, fixBooth, getRegistration, getShow, getShowBySlug, markNotHere, registerForShow, saveImport, saveShowMap, setShowHours, updateShow, whatNow } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

type Page = (props: never) => Promise<ReactNode>;
let organizer: User, vault: User, fan: User, show: Show, reg: number;
async function read(page: unknown, who: User | null, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as Page)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve({}) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\s\u00a0]+/g, " ");
}
const form = (over: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(over)) f.set(k, v); return f; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T17:00:00Z") });
  freshDb();
  [organizer, vault, fan] = ["Org", "Vault", "Fan"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Plano Card Show", starts_on: "2031-01-19", timezone: "America/Chicago", venue: "Civic Hall", city: "Plano" });
  registerForShow(vault.id, show.id, "47");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", [imported({ name: "Gengar" })]).cardIds);
  reg = getRegistration(vault.id, show.id)!.id;
});
afterEach(() => { vi.useRealTimers(); });

describe("lost something, or a problem?", () => {
  it("says where to go to somebody without an account: the entrance, until the organizer has said more", async () => {
    const none = await read(HelpPage, null);
    expect(none).toContain("This show has not named a help desk. Ask at the entrance.");
    expect(none).toContain("Speak to the vendor first");
    expect(none).toContain("cannot give money back");
    saveShowMap(organizer.id, show.id, { cols: 12, rows: 8, booths: [{ label: "47", x: 2, y: 2 }, { label: "48", x: 9, y: 2 }], landmarks: [{ kind: "help", x: 1, y: 4, w: 4, h: 1 }] });
    expect(await read(HelpPage, null)).toMatch(/It is on the floor map , near booth 47|It is on the floor map, near booth 47/);
    updateShow(organizer.id, show.id, { help_desk: "Beside the entrance", address: "1 Main St", entry: "$5" });
    setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }]);
    const full = await read(HelpPage, null);
    expect(full).toContain("Go to the help desk: Beside the entrance");
    expect(full).not.toContain("has not named");
    for (const t of [none, full, await read(HelpPage, fan)]) expect(t).toContain("Write to the organizer");
    expect(await read(VendorPage, null, { showVendorId: String(reg) })).toMatch(/Lost something, or a problem\? .*Report/);
  });
});

describe("when, where and how much", () => {
  it("is on the show page, and what was not given is said once, with whom to ask", async () => {
    const bare = await read(ShowPage, fan);
    expect(bare.match(/Ask the organizer/g)).toHaveLength(1);
    setShowHours(organizer.id, show.id, [{ opens: 600, closes: 960 }]);
    show = updateShow(organizer.id, show.id, { address: "2000 E Spring Creek Pkwy", entry: "5", entry_child: "0" });
    const full = await read(ShowPage, fan);
    expect(full).toContain("2000 E Spring Creek Pkwy");
    expect(full).toContain("Doors: 10 AM to 4 PM");
    expect(full).toMatch(/Entry: \$5.*free/);
    expect(full).not.toContain("Ask the organizer");
  });
  it("is asked of nobody: a name and a date list a show", async () => {
    asks.who = organizer;
    await expect(createShowAction({}, form({ name: "Tiny", starts_on: "2031-03-01" }))).rejects.toThrow("sent to /shows/tiny");
    expect(getShowBySlug("tiny")).toMatchObject({ ends_on: "2031-03-01", address: "", entry: "", entry_child: "" });
  });
});

describe("a first day moved on a page without script", () => {
  it("does not make a two-day show three weeks long", async () => {
    const two = createShow(organizer.id, { name: "Two", starts_on: "2031-02-01", ends_on: "2031-02-02" });
    asks.who = organizer;
    await expect(updateShowAction(two.id, {}, form({ name: "Two", starts_on: "2031-01-11", ends_on: "2031-02-02" }))).rejects.toThrow("sent to");
    expect(getShow(two.id)).toMatchObject({ starts_on: "2031-01-11", ends_on: "2031-01-12" });
    // Said on purpose, with the length of it in sight.
    await expect(updateShowAction(two.id, {}, form({ name: "Two", starts_on: "2031-01-11", ends_on: "2031-01-14", dates_seen: "1" }))).rejects.toThrow("sent to");
    expect(getShow(two.id)).toMatchObject({ ends_on: "2031-01-14" });
  });
});

describe("on the day", () => {
  it("offers the organizer an organizer's step first, not cards to say yes or no to", () => {
    const first = whatNow(show, organizer.id, {}).suggestions[0];
    expect(first).toMatchObject({ key: "org:tables", href: `/shows/${show.slug}/edit/tables` });
    expect(whatNow(show, fan.id, {}).suggestions.map((s) => s.key)).not.toContain("org:tables");
  });
  it("brings a number the two disagree on to the front, also before a table has cards", () => {
    const bare = createShow(organizer.id, { name: "Bare", starts_on: "2031-01-19", timezone: "America/Chicago" });
    registerForShow(vault.id, bare.id, "47");
    const keys = () => whatNow(bare, organizer.id, {}).suggestions.map((s) => s.key), table = getRegistration(vault.id, bare.id)!.id;
    expect(keys()).not.toContain("org:tables");
    fixBooth(organizer.id, table, "17", "47");
    answerFix(vault.id, table, false);
    expect(whatNow(bare, organizer.id, {}).suggestions[0]).toMatchObject({ key: "org:tables", text: expect.stringContaining("different things") });
  });
  it("shows the tables to the organizer alone", async () => {
    expect(await read(TablesPage, organizer)).toContain("Not here today");
    for (const who of [vault, fan]) { const page = await read(TablesPage, who); expect(page).toContain("Only the organizer can see this"); expect(page).not.toContain("Not here today"); }
  });
  it("shows the vendor what was changed with one tap to put it back, and visitors nothing but the fact", async () => {
    expect(await read(CasePage, vault)).not.toContain("The organizer");
    fixBooth(organizer.id, reg, "17", "47");
    markNotHere(organizer.id, reg);
    const mine = await read(CasePage, vault);
    for (const words of ["Your booth number is 17 now", "It was 47", "Put 47 back", "Visitors read: not at the table today", "We are here"]) expect(mine).toContain(words);
    const theirs = await read(VendorPage, fan, { showVendorId: String(reg) });
    expect(theirs).toContain("Not at the table today");
    expect(theirs).toContain("Also tell the show’s organizer");
    expect(theirs).not.toMatch(/organizer said|organizer changed|change this table/);
    const runs = await read(VendorPage, organizer, { showVendorId: String(reg) });
    expect(runs).toContain("change this table");
    expect(runs).not.toContain("Also tell the show’s organizer");
  });
  it("offers no tap back to a number that is not on the map, but the field to type one", async () => {
    saveShowMap(organizer.id, show.id, { cols: 12, rows: 8, booths: [{ label: "17", x: 2, y: 2 }, { label: "18", x: 9, y: 2 }], landmarks: [] });
    fixBooth(organizer.id, reg, "17", "47");
    const mine = await read(CasePage, vault);
    for (const words of ["It was 47, which is not on the show’s map.", "17 is right", "Type another number"]) expect(mine).toContain(words);
    expect(mine).not.toContain("Put 47 back");
    fixBooth(organizer.id, reg, "18", "17");
    expect(await read(CasePage, vault)).toContain("Put 17 back");
  });
  it("warns about a booth that is not on the map, in both forms, and stops nobody", () => {
    expect(offMap("47", ["1", "17"])).toBe("47");
    expect([offMap("17", ["1", "17"]), offMap("Table 17", ["17"]), offMap("", ["17"]), offMap("47", undefined)]).toEqual(["", "", "", ""]);
  });
});

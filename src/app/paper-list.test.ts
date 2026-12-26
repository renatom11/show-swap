// What stands on the organizer's own list, on the pages: nothing of it for a vendor or a visitor, and on a line's invitation only its booth and its shop.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import CasePage from "@/app/my-shows/[slug]/page";
import QuickPage from "@/app/my-shows/[slug]/quick/page";
import { startAction } from "@/app/my-shows/[slug]/quick/actions";
import MapPage from "@/app/shows/[slug]/map/page";
import ShowPage from "@/app/shows/[slug]/page";
import VendorPage from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import { addLineAction, fixBoothAction, lineAction, offShowAction } from "@/app/shows/[slug]/edit/tables/actions";
import TablesPage from "@/app/shows/[slug]/edit/tables/page";
import SlipsPage from "@/app/shows/[slug]/slips/page";
import { addCardsToCase, createShow, getRegistration, listNotifications, paperOf, registerForShow, saveImport, savePaper, saveShowMap, todayIso, updateRegistration } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

let organizer: User, big: User, fan: User, show: Show, reg: number;
async function read(page: unknown, who: User | null, search: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as (p: never) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(search) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<!--[^]*?-->/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}
const words = (html: string) => html.replace(/<(script|style|svg)\b[^]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const form = (over: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(over)) f.set(k, v); return f; };
const SECRET = /Slab City|Zelda|Quimby|deposit|[Nn]ot paid|Half paid/;

const codeOf = (booth: string) => paperOf(organizer.id, show.id).missing.find((l) => l.booth === booth)!.code!;
beforeEach(() => {
  freshDb();
  [organizer, big, fan] = ["Org", "Big Al", "Fan"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Tri-County", starts_on: todayIso(), timezone: "UTC", table_count: 300 });
  saveShowMap(organizer.id, show.id, { cols: 12, rows: 8, booths: ["A4", "A5", "S6"].map((label, i) => ({ label, x: 2 + i, y: 2 })), landmarks: [] });
  registerForShow(big.id, show.id, "A4, A5");
  addCardsToCase(big.id, show.id, saveImport(big.id, "generic", [imported({ name: "Gengar" })]).cardIds);
  reg = getRegistration(big.id, show.id)!.id;
  savePaper(organizer.id, show.id, "Booth\tBusiness\tContact\tPaid\nA4, A5\tBig Al\tZelda Reed\tHalf paid\nS6\tSlab City Hobby\tZelda Quimby\tNot paid, deposit Friday");
});

describe("the organizer's own list on the pages", () => {
  it("is on no page of a vendor or a visitor, and no page names a vendor who has not joined", async () => {
    for (const who of [null, fan, big]) for (const [page, search] of [[ShowPage, {}], [MapPage, {}], [MapPage, { booth: "S6" }], ...(who ? [[TablesPage, {}] as const] : []), [ShowPage, { q: "S6" }], [ShowPage, { q: "Quimby" }]] as const) {
      const html = await read(page, who, search);
      expect(html.replace(/Quimby/g, "q" in search && search.q === "Quimby" ? "" : "Quimby")).not.toMatch(SECRET);
    }
    expect(await read(VendorPage, fan, {}, { showVendorId: String(reg) })).not.toMatch(SECRET);
    expect(await read(CasePage, big)).not.toMatch(SECRET);
    expect(JSON.stringify(listNotifications(big.id))).not.toMatch(SECRET);
  });
  it("answers a name that is not here with how much of the hall is, the same for one on the list and one that is not", async () => {
    const said = async (q: string) => words(await read(ShowPage, null, { q })).replaceAll(q, "X");
    const on = await said("Slab City Hobby"), off = await said("Moon City Hobby");
    expect(on).toContain("“X” is not on ShowSwap 1 of about 300 tables is, so it may well be in the hall. Ask at the entrance.");
    expect(off).toContain("“X” is not on ShowSwap 1 of about 300 tables is, so it may well be in the hall. Ask at the entrance.");
    expect(words(await read(MapPage, null))).toContain("About 300 tables · 1 on ShowSwap · 1 card.");
  });
  it("shows an organizer without a list one folded line, as before", async () => {
    show = createShow(organizer.id, { name: "Bare", starts_on: todayIso(), timezone: "UTC" });
    const page = words(await read(TablesPage, organizer));
    expect(page).toContain("Compare with your own list");
    expect(page).not.toMatch(/Find a line|Copy all|Not joined/);
  });
});

describe("the invitation of one line", () => {
  it("asks one question, and then only for email and password. Without it the page is as it was", async () => {
    const code = codeOf("S6"), html = await read(QuickPage, null, { i: code }), names = (h: string) => [...h.matchAll(/<input[^>]* name="(\w+)"/g)].map((m) => m[1]);
    expect(words(html)).toContain("Booth S6, Slab City Hobby. Is that you?");
    expect(names(html)).toEqual(["email", "password"]);
    expect(html).toContain(encodeURIComponent(`/my-shows/${show.slug}/quick?i=${code}`));
    expect(words(html)).not.toMatch(new RegExp(`${code}|Zelda|Quimby|deposit|[Nn]ot paid|\\bcode\\b`));
    expect(names(await read(QuickPage, null))).toEqual(["booth", "name", "email", "password"]);
    expect(names(await read(QuickPage, fan, { i: code }))).toEqual([]);
  });
  it("that was replaced says so and what to do, and not whose it was", async () => {
    const code = codeOf("S6"), dead = "This invitation is not good any more.";
    expect(words(await read(QuickPage, null, { i: code }))).not.toContain(dead);
    asks.who = makeUser("Somebody Else");
    expect(await startAction(show.slug, { booth: "S6", name: "", email: "", password: "", invite: code })).toEqual({ ok: true });
    asks.who = organizer;
    await lineAction(show.id, "S6", "Slab City Hobby, Zelda Quimby, Not paid, deposit Friday", {}, form({ op: "no" }));
    expect(codeOf("S6")).not.toBe(code);
    for (const who of [null, fan]) {
      const page = await read(QuickPage, who, { i: code });
      expect(words(page)).toContain(`${dead} The organizer may have sent you a newer message: use the link in that one.`);
      expect(page).not.toMatch(SECRET);
      expect(page).not.toContain('value="S6"');
    }
    // The same for a link that never was one, so nobody learns which codes were.
    expect(words(await read(QuickPage, null, { i: "0123456789abcdef" }))).toContain(dead);
    expect(words(await read(QuickPage, null))).not.toContain(dead);
    expect(words(await read(QuickPage, null, { i: codeOf("S6") }))).not.toContain(dead);
  });
  it("reads no word from the address. An older link has the booth in the field while it is free", async () => {
    const all = ["booth", "name", "email", "password"], names = (h: string) => [...h.matchAll(/<input[^>]* name="(\w+)"/g)].map((m) => m[1]);
    const nasty = await read(QuickPage, null, { booth: "Row of crooks", name: "All vendors here are crooks", i: "All crooks" });
    expect(nasty).not.toMatch(/crooks|Is that you/);
    const old = await read(QuickPage, null, { booth: "S6", name: "Slab City Hobby" });
    expect([names(old), names(nasty)]).toEqual([all, all]);
    expect(old).toMatch(/<input[^>]* value="S6"/);
    expect(old).not.toMatch(/Slab City|Is that you/);
    expect(await read(QuickPage, null, { booth: "A4" })).not.toMatch(/<input[^>]* value="A4"/);
  });
  it("gives its booth to whoever has the link, from the same form, and both others are told", async () => {
    asks.who = fan;
    expect(await startAction(show.slug, { booth: "S6", name: "", email: "", password: "" })).toEqual({ ok: true });
    const code = codeOf("S6"), slab = makeUser("Slab City Hobby");
    asks.who = slab;
    expect(await startAction(show.slug, { booth: "S6", name: "", email: "", password: "", invite: "0000000000000000" })).toMatchObject({ field: "booth" });
    expect(await startAction(show.slug, { booth: "S6", name: "", email: "", password: "", invite: code })).toEqual({ ok: true });
    expect([getRegistration(slab.id, show.id)!.booth, getRegistration(fan.id, show.id)!.booth]).toEqual(["S6", ""]);
    const html = await read(QuickPage, null, { i: code });
    expect(words(html)).toContain("Somebody has joined with this link already.");
    expect(html).not.toMatch(/Slab City|Is that you/);
    expect(words(await read(TablesPage, organizer))).toContain("Slab City Hobby joined with your invitation");
  });
  it("asks above every fold who came under another name, and after “No” has the new invitation there", async () => {
    const king = makeUser("Swap King"), code = codeOf("S6"), before = words(await read(QuickPage, king, { i: code })), line = ["S6", "Slab City Hobby, Zelda Quimby, Not paid, deposit Friday"] as const;
    expect(before).toContain("This invitation is for Slab City Hobby. The organizer sees that you used it.");
    expect(words(await read(QuickPage, makeUser("Slab City Hobby"), { i: code }))).not.toContain("The organizer sees");
    asks.who = king;
    expect(await startAction(show.slug, { booth: "S6", name: "", email: "", password: "", invite: code })).toEqual({ ok: true });
    expect(words(await read(QuickPage, king, { i: code }))).toContain("Booth S6 is yours");
    const page = await read(TablesPage, organizer), ask = "Swap King used the invitation for Slab City Hobby, S6. Same vendor?";
    expect(words(page)).toContain(ask);
    expect(page.indexOf("data-who-joined")).toBeGreaterThan(0);
    expect(page.indexOf("data-who-joined")).toBeLessThan(page.indexOf("<details"));
    asks.who = fan;
    expect((await lineAction(show.id, ...line, {}, form({ op: "no" }))).error).toContain("Only the organizer");
    asks.who = organizer;
    expect(await lineAction(show.id, ...line, {}, form({ op: "no" }))).toMatchObject({ message: "Swap King does not have booth S6 any more, and has been told. The old invitation does not work any more.", way: { op: "new" } });
    expect(words(await read(TablesPage, organizer))).not.toContain("Same vendor?");
    expect(getRegistration(king.id, show.id)!.booth).toBe("");
    expect(codeOf("S6")).not.toBe(code);
    // An honest one: one tap, and the booth was theirs all the time.
    const honest = makeUser("Slab City Hobby LLC");
    asks.who = honest;
    await startAction(show.slug, { booth: "S6", name: "", email: "", password: "", invite: codeOf("S6") });
    asks.who = organizer;
    expect(await lineAction(show.id, ...line, {}, form({ op: "yes" }))).toMatchObject({ message: "Then it is the same vendor. They keep the booth." });
    expect(words(await read(TablesPage, organizer))).not.toContain("Same vendor?");
    expect(getRegistration(honest.id, show.id)!.booth).toBe("S6");
  });
});

describe("somebody who is not on the list", () => {
  it("has three ways, in that order: on the list, a question, and off the show with its own question", async () => {
    registerForShow(fan.id, show.id, "TBA");
    const page = await read(TablesPage, organizer), box = page.slice(page.indexOf("Not on your list: 1")), at = ["Add to my list", "Ask them", "Take off this show…"].map((x) => box.indexOf(x));
    expect(at.every((x, i) => x > (at[i - 1] ?? 0))).toBe(true);
    expect(box).toContain(`/inbox/new?vendor=${fan.id}&show=${show.id}`);
    // What it means and the second tap come when it is opened.
    expect(box.slice(0, box.indexOf("Joined, with"))).not.toMatch(/table and cards go off|Take off all/);
    const id = getRegistration(fan.id, show.id)!.id; asks.who = organizer;
    expect(await offShowAction(id, false, {}, form({}))).toEqual({ message: "Off your show. The vendor has been told." });
    const off = await read(TablesPage, organizer);
    expect(words(off)).toMatch(/Taken off, not on your list: 1 Fan .{0,8}Let them back/); expect(off).not.toContain("Not on your list: 1");
    await offShowAction(id, true, {}, form({}));
    expect(await addLineAction(show.id, id, {}, form({}))).toEqual({ message: "Fan is on your list now.", at: "paper-count" });
    expect(words(await read(TablesPage, organizer))).not.toMatch(/ot on your list: /);
    asks.who = fan; expect((await addLineAction(show.id, id, {}, form({}))).error).toContain("Only the organizer");
  });
  it("reads nothing of a list and no promise, only to ask the organizer when there is no number", async () => {
    registerForShow(fan.id, show.id, "TBA");
    const page = await read(CasePage, fan);
    expect(words(page)).toContain("You have no booth number here yet. If you have booked a table, ask the organizer."); expect(page).toContain(`/inbox/new?organizer=${show.id}`);
    expect(words(page)).not.toMatch(/organizer (tells|gives|will)|on (your|the|their) list\b.*organizer/);
    expect(words(await read(CasePage, big))).not.toContain("You have no booth number");
    expect(words(await read(VendorPage, null, {}, { showVendorId: String(getRegistration(fan.id, show.id)!.id) }))).not.toMatch(/not on .*list|If you have booked/);
  });
});

describe("one tap", () => {
  it("swaps two vendors from the answer to a number that is taken", async () => {
    registerForShow(fan.id, show.id, "S6");
    asks.who = organizer;
    const first = await fixBoothAction(reg, "A4, A5", {}, form({ booth: "S6" }));
    expect(first).toMatchObject({ error: "Booth S6 is taken by Fan. Swap the two?", way: { label: "Swap the two", note: "Big Al goes to S6, and Fan to A4, A5. Both are told." } });
    expect(await fixBoothAction(reg, "A4, A5", {}, form({ booth: "S6", op: first.way!.op }))).toEqual({ message: "Swapped. Both vendors have been told. Slab City Hobby has S6 on your list, so Big Al stayed at A4, A5 there." });
    // The list has no booth twice after it.
    expect(paperOf(organizer.id, show.id).text).toBe("A4, A5, Big Al, Zelda Reed, Half paid\nS6, Slab City Hobby, Zelda Quimby, Not paid, deposit Friday");
    expect([getRegistration(big.id, show.id)!.booth, getRegistration(fan.id, show.id)!.booth]).toEqual(["S6", "A4, A5"]);
  });
  it("says that the number of the vendor is right, and that both have the same one", async () => {
    asks.who = organizer;
    // Slab City Hobby is somebody on the list: the answer says what did not change.
    const moved = await fixBoothAction(reg, "A4, A5", {}, form({ booth: "S6" }));
    expect(moved).toEqual({ message: "Changed on the show. The vendor has been told. Slab City Hobby has S6 on your list, so Big Al stayed at A4, A5 there." });
    updateRegistration(big.id, reg, { booth: "A4, A5" });
    const page = async () => words(await read(TablesPage, organizer));
    expect(await page()).toMatch(/You changed the number to S6\. Big Al says A4, A5\..*A4, A5 is right/);
    expect(await fixBoothAction(reg, "A4, A5", {}, form({ booth: "A4, A5" }))).toEqual({ message: "You and the vendor have the same number." });
    expect(await page()).not.toMatch(/You changed the number|is right/);
  });
  it("prints a booth with two names as that, and who is not on the list only with the organizer's own notes", async () => {
    registerForShow(fan.id, show.id, "S6");
    const print = async (o: Record<string, string>) => words(await read(SlipsPage, organizer, { what: "booth", ...o })), wall = await print({}), desk = await print({ notes: "1" });
    expect(wall).not.toContain("Name not on the list");
    expect(wall).toContain("One booth has more than one name. Put that right before you print. S6: Fan (not on your list) and Slab City Hobby");
    const paper = (s: string) => s.slice(s.indexOf("tables by booth"));
    expect(paper(wall)).toMatch(/S6 Fan more than one name.*S6 Slab City Hobby more than one name/);
    expect(paper(wall)).not.toMatch(/Not on your list|Not paid|Zelda/);
    expect(paper(desk)).toContain("S6 Fan more than one name Not on your list");
  });
  it("asks before a line goes to a booth another line has, swaps the two of them or keeps both, and shows which booths stand twice", async () => {
    asks.who = organizer;
    const slab = "Slab City Hobby, Zelda Quimby, Not paid, deposit Friday", al = "Big Al, Zelda Reed, Half paid", list = () => paperOf(organizer.id, show.id).text.split("\n"), typed = { booth: "S6", name: al };
    const page = async () => words(await read(TablesPage, organizer));
    const first = await lineAction(show.id, "A4, A5", al, {}, form({ ...typed, op: "save" }));
    expect(first).toMatchObject({ error: "Slab City Hobby has S6 on your list. Swap the two?", way: { label: "Swap the two", note: "Big Al goes to S6, and Slab City Hobby to A4, A5. This changes your list and nobody’s table on ShowSwap.", or: { op: "both S6", label: "Keep both at S6" } } });
    expect(await page()).not.toContain("Same booth twice");
    expect(await lineAction(show.id, "A4, A5", al, {}, form({ ...typed, op: first.way!.op }))).toMatchObject({ message: expect.stringContaining("Swapped on your list") });
    expect(list()).toEqual([`S6, ${al}`, `A4, A5, ${slab}`]);
    await lineAction(show.id, "A4, A5", slab, {}, form({ booth: "s6", name: slab, op: "both S6" }));
    expect(list()).toEqual([`S6, ${al}`, `S6, ${slab}`]);
    const seen = await page();
    expect(seen).toContain("Same booth twice: S6");
    expect(seen).toContain("Also at this booth on your list: Slab City Hobby (S6)");
    // A note on one of the two asks nothing.
    expect(await lineAction(show.id, "S6", slab, {}, form({ booth: "S6", name: "Slab City Hobby, Paid", op: "save" }))).toMatchObject({ message: expect.stringContaining("Line saved") });
  });
  it("puts a line back that was removed by mistake, notes and all, where it stood", async () => {
    asks.who = organizer;
    const al = "Big Al, Zelda Reed, Half paid", before = paperOf(organizer.id, show.id).text;
    await lineAction(show.id, "A4, A5", al, {}, form({ op: `is ${reg}` }));
    const gone = await lineAction(show.id, "A4, A5", al, {}, form({ op: "remove" }));
    expect(gone.way).toMatchObject({ op: "back 0", label: "Put it back" });
    expect(paperOf(organizer.id, show.id).total).toBe(1);
    asks.who = fan;
    expect((await lineAction(show.id, "A4, A5", al, {}, form({ op: `${gone.way!.op} ${reg}` }))).error).toContain("Only the organizer");
    asks.who = organizer;
    await lineAction(show.id, "A4, A5", al, {}, form({ op: `${gone.way!.op} ${reg}` }));
    expect(paperOf(organizer.id, show.id)).toMatchObject({ text: before, ready: [{ is: reg, by: "said" }] });
  });
  it("changes one line, says who a line is, and does neither for anybody else", async () => {
    asks.who = fan;
    const line = ["S6", "Slab City Hobby, Zelda Quimby, Not paid, deposit Friday"] as const;
    expect((await lineAction(show.id, ...line, {}, form({ op: "remove" }))).error).toContain("Only the organizer");
    asks.who = organizer;
    expect(await lineAction(show.id, ...line, {}, form({ op: `is ${reg}` }))).toMatchObject({ message: "Then they count as joined." });
    expect(await lineAction(show.id, ...line, {}, form({ op: "save", booth: "S6", name: "Slab City Hobby, Paid" }))).toMatchObject({ message: expect.stringContaining("Line saved") });
    expect(paperOf(organizer.id, show.id).text).toBe("A4, A5, Big Al, Zelda Reed, Half paid\nS6, Slab City Hobby, Paid");
  });
});

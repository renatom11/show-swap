import { beforeEach, expect, it, vi } from "vitest";
import { boughtAt, listMyCards, confirmReservation, newsOf, requestReservation, type News, addCardsToCase, carryAlong, getCaseEntry, helpDesk, helpNews, joinHelp, myHelp, openHelp, createShow, createWant, getAlong, getCase, getRegistration, myTable, sentToMe, showTable, tableNews, tableVersion, tablesAt, registerForShow, saveImport, sendAlong, todayIso } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => auth.user }));
vi.mock("@/app/_lib/prices", () => ({ refreshPricesLater: () => {} }));
import { GET, POST } from "./route";

let casey: User, dee: User, vendor: User, slug: string, show: number, list: number, card: number;
const params = () => ({ params: Promise.resolve({ slug }) });
const version = async (ask = "?of=along") => ((await (await GET(new Request(`http://x/shows/${slug}/live${ask}`), params())).json()) as { v: string }).v;
const post = (body: unknown, site = "same-origin") => POST(new Request(`http://x/shows/${slug}/live`, { method: "POST", headers: { "sec-fetch-site": site }, body: typeof body === "string" ? body : JSON.stringify(body) }));
beforeEach(() => {
  freshDb();
  auth.user = null;
  casey = makeUser("Casey"); dee = makeUser("Dee");
  const s = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  slug = s.slug; show = s.id;
  const v = (vendor = makeUser("V"));
  registerForShow(v.id, show, "A1");
  addCardsToCase(v.id, show, saveImport(v.id, "generic", [imported({ name: "Lugia" })]).cardIds, "on_floor");
  card = getCase(getRegistration(v.id, show)!.id)[0].show_card_id;
  list = sendAlong(casey.id, show, [createWant(casey.id, { query: "lugia" }).id]);
  carryAlong(dee.id, show, getAlong(casey.id, show).sent[0].code!);
});

it("takes a tap from the friend's own phone, once however often it is sent, and moves the version on both", async () => {
  auth.user = dee;
  const before = await version(), tap = { who: dee.id, list, row: 0, card, says: "ask" };
  expect((await post(tap)).status).toBe(200);
  expect((await post(tap)).status).toBe(200);
  expect(getAlong(casey.id, show).sent[0].asked).toHaveLength(1);
  const after = await version();
  expect(after).not.toBe(before);
  expect(after).not.toMatch(/Casey|Dee|Lugia/i);
  auth.user = casey;
  expect(await version()).toBe(after);
});
it("refuses other sites, other accounts, nobody, and nonsense, in words where somebody reads them", async () => {
  const tap = { who: dee.id, list, row: 0, card, says: "got" };
  expect((await post(tap)).status).toBe(401);
  auth.user = dee;
  expect((await post(tap, "cross-site")).status).toBe(403);
  auth.user = casey;
  expect((await post(tap)).status).toBe(409);
  expect((await post({ ...tap, who: casey.id })).status).toBe(422);
  auth.user = dee;
  for (const bad of ["", "null", { ...tap, says: "buy" }, { ...tap, list: "1; DROP" }, { ...tap, card: -1 }]) expect([409, 422]).toContain((await post(bad)).status);
  expect(getAlong(casey.id, show).sent[0].got).toEqual([]);
});
it("does not read more than a tap can be, whatever it says about its size", async () => {
  auth.user = dee;
  const tap = { who: dee.id, list, row: 0, card, says: "got", more: "x".repeat(200_000) };
  expect((await post(tap)).status).toBe(413);
  expect(getAlong(casey.id, show).sent[0].got).toEqual([]);
});
it("gives both sides of a table the version that is on their screen, and nobody else one", async () => {
  const booth = getRegistration(vendor.id, show)!.id, at = `?of=table&at=${booth}`;
  const mine = () => tableNews(tablesAt(vendor.id, show), sentToMe(vendor.id, { id: show, timezone: "" } as never));
  auth.user = vendor;
  const empty = await version("?of=table");
  showTable(casey.id, booth, { booth: [card], bag: [] });
  expect(await version("?of=table")).not.toBe(empty);
  expect(await version("?of=table")).toBe(mine());
  auth.user = casey;
  expect(await version(at)).toBe(tableVersion([myTable(casey.id, booth)]));
  auth.user = dee;
  expect(await version(at)).toBe(tableVersion([null]));
  expect(await version("?of=table&at=x")).toBe(tableVersion([null]));
  auth.user = null;
  for (const ask of ["", "?of=along", "?of=table", at]) expect(await version(ask)).toBe("");
});
it("tells a trade night nothing where there is none, in the shape its clock reads", async () => {
  auth.user = casey;
  for (const ask of ["?of=night", "?of=night&room"]) expect(await (await GET(new Request(`http://x/shows/${slug}/live${ask}`), params())).json()).toEqual({ v: "", left: 0, round: 0 });
});
it("takes a helper's tap for the table it was tapped at, moves both phones, and shows the code of a card they marked", async () => {
  openHelp(vendor.id, show);
  joinHelp(casey.id, show, myHelp(vendor.id, show)!.code!.code);
  const help = helpDesk(casey.id, show)!.id, tap = { who: casey.id, help, act: "sold", ref: card, say: "", sure: false, tap: "t1", ageMs: 0 };
  auth.user = vendor;
  const theirs = await version("?of=table");
  expect(theirs.endsWith(helpNews(vendor.id, show))).toBe(true);
  auth.user = dee;
  expect((await post(tap)).status).toBe(409);
  expect((await post({ ...tap, who: dee.id })).status).toBe(422);
  expect(await version("?of=help")).toBe("");
  const give = async () => { const r = await GET(new Request(`http://x/shows/${slug}/live?of=help&give=${card}`), params()); return { status: r.status, body: (await r.json()) as { state?: string; code?: string } }; };
  expect((await give()).status).toBe(409);
  auth.user = casey;
  expect((await give()).status).toBe(409);
  const mine = await version("?of=help");
  expect((await post(tap, "cross-site")).status).toBe(403);
  for (const bad of [{ ...tap, act: "remove" }, { ...tap, act: "price" }, { ...tap, act: undefined }, { ...tap, help: help + 9 }, { ...tap, ref: "1; DROP" }]) expect((await post(bad)).status, JSON.stringify(bad)).toBe(422);
  expect(getCaseEntry(card)!.status).toBe("available");
  expect((await post(tap)).status).toBe(200);
  expect((await post(tap)).status).toBe(200);
  expect(getCaseEntry(card)!.status).toBe("sold");
  expect(await version("?of=help")).not.toBe(mine);
  expect(await version("?of=help")).not.toMatch(/Casey|Lugia/i);
  expect(await give()).toMatchObject({ status: 200, body: { state: "code", handover_id: 0 } });
  auth.user = vendor;
  expect(await version("?of=table")).not.toBe(theirs);
});
it("gives a number to whoever takes one, tells only them, and shows the table numbers without names", async () => {
  const booth = getRegistration(vendor.id, show)!.id, read = async (ask: string) => (await GET(new Request(`http://x/shows/${slug}/live${ask}`), params())).text();
  auth.user = casey;
  expect(JSON.parse(await read("?of=line"))).toEqual({ v: "", numbers: [] });
  const took = await (await post({ who: casey.id, line: booth, say: "take" })).json() as { ok: boolean; v: string; numbers: { id: number; number: number }[] };
  expect(took).toMatchObject({ ok: true, numbers: [{ number: 1, state: "waiting", before: 0 }] });
  expect(JSON.parse(await read(`?of=line&v=${took.v}`))).toMatchObject({ same: true });
  auth.user = dee;
  expect(JSON.parse(await read("?of=line")).numbers).toEqual([]);
  expect((await post({ who: dee.id, line: took.numbers[0].id, say: "leave" })).status).toBe(422);
  expect((await post({ who: dee.id, free: 1, say: "free", tap: "x" })).status).toBe(422);
  auth.user = vendor;
  expect(await read("?of=table")).toMatch(/"waiting":1,"next":1/);
  expect(await read("?of=table")).not.toMatch(/Casey/);
  expect((await post({ who: vendor.id, free: 1, say: "free", tap: "x", ageMs: 0 })).status).toBe(200);
  auth.user = casey;
  expect(JSON.parse(await read("?of=line")).numbers[0].state).toBe("called");
});
it("tells a phone what is new for its owner with what it asks anyway, nothing while nothing is, and nobody else", async () => {
  const news = async (ask: string) => ((await (await GET(new Request(`http://x/shows/${slug}/live${ask}`), params())).json()) as { news?: News | null }).news;
  const r = requestReservation(casey.id, card).id, v = encodeURIComponent(newsOf(casey.id).v);
  auth.user = casey;
  for (const of of ["line", "table", "meet"]) expect(await news(`?of=${of}&n=${v}`), of).toBeNull();
  // A page from before this was there does not ask.
  expect(await news("?of=line")).toBeUndefined();
  confirmReservation(vendor.id, r);
  for (const of of ["line", "table", "meet"]) expect((await news(`?of=${of}&n=${v}`))!.holds.map((h) => h.text), of).toEqual([expect.stringMatching(/^V is holding Lugia/)]);
  auth.user = dee;
  expect((await news(`?of=line&n=${v}`))!.holds).toEqual([]);
  // Somebody else can't put it away.
  const id = newsOf(casey.id).holds[0].id;
  expect((await post({ who: dee.id, seen: [id] })).status).toBe(200);
  expect(newsOf(casey.id).holds).toHaveLength(1);
  auth.user = casey;
  expect((await post({ who: dee.id, seen: [id] })).status).not.toBe(200);
  expect((await post({ who: casey.id, seen: [id, "x", -1] })).status).toBe(200);
  expect(newsOf(casey.id)).toMatchObject({ holds: [], alerts: 0 });
});
it("“Add to my cards” writes the purchase down first when it has not arrived yet, and adds the card once", async () => {
  auth.user = casey;
  const add = { who: casey.id, bought: card, say: "add", tap: "abcdefgh1234", n: 3, ageMs: 60_000 };
  const a = (await (await post(add)).json()) as { card: number }, b = (await (await post(add)).json()) as { card: number };
  expect((await post({ ...add, say: "bought" })).status).toBe(200);
  expect([a.card > 0, b.card === a.card, boughtAt(casey.id, show).map((x) => [x.copies, x.card_id])]).toEqual([true, true, [[3, a.card]]]);
  expect(listMyCards(casey.id).map((c) => [c.name, c.quantity, c.cert_number])).toEqual([["Lugia", 3, ""]]);
  auth.user = dee;
  expect((await post({ ...add, who: dee.id })).status).toBe(200);
  expect(listMyCards(dee.id)).toHaveLength(1);
  auth.user = null;
  expect((await post(add)).status).toBe(401);
});

// "For whom?" beside a card that is put aside for somebody at the table: one tap as before, a word that only the people behind the table read, and gone the same day.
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
import HoldsPage from "@/app/reservations/page";
import PackPage from "@/app/my-shows/[slug]/pack/page";
import CasePage from "@/app/my-shows/[slug]/page";
import { asideAction, setCardAction } from "@/app/my-shows/actions";
import { GET as SOLD } from "@/app/my-shows/[slug]/sold.csv/route";
import { GET as CARDS } from "@/app/account/cards.csv/route";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import HelpPage from "@/app/shows/[slug]/help/page";
import ShowPage from "@/app/shows/[slug]/page";
import VendorPage from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import { asideLine } from "@/lib/aside-words";
import * as D from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { HelpAct } from "@/lib/helping/words";
import type { Show, User } from "@/lib/types";

let org: User, fern: User, dee: User, marco: User, walt: User, show: Show, reg: number, gem: number, five: number, n = 0;
type Page = (p: unknown) => Promise<ReactNode>;
async function html(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
}
const words = (h: string) => h.replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
const open = (page: unknown, who: User | null, params = {}, search = {}) => { asks.who = who; return (page as Page)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(search) }).then(html); };
const holds = (who = fern) => open(HoldsPage, who, {}, { tab: "requests" });
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const say = (card: number, o: Record<string, string>, id = 0, who = fern) => { asks.who = who; return asideAction(card, "say", id, {}, form(o)); };
const go = (card: number, id: number, who = fern) => { asks.who = who; return asideAction(card, "go", id, {}, form({})); };
const help = (who: User, act: HelpAct, ref: number, what = "", tap = `t${++n}`) => D.helpAct(who.id, { help: D.helpDesk(who.id, show.id)!.id, act, ref, say: what, sure: true, tap, ageMs: 0 });
const seen = (who: User, card = gem) => (D.helpDesk(who.id, show.id)!.cards.find((c) => c.id === card)!.aside_for ?? []).map(asideLine);
const mine = (card = gem) => D.asidesIn(reg, show, fern.id).get(card) ?? [];
const held = () => D.getCase(reg).find((c) => c.show_card_id === five)!.held;
const status = (card = gem) => D.getCaseEntry(card)!.status;
const at = (time: string) => vi.setSystemTime(new Date(`2030-05-31T${time}:00-04:00`));
/** Whether the word stands anywhere in the database. */
const kept = (word: RegExp) => (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).filter(({ name }) => word.test(JSON.stringify(getDb().prepare(`SELECT * FROM "${name}"`).all()))).map((t) => t.name);
const join = (who: User) => { D.openHelp(fern.id, show.id); D.joinHelp(who.id, show.id, D.myHelp(fern.id, show.id)!.code!.code); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-31T14:05:00-04:00") });
  freshDb();
  [org, fern, dee, marco, walt] = ["Org", "Fern", "Dee", "Marco", "Walt"].map((x) => makeUser(x));
  show = D.createShow(org.id, { name: "Big Show", starts_on: "2030-05-31", ends_on: "2030-06-01", timezone: "America/Detroit" });
  D.setShowHours(org.id, show.id, [{ opens: 600, closes: 1080 }, { opens: 600, closes: 1080 }]);
  D.registerForShow(fern.id, show.id, "G14");
  reg = D.getRegistration(fern.id, show.id)!.id;
  D.addCardsToCase(fern.id, show.id, [D.createCard(fern.id, { name: "Moonbreon", intent: "for_sale" }).id, D.createCard(fern.id, { name: "Pikachu", intent: "for_sale", quantity: 5 }).id]);
  getDb().prepare("UPDATE show_cards SET updated_at = '2030-05-31T12:00:00.000Z'").run();
  [gem, five] = ["Moonbreon", "Pikachu"].map((x) => D.getCase(reg).find((c) => c.name === x)!.show_card_id);
  join(dee); join(marco);
});
afterEach(() => { vi.useRealTimers(); });

describe("a word between the people at the table", () => {
  it("Dee puts a card aside, Marco reads for whom and sells it without Fern", async () => {
    help(dee, "aside", gem, "60 red cap");
    expect(seen(marco)).toEqual(["For: red cap, back at 3:05 PM. Dee, 2:05 PM"]);
    expect(seen(dee)).toEqual(["For: red cap, back at 3:05 PM. You, 2:05 PM"]);
    const page = words(await holds());
    expect(page).toContain("Put aside at your table");
    expect(page).toContain("For: red cap, back at 3:05 PM. Dee, 2:05 PM");
    expect(page).not.toContain("Nobody has asked yet");
    help(marco, "sold", gem, "aside");
    expect([status(), kept(/red cap/i)]).toEqual(["sold", []]);
    expect(JSON.stringify(D.myHelp(fern.id, show.id)!.done)).not.toMatch(/red cap/i);
  });
  it("is one tap for the vendor, and what is written after it can stay empty", async () => {
    asks.who = fern;
    expect((await setCardAction(gem, { status: "reserved" })).ok).toBe(true);
    expect([status(), mine(), kept(/red cap/)]).toEqual(["reserved", [], []]);
    expect(words(await holds())).toContain("Put aside at your table");
    expect((await say(gem, { word: "", back: "" })).error).toBeUndefined();
    expect((await say(gem, { word: "Red cap", back: "close" })).said).toBe("Saved.");
    expect(seen(dee)).toEqual(["For: Red cap, back before closing. Fern, 2:05 PM"]);
    // Another word, and the time stays.
    await say(gem, { word: "blue bag", back: "keep" }, mine()[0].id);
    expect(mine().map(asideLine)).toEqual(["For: blue bag, back before closing. You, 2:05 PM"]);
    await say(gem, { word: "blue bag", back: "" }, mine()[0].id);
    expect(mine()[0].back).toBe("");
    expect(await open(CasePage, fern)).toContain("blue bag");
    await go(gem, mine()[0].id);
    expect([status(), kept(/red cap|blue bag/i)]).toEqual(["available", []]);
  });
  it("a card the vendor put aside without a word is still the vendor’s to sell", () => {
    D.setStatus(fern.id, gem, "reserved");
    expect(() => help(dee, "sold", gem)).toThrow(/has put Moonbreon aside. Ask first/);
  });
  it("one tap that is sent twice is one, and nobody else can write, sell or let go", async () => {
    help(dee, "aside", five, " red cap", "same"); help(dee, "aside", five, " red cap", "same");
    expect([held(), mine(five)]).toEqual([1, [expect.objectContaining({ word: "red cap" })]]);
    const id = mine(five)[0].id;
    for (const who of [walt, dee, org]) for (const r of [await say(five, { word: "x" }, id, who), await go(five, id, who)]) expect(r.error).toBeTruthy();
    asks.who = walt;
    expect((await setCardAction(five, { status: "sold" }, true, { saw: 5, hold: `note ${id}` })).ok).toBe(false);
    expect(mine(five)).toHaveLength(1);
  });
  it.each([["555 123 4567", /No phone number/], ["the loud idiot", /speaks badly/], ["x".repeat(41), /40 letters/]])("refuses %s", async (word, why) => {
    D.setStatus(fern.id, gem, "reserved");
    expect((await say(gem, { word })).error).toMatch(why);
    expect(() => help(dee, "aside", five, ` ${word}`)).toThrow(why);
    expect([mine(), held()]).toEqual([[], 0]);
  });
});

describe("the packing list", () => {
  const item = (card: number) => D.packList(fern.id, show.id).items.find((i) => i.show_card_id === card)!;
  it("has it under “Still promised”, with the name, the time and who promised it, and to the show too", async () => {
    help(dee, "aside", gem, "60 lady with stroller");
    const line = "For: lady with stroller, back at 3:05 PM. Dee, 2:05 PM";
    const home = words(await open(PackPage, fern, {}, { way: "home" }));
    expect(home).toMatch(new RegExp(`Still promised to someone.*Moonbreon.*${line}.*On the floor.*Pikachu`));
    const out = words(await open(PackPage, fern));
    expect(out).toContain(line);
    expect(out).not.toContain("You marked it on hold");
  });
  it("without a word it is promised as well, and each of several copies says its own", async () => {
    D.setStatus(fern.id, gem, "reserved");
    expect(item(gem)).toMatchObject({ put: 1, reasons: ["You marked it on hold"] });
    expect(words(await open(PackPage, fern, {}, { way: "home" }))).toMatch(/Still promised to someone.*Moonbreon.*You marked it on hold/);
    help(dee, "aside", five, " red cap"); help(marco, "aside", five, " blue bag");
    D.setAside(fern.id, five, 3);
    expect(item(five)).toMatchObject({ put: 3, aside: 3, reasons: ["For: red cap. Dee, 2:05 PM", "For: blue bag. Marco, 2:05 PM", "You put one more aside"] });
  });
  it("Holds tells the same card in three conditions apart", async () => {
    getDb().prepare("UPDATE cards SET condition = 'LP' WHERE name = 'Moonbreon'").run();
    getDb().prepare("INSERT INTO shop_marks (card_id, owner_id, sku, place) SELECT id, owner_id, 'KC-103-LP', '' FROM cards WHERE name = 'Moonbreon'").run();
    help(dee, "aside", gem, " red cap");
    expect(words(await holds())).toMatch(/Moonbreon LP · KC-103-LP For: red cap/);
  });
});

describe("who thinks of leaving the table", () => {
  it("reads that somebody is due, with their word: My case, each choice, the helpers, and the end of the day", async () => {
    at("20:55");
    D.setShowHours(org.id, show.id, [{ opens: 600, closes: 1320 }, { opens: 600, closes: 1080 }]);
    const good = () => D.myAway(fern.id, show.id)!;
    expect(good().forecast!.line).toBe("Good time: nobody is due for the next hour.");
    help(dee, "aside", gem, "30 green hoodie");
    help(dee, "aside", five, "close blue bag");
    expect(good().forecast!.line).toBe("Good time: nobody is due for 30 minutes. Green hoodie is due at 9:25 PM for the Moonbreon.");
    expect(good().forecast!.options.map((o) => o.cost)).toEqual(["nobody due", "nobody due", "Green hoodie, 9:25 PM", "Green hoodie, 9:25 PM"]);
    expect([...good().done.due].sort()).toEqual(["Blue bag, before closing", "Green hoodie, 9:25 PM"]);
    const { due, minutes } = D.helpDesk(marco.id, show.id)!;
    expect([due.soon, minutes.map((m) => due.by[m])]).toEqual([["Green hoodie, 9:25 PM"], minutes.map((m) => (m >= 30 ? "Green hoodie, 9:25 PM" : ""))]);
    D.tapAway(fern.id, show.id, { op: "away", minutes: 45, tap: "gone", ageMs: 0 });
    for (const who of [walt, org, null]) expect(words(await open(VendorPage, who, { showVendorId: String(reg) }))).not.toMatch(/hoodie|9:25 PM/i);
    at("22:30");
    expect(D.helpDesk(marco.id, show.id)?.due.soon ?? []).toEqual([]);
  });
});

describe("who never reads it", () => {
  it("nobody signed out, no visitor, no organizer, no list: neither the word nor the time", async () => {
    help(dee, "aside", gem, "60 red cap");
    help(dee, "aside", five, "120 lady with stroller");
    const secret = /red cap|stroller|3:05|4:05/i;
    for (const who of [null, walt, org]) {
      const card = await open(CardPage, who, { showCardId: String(gem) });
      expect(words(card)).toMatch(/holding it for some(one|body)/);
      for (const page of [card, await open(CardPage, who, { showCardId: String(five) }), await open(VendorPage, who, { showVendorId: String(reg) }), await open(ShowPage, who)]) expect(page).not.toMatch(secret);
      if (who) { expect(await open(HelpPage, who, {}, { table: "1" })).not.toMatch(secret); expect(await holds(who)).not.toMatch(secret); }
    }
    asks.who = fern;
    for (const get of [SOLD, CARDS]) {
      const r = await (get as unknown as (q: Request, c: unknown) => Promise<Response>)(new Request(`https://cards.example/x?all=1`), { params: Promise.resolve({ slug: show.slug }) });
      expect(r.status).toBe(200);
      expect(await r.text()).not.toMatch(/red cap|stroller/i);
    }
    expect([D.helpingNews(dee.id, show.id), D.helpNews(fern.id, show.id)].join()).not.toMatch(secret);
    expect(kept(/red cap|stroller/i)).toEqual(["aside_words"]);
  });
  it("no helper who stopped, and none of the next day", () => {
    help(dee, "aside", gem, "60 red cap");
    D.stopHelp(fern.id, D.helpDesk(marco.id, show.id)!.id);
    expect(D.helpDesk(marco.id, show.id)).toBeNull();
    vi.setSystemTime(new Date("2030-06-01T10:30:00-04:00"));
    join(walt);
    expect([seen(walt), seen(dee), mine()]).toEqual([[], [], []]);
  });
});

describe("when it goes", () => {
  it("of five copies one is aside and four stay for sale, and the next day the words are gone", () => {
    help(dee, "aside", five, "30 red cap");
    expect([status(five), held()]).toEqual(["available", 1]);
    help(marco, "sold", five, "5");
    expect([D.getCaseEntry(five)!.quantity, held(), mine(five).length]).toEqual([4, 1, 1]);
    help(marco, "sold", five, `4 aside${mine(five)[0].id}`);
    expect([D.getCaseEntry(five)!.quantity, held(), mine(five).length, kept(/red cap/)]).toEqual([3, 0, 0, []]);
    help(dee, "aside", five, "30 blue bag"); help(dee, "aside", gem, "close red cap");
    at("18:00");
    expect([mine(five), mine(), seen(dee)]).toEqual([[], [], []]);
    D.sweepAside();
    expect([kept(/red cap|blue bag/), status(), held()]).toEqual([[], "reserved", 1]);
  });
  it("keeps the words of the others when one of several goes", async () => {
    help(dee, "aside", five, " red cap"); help(marco, "aside", five, " blue bag"); D.setAside(fern.id, five, 3);
    await go(five, mine(five).find((x) => x.word === "red cap")!.id);
    expect([held(), mine(five).map((x) => x.word)]).toEqual([2, ["blue bag"]]);
    // One without a word goes first.
    D.setAside(fern.id, five, 1);
    expect(mine(five).map((x) => x.word)).toEqual(["blue bag"]);
    asks.who = fern;
    expect((await setCardAction(five, { status: "sold" }, true, { saw: 5, hold: `note ${mine(five)[0].id}` })).ok).toBe(true);
    expect([D.getCaseEntry(five)!.quantity, held(), mine(five)]).toEqual([4, 0, []]);
  });
  it("nothing ends by itself: the vendor is asked", async () => {
    help(dee, "aside", gem, "30 red cap");
    expect(words(await open(CasePage, fern))).not.toContain("was due");
    at("14:40");
    expect(words(await open(CasePage, fern))).toContain("Red cap was due at 2:35 PM. Let it go?");
    expect([status(), mine()[0].due]).toEqual(["reserved", true]);
  });
  it("offers no time after the doors close", () => {
    expect(D.backTimes(show)).toEqual(["30", "60", "120", "close"]);
    at("17:10");
    expect(D.backTimes(show)).toEqual(["30", "close"]);
    expect(() => help(dee, "aside", gem, "120 red cap")).toThrow(/closes before that/);
    expect(status()).toBe("available");
  });
  it("comes back with “Undo” of “Take out”, and waits nowhere after the day", () => {
    help(dee, "aside", gem, "60 red cap");
    const card = D.getCaseEntry(gem)!.id;
    D.removeFromCase(fern.id, gem);
    expect(kept(/red cap/)).toEqual(["out_links"]);
    D.backIntoCase(fern.id, show.id, [card]);
    expect([status(), mine().map((x) => x.word)]).toEqual(["reserved", ["red cap"]]);
    D.removeFromCase(fern.id, gem);
    at("18:00"); D.sweepAside();
    expect(kept(/red cap/)).toEqual([]);
  });
});

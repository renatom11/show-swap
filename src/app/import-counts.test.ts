// A new file while the table sells: whether it knows of the sales, a quantity of 0, and "One fewer, not sold here".
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { oneFewerAction, quickEditCard } from "@/app/cards/actions";
import { Changes } from "@/app/cards/import/Changes";
import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import type { ImportPreview, ImportSaved } from "@/app/cards/import/types";
import { addCardsToCase, confirmReservation, createShow, fileListsOf, getCase, getRegistration, listMyCards, registerForShow, requestReservation, searchShow, setStatus, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";

let fern: User, fan: User, show: Show;
const post = async <T,>(to: (r: Request) => Promise<Response>, body: object) => (await to(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify(body) }))).json() as Promise<T>;
type Stock = Record<string, number>;
const HEAD = "SKU,Name,Set,Number,Condition,Quantity";
const csv = (stock: Stock) => [HEAD, ...Object.entries(stock).map(([name, n], i) => `KC-${i + 1},${name},Set,${i + 1},NM,${n}`)].join("\n");
const check = (stock: Stock) => post<ImportPreview>(preview, { csv: csv(stock) });
const load = (stock: Stock, more: object = {}) => post<ImportSaved>(save, { csv: csv(stock), source: "generic", ...more });
const card = (name: string) => listMyCards(fern.id, { q: name }).find((c) => c.name === name && !c.copy_of)!;
const have = (name: string) => card(name).quantity;
const entry = (name: string) => getCase(getRegistration(fern.id, show.id)!.id).find((e) => e.id === card(name).id);
const bring = (...names: string[]) => addCardsToCase(fern.id, show.id, names.map((n) => card(n).id));
const sell = (name: string, n = 1) => { for (let i = 0; i < n; i++) setStatus(fern.id, entry(name)!.show_card_id, "sold"); };
const changes = (p: ImportPreview, said: "yes" | "no" | "") => p.changes.rows.filter((r) => r.now[said] !== r.was).map((r) => `${r.name}: ${r.was} → ${r.now[said]}`);
const visitors = () => searchShow(show.id, {}).map((c) => c.name).sort();

beforeEach(() => {
  freshDb();
  [fern, fan] = [makeUser("Fern"), makeUser("Fan")];
  show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(fern.id, show.id, "F7");
  asks.who = fern;
});

describe("does the file know what the table sold", () => {
  const start = async (stock: Stock = { Charizard: 6 }, sold = 2) => { await load(stock); bring(...Object.keys(stock)); sell(Object.keys(stock)[0], sold); };

  it("asks once, with an example, and shows what each answer does", async () => {
    await start({ Charizard: 6, Mew: 4, Muk: 3 });
    const p = await check({ Charizard: 5, Mew: 2, Muk: 3 });
    expect(p.sales).toEqual({ n: 2, said: "", example: "Charizard: 6 before, 2 sold here, file says 5." });
    expect(changes(p, "yes")).toEqual(["Charizard, NM, KC-1: 4 → 5", "Mew, NM, KC-2: 4 → 2"]);
    expect(changes(p, "no")).toEqual(["Charizard, NM, KC-1: 4 → 3", "Mew, NM, KC-2: 4 → 2"]);
    expect(changes(p, "")).toEqual(["Mew, NM, KC-2: 4 → 2"]);
    expect(p.changes.total).toEqual({ yes: { n: 2, inCase: 2 }, no: { n: 2, inCase: 2 }, "": { n: 1, inCase: 1 } });
    expect(have("Charizard")).toBe(4); // reading saves nothing
  });
  it("no: the table's sales come off the file, 3 leaves 1 and 5 leaves 3", async () => {
    await start();
    await load({ Charizard: 3 }, { sales: "no" });
    expect(have("Charizard")).toBe(1);
    freshDb(); [fern, fan] = [makeUser("Fern"), makeUser("Fan")]; asks.who = fern;
    show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: todayIso(), timezone: "UTC" }); registerForShow(fern.id, show.id, "F7");
    await start();
    await load({ Charizard: 5 }, { sales: "no" });
    expect(have("Charizard")).toBe(3);
  });
  it("after a no they stay open for the next file, and only a yes settles them", async () => {
    await start();
    await load({ Charizard: 5 }, { sales: "no" });
    expect(have("Charizard")).toBe(3);
    await load({ Charizard: 5 }, { sales: "no" }); // the same file twice
    expect(have("Charizard")).toBe(3);
    sell("Charizard");
    const next = await check({ Charizard: 4 });
    expect(next.sales).toMatchObject({ n: 3, said: "no" }); // the last answer is there, and can be changed
    await load({ Charizard: 4 }, { sales: "no" });
    expect(have("Charizard")).toBe(1);
    await load({ Charizard: 1 }, { sales: "yes" });
    expect(have("Charizard")).toBe(1);
    expect((await check({ Charizard: 2 })).sales).toBeNull(); // settled
    await load({ Charizard: 2 });
    expect(have("Charizard")).toBe(2);
  });
  it("nothing is chosen for a new file: not the last answer, not “not sure”, and without an answer nothing is saved", async () => {
    await start({ Charizard: 6, Mew: 4 });
    await load({ Charizard: 5, Mew: 4 }, { sales: "no" });
    const file = { Charizard: 4, Mew: 1 }, p = await check(file);
    const page = (said: "yes" | "no" | "" | null) => renderToStaticMarkup(createElement(Changes, { preview: p, said, onSaid: () => {}, zero: false, onZero: () => {} }));
    expect(page(null)).toContain("Last time: No.");
    expect(page(null)).not.toMatch(/aria-pressed="true"|→|quantit(y|ies) change/);
    expect(page("")).toMatch(/aria-pressed="true"[^>]*>I’m not sure/);
    expect(page("no")).toContain("2 quantities change");
    for (const more of [{}, { sales: "maybe" }]) {
      const r = await save(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify({ csv: csv(file), source: "generic", ...more }) }));
      expect([r.status, (await r.json()).error]).toEqual([409, expect.stringMatching(/already taken off/)]);
    }
    expect([have("Charizard"), have("Mew")]).toEqual([3, 4]);
    await load(file, { sales: "yes" });
    expect([have("Charizard"), have("Mew")]).toEqual([4, 1]);
  });
  it("a sheet that was changed by hand counts, and one that was not changed takes the sale off without a question", async () => {
    await start({ Charizard: 3 }, 1);
    const old = await check({ Charizard: 3 });
    expect([old.sales, changes(old, "yes"), changes(old, "no")]).toEqual([null, [], []]);
    await load({ Charizard: 3 }, { sales: "yes" });
    expect(have("Charizard")).toBe(2);
    expect((await check({ Charizard: 2 })).sales).toMatchObject({ n: 1 });
    await load({ Charizard: 2 }, { sales: "yes" });
    expect(have("Charizard")).toBe(2);
  });
  it("a card that was sold as a whole stays sold, whatever they say", async () => {
    await start({ Charizard: 1, Mew: 2 }, 1);
    for (const sales of ["yes", "no", ""]) {
      expect((await check({ Charizard: 1, Mew: 2 })).sales).toBeNull();
      await load({ Charizard: 1, Mew: 2 }, { sales });
      expect(entry("Charizard")).toMatchObject({ status: "sold" });
    }
  });
  it("not sure: the smaller number, and the site asks to count these at the table", async () => {
    await start({ Charizard: 6, Mew: 4 });
    const saved = await load({ Charizard: 5, Mew: 3 }, { sales: "" });
    expect([have("Charizard"), saved.look]).toEqual([4, 0]);
    expect(saved.count).toEqual({ n: 1, cards: [{ id: card("Charizard").id, name: "Charizard", about: "Set · #1 · NM · KC-1", quantity: 4, words: "Your file: 5. Sold at your table: 2. Saved as 4." }] });
    expect(fileListsOf(fern.id).look.size).toBe(1);
    // They count five: the file knew, so the next one is not asked about them.
    expect(await quickEditCard(card("Charizard").id, { quantity: 5 })).toMatchObject({ ok: true });
    expect([have("Charizard"), fileListsOf(fern.id).look.size]).toEqual([5, 0]);
    expect((await check({ Charizard: 4, Mew: 3 })).sales).toBeNull();
  });
  it("not sure, and none is there: it is out of the case. Other cards do not take a 0", async () => {
    await start({ Charizard: 6, Mew: 4 });
    await load({ Charizard: 2, Mew: 4 }, { sales: "" });
    expect(await quickEditCard(card("Charizard").id, { quantity: 0 })).toMatchObject({ ok: true });
    expect([have("Charizard"), visitors()]).toEqual([0, ["Mew"]]);
    expect(await quickEditCard(card("Mew").id, { quantity: 0 })).toMatchObject({ ok: false });
  });
  it("no, and none is left: visitors do not find it any more", async () => {
    await start({ Charizard: 3, Mew: 1 });
    await load({ Charizard: 2, Mew: 1 }, { sales: "no" });
    expect([have("Charizard"), visitors()]).toEqual([0, ["Mew"]]);
  });
  it("whoever never sold here, or brings a first file, is not asked", async () => {
    expect((await check({ Charizard: 6 })).sales).toBeNull();
    await load({ Charizard: 6 });
    const p = await check({ Charizard: 5 });
    expect([p.sales, changes(p, "")]).toEqual([null, ["Charizard, NM, KC-1: 6 → 5"]]);
    expect((await check({ Charizard: 6 })).changes.rows).toEqual([]);
  });
  it("a copy on hold never disappears silently", async () => {
    await start({ Charizard: 6 });
    const r = requestReservation(fan.id, entry("Charizard")!.show_card_id);
    confirmReservation(fern.id, r.id);
    const p = await check({ Charizard: 2 });
    expect(p.changes.rows).toMatchObject([{ was: 4, now: { yes: 2, no: 1, "": 2 }, promised: 1 }]);
    await load({ Charizard: 2 }, { sales: "no" });
    expect(have("Charizard")).toBe(1);
    expect(getDb().prepare("SELECT status FROM reservations").all()).toEqual([{ status: "confirmed" }]);
  });
  it("4,000 rows: one question, the cards in the case first, and no more rows written than cards", async () => {
    const big = (n: number): Stock => Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`Card ${i}`, n]));
    await load(big(4)); bring("Card 3999"); sell("Card 3999", 2);
    const p = await check(big(3));
    expect(p.sales).toMatchObject({ n: 2 });
    expect([p.changes.rows.length, p.changes.rows[0].name, p.changes.total.no]).toEqual([1000, "Card 3999, NM, KC-4000", { n: 4000, inCase: 1 }]);
    expect((await load(big(3), { sales: "no" })).updated).toBe(4000);
    expect([have("Card 3999"), have("Card 7")]).toEqual([1, 3]);
  }, 60_000);
});

describe("quantity 0", () => {
  const start = async () => { await load({ Iono: 2, Mew: 4, Muk: 1, Abra: 1, Onix: 1, Lugia: 3 }); bring("Iono", "Mew", "Lugia"); };
  const later = { Iono: 0, Mew: 4, Muk: 1, Abra: 1, Onix: 1, Lugia: 3 };
  it("takes the card out of the case, and it stays in My cards", async () => {
    await start();
    const p = await check(later);
    expect(p.zero).toEqual({ n: 1, inCase: 1, often: false, names: ["Iono, NM, KC-1"], promised: [] });
    expect([p.warnings, p.notInFile.count, p.count]).toEqual([[], 0, 5]);
    await load(later, { zero: true });
    expect([visitors(), have("Iono"), entry("Iono")]).toEqual([["Lugia", "Mew"], 0, undefined]);
    expect((await check(later)).zero).toBeNull(); // the next file says nothing new
    await load({ ...later, Iono: 2 });
    expect(have("Iono")).toBe(2);
  });
  it("without the tick nothing happens to it", async () => {
    await start();
    await load(later, { zero: false });
    expect([visitors(), have("Iono")]).toEqual([["Iono", "Lugia", "Mew"], 2]);
  });
  it("one on hold is left out and named", async () => {
    await start();
    confirmReservation(fern.id, requestReservation(fan.id, entry("Iono")!.show_card_id).id);
    expect((await check(later)).zero).toMatchObject({ n: 1, names: [], promised: [{ name: "Iono, NM, KC-1", n: 1 }] });
    await load(later, { zero: true });
    expect([have("Iono"), visitors().includes("Iono"), getDb().prepare("SELECT status FROM reservations").all()]).toEqual([1, true, [{ status: "confirmed" }]]);
  });
  it("more than one row in five: it asks instead", async () => {
    await start();
    expect((await check({ ...later, Muk: 0 })).zero).toMatchObject({ n: 2, inCase: 1, often: true });
  });
  it("of a card that is not here the row is skipped, and that is said", async () => {
    await start();
    const p = await check({ Iono: 2, Mew: 4, Muk: 1, Abra: 1, Onix: 1, Lugia: 3, Zubat: 0 });
    expect([p.zero, p.warnings, p.flagged]).toEqual([null, ["Zubat has quantity 0 and is not here, so it was skipped"], 1]);
    await load({ Iono: 2, Mew: 4, Muk: 1, Abra: 1, Onix: 1, Lugia: 3, Zubat: 0 }, { zero: true });
    expect(listMyCards(fern.id, { q: "Zubat" })).toEqual([]);
  });
});

describe("one fewer, not sold here", () => {
  it("5 is 4, no sale is counted, and the next file is not asked about that copy", async () => {
    await load({ Charizard: 5 }); bring("Charizard");
    const id = card("Charizard").id, r = await oneFewerAction(id, 5);
    expect(r).toEqual({ ok: true, message: "4 copies now", fewer: { id, n: 4 } });
    expect(await oneFewerAction(id, 5)).toMatchObject({ ok: false }); // a second tap on the old page
    expect([have("Charizard"), getDb().prepare("SELECT COUNT(*) AS n FROM cards WHERE copy_of IS NOT NULL").get()]).toEqual([4, { n: 0 }]);
    const p = await check({ Charizard: 4 });
    expect([p.sales, p.changes.rows]).toEqual([null, []]);
    await load({ Charizard: 4 });
    expect(have("Charizard")).toBe(4);
    expect(await oneFewerAction(id, 4, true)).toMatchObject({ ok: true, message: "5 copies now" });
    expect(have("Charizard")).toBe(5);
  });
  it("not for the only one, and not when every copy is promised", async () => {
    await load({ Charizard: 2, Mew: 1 }); bring("Charizard");
    expect(await oneFewerAction(card("Mew").id, 1)).toMatchObject({ ok: false });
    const other = makeUser("Other");
    for (const u of [fan, other]) confirmReservation(fern.id, requestReservation(u.id, entry("Charizard")!.show_card_id).id);
    expect(await oneFewerAction(card("Charizard").id, 2)).toMatchObject({ ok: false, message: "Every copy is promised to somebody. Answer that first" });
    expect(have("Charizard")).toBe(2);
  });
});

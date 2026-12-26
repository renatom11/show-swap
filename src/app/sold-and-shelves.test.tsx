// "Sold" opens the list that the file has (My case, packing, beside the helpers), and shelves over two tables are said by letter.
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, useRouter: () => ({}), usePathname: () => "/", unstable_rethrow: () => {} }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import { sayPlacesAction, setCardAction } from "@/app/my-shows/actions";
import SoldPage from "@/app/my-shows/[slug]/sold/page";
import TablesPage from "@/app/my-shows/[slug]/tables/page";
import HelpPage from "@/app/shows/[slug]/help/page";
import {
  addCardsToCase, byShelf, casePlaces, createShow, getCase, getRegistration, helpAct, helpDesk, joinHelp, listMyCards, myHelp, openHelp, registerForShow, saveImport, setStatus, soldCsv, soldLines, soldToday, todayIso, updateRegistration,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

let fern: User, sam: User, show: Show, reg: number;
const at = { params: Promise.resolve({ slug: "" }), searchParams: Promise.resolve({}) as Promise<Record<string, string>> };
const html = async (page: (p: never) => Promise<ReactElement>, sp: Record<string, string> = {}) => renderToStaticMarkup(await page({ ...at, params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve(sp) } as never));
const words = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

beforeEach(() => {
  freshDb();
  [fern, sam] = [makeUser("Fern"), makeUser("Sam")];
  show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(fern.id, show.id, "G14");
  reg = getRegistration(fern.id, show.id)!.id;
  asks.who = fern;
});

describe("one list of sales", () => {
  const entry = (condition: string) => getCase(reg).find((e) => e.condition === condition && !e.copy_of && e.status === "available")!.show_card_id;
  beforeEach(() => {
    const cards = ["NM", "LP", "MP"].map((condition, i) => imported({ name: "Charizard ex", set_name: "Obsidian Flames", card_number: "223", condition, quantity: 3, sku: `KC-${i + 1}`, dedupe_key: `c${i}` }));
    addCardsToCase(fern.id, show.id, saveImport(fern.id, "generic", cards).cardIds);
    openHelp(fern.id, show.id);
    joinHelp(sam.id, show.id, myHelp(fern.id, show.id)!.code!.code);
    setStatus(fern.id, entry("NM"), "sold");
    setStatus(fern.id, entry("LP"), "traded");
    helpAct(sam.id, { help: helpDesk(sam.id, show.id)!.id, act: "sold", ref: entry("MP"), say: "", sure: false, tap: "t1", ageMs: 0 });
  });
  it("the page, the file and the number say the same, her own sales included", async () => {
    const { lines } = soldLines(fern.id, show)!, file = soldCsv(fern.id, show)!.trimEnd().split("\r\n");
    expect(file.at(-1)).toContain("Copies in all,,,,3");
    expect(lines.map((l) => [l.by, l.status, l.copies, l.sku]).sort()).toEqual([["Fern", "sold", 1, "KC-1"], ["Fern", "traded", 1, "KC-2"], ["Sam", "sold", 1, "KC-3"]]);
    for (const l of lines) expect(file.some((f) => f.includes(l.time) && f.includes(l.sku) && f.includes(l.by))).toBe(true);
    expect(soldToday(fern.id, show)).toBe("2, traded: 1");
    expect(getCase(reg).filter((e) => e.status === "sold")).toHaveLength(2);
    const page = words(await html(SoldPage));
    expect(page).toContain("Sold today: 2, traded: 1");
    for (const [i, c] of ["NM", "LP", "MP"].entries()) expect(page).toContain(`Obsidian Flames · #223 · ${c} · KC-${i + 1}`);
    expect(page).toContain("marked by Sam");
  });
  it("is one tap from the helpers’ page, where each line says which of the three it is", async () => {
    const page = await html(HelpPage, { mine: "1" });
    expect(page).toContain(`href="/my-shows/${show.slug}/sold"`);
    expect(words(page)).toContain("Sold today: 2, traded: 1");
    expect(myHelp(fern.id, show.id)!.done).toMatchObject([{ who: "Sam", did: "sold", about: "MP, KC-3" }]);
    expect(helpDesk(sam.id, show.id)!.done).toMatchObject([{ about: "MP, KC-3" }]);
  });
  it("Undo is there, and the copy counts again", async () => {
    expect((await html(SoldPage)).match(/aria-label="Undo: /g)).toHaveLength(3);
    const line = soldLines(fern.id, show)!.lines.find((l) => l.sku === "KC-3")!;
    expect(await setCardAction(line.entry, { status: "available" })).toMatchObject({ ok: true });
    expect(soldToday(fern.id, show)).toBe("1, traded: 1");
    expect(listMyCards(fern.id, {}).find((c) => c.condition === "MP" && !c.copy_of)!.quantity).toBe(3);
  });
  it("is nobody else’s, not the helper’s either", async () => {
    asks.who = sam;
    await expect(html(SoldPage)).rejects.toThrow("not found");
  });
});

describe("shelves over two tables", () => {
  const LETTERS = [["A", 40], ["B", 32], ["C", 20]] as const;
  const codes = LETTERS.flatMap(([l, n]) => Array.from({ length: n }, (_, i) => `${l}${1 + (i % 9)}-${1 + Math.floor(i / 9)}`));
  const bring = (places: readonly string[], from = 0) => addCardsToCase(fern.id, show.id, saveImport(fern.id, "generic", places.map((place, i) => imported({ name: `Card ${from + i}`, place, dedupe_key: `k${from + i}` }))).cardIds);
  const tableAt = (place: string) => casePlaces(fern.id, reg).find((p) => p.place === place)!.table;
  /** What the browser sends: every field of the page as it is, and what was tapped. */
  const save = async (taps: Record<string, string>) => {
    const page = await html(TablesPage), form = new FormData();
    for (const [tag] of page.matchAll(/<input[^>]*>/g)) {
      const of = (a: string) => new RegExp(`\\b${a}="([^"]*)"`).exec(tag)?.[1];
      if (of("type") === "hidden" || /\bchecked/.test(tag)) form.append(of("name")!, of("value") ?? "");
    }
    const all = form.getAll("place").map(String);
    for (const [name, table] of Object.entries(taps)) form.set(all.includes(name) ? `table-${all.indexOf(name)}` : name, table);
    await expect(sayPlacesAction(reg, {}, form)).rejects.toThrow(/moved=/);
  };
  beforeEach(() => { updateRegistration(fern.id, reg, { booth: "G14, G15" }); });

  it("92 codes are three taps, and a single code can go to the other table with the same Save", async () => {
    bring(codes);
    expect(new Set(codes).size).toBe(92);
    const page = words(await html(TablesPage));
    expect(page).toContain("A shelves , 40 cards");
    expect(byShelf(casePlaces(fern.id, reg)).shelves.map((s) => [s.letter, s.cards])).toEqual([["A", 40], ["B", 32], ["C", 20]]);
    await save({ "letter-A": "G14", "letter-B": "G14", "letter-C": "G15", "A6-3": "G15" });
    expect([tableAt("A1-1"), tableAt("A6-3"), tableAt("B2-1"), tableAt("C1-1")]).toEqual(["G14", "G15", "G14", "G15"]);
    expect(getCase(reg).filter((e) => e.at_table === "G14")).toHaveLength(71);
    // Saved again as it is, nothing moves: the A shelves are on both.
    await save({});
    expect([tableAt("A1-1"), tableAt("A6-3")]).toEqual(["G14", "G15"]);
    await save({ "A1-1": "G15" });
    expect([tableAt("A1-1"), tableAt("A1-2"), tableAt("A6-3")]).toEqual(["G15", "G14", "G15"]);
  });
  it("is remembered for the next file, for a new code of a letter that is on one table too", async () => {
    bring(codes);
    await save({ "letter-A": "G14", "letter-B": "G15", "A6-3": "G15" });
    bring(["A2-1", "B9-9", "A9-9", "C1-1"], 500);
    expect(Object.fromEntries(getCase(reg).filter((e) => /Card 50\d/.test(e.name)).map((e) => [e.name, e.at_table]))).toEqual({ "Card 500": "G14", "Card 501": "G15", "Card 502": "", "Card 503": "" });
  });
  it("where letters do not help it asks place by place, as before", async () => {
    bring(["Case A", "Binder 2", "A1-1", "B1-1", "C1-1", "D1-1"]);
    expect(byShelf(casePlaces(fern.id, reg))).toMatchObject({ shelves: [], others: { length: 6 } });
    await save({ "Case A": "G15" });
    expect([tableAt("Case A"), tableAt("A1-1")]).toEqual(["G15", ""]);
  });
  it("with one table nothing is asked", async () => {
    updateRegistration(fern.id, reg, { booth: "G14" });
    bring(codes);
    await expect(html(TablesPage)).rejects.toThrow("sent to");
  });
});

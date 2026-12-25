// A dealer's list over the same players and many years: a line that contradicts a card is never taken for it, and what cannot be told is asked.
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import type { ImportPreview, ImportSaved, MoreRows } from "@/app/cards/import/types";
import { createCard, createShow, getCard, listMyCards, registerForShow, saveQuick, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { plainList } from "@/lib/importers/plain-list";
import type { User } from "@/lib/types";

let dwayne: User;
const post = async <T,>(to: (r: Request) => Promise<Response>, body: object) => { const r = await to(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify(body) })); return { ...((await r.json()) as T), status: r.status }; };
const lines = (text: string, same?: string) => ({ csv: plainList(text, true)!.text, source: "generic", lines: true, typed: true, answers: same ? { same } : {} });
const file = (csv: string, same?: string) => ({ csv, source: "generic", answers: same ? { same } : {} });
const look = (body: object) => post<ImportPreview>(preview, body), put = (body: object) => post<ImportSaved>(save, body);
const cards = () => listMyCards(dwayne.id, {}).map((c) => [c.year, c.set_name, c.name, c.card_number, c.condition || `${c.grader} ${c.grade}`.trim()].join(" ").replace(/ +/g, " ").trim()).sort();
/** Typed, asked nothing, and there is one card more; the others are as they were. */
async function isNew(line: string) {
  const before = cards(), p = await look(lines(line));
  expect([line, p.question, p.newCount]).toEqual([line, null, 1]);
  expect(await put(lines(line))).toMatchObject({ created: 1, updated: 0, filled: 0 });
  const after = cards();
  expect(after).toHaveLength(before.length + 1);
  expect(before.filter((c) => !after.includes(c))).toEqual([]);
}

beforeEach(() => { freshDb(); dwayne = makeUser("Dwayne"); asks.who = dwayne; });

const YEARS = [1970, 1971, 1972, 1973, 1974, 1975, 1976, 1977, 1978, 1979], WHO = ["Bradshaw", "Largent", "Staubach", "Payton"];
const LEDGER = YEARS.flatMap((y) => WHO.map((w, i) => `${y} Topps ${w} football #${100 + i} raw VG`));
const SHEET = `Name,Year,Set,Card Number,Condition\n${YEARS.flatMap((y) => WHO.map((w, i) => `${w},${y},Topps,${100 + i},VG`)).join("\n")}\n`;

describe("before anything is saved", () => {
  const all = async (body: object) => {
    const first = await look(body), rows = [...first.rows];
    let taps = 0;
    while (rows.length < first.lines && taps < 50) { taps++; rows.push(...(await post<MoreRows>(preview, { ...body, from: rows.length })).rows); }
    return { first, rows, taps };
  };
  it("every line of a list can be seen, with one tap for the rest", async () => {
    const list = Array.from({ length: 53 }, (_, i) => `1986 Fleer Player${i} #${i + 1} raw NM`).join("\n"), { first, rows, taps } = await all(lines(list));
    expect([first.count, first.lines, first.rows.length, rows.length, taps]).toEqual([53, 53, 25, 53, 1]);
    expect(new Set(rows.map((r) => r.card_number)).size).toBe(53);
    expect(cards()).toEqual([]);
  });
  it("a big file comes in steps, notes and all, and says what is here already", async () => {
    const csv = `Name,Year,Set,Card Number,Condition,Notes\n${Array.from({ length: 1200 }, (_, i) => `Player ${i},1990,Score,${i + 1},NM,${i % 3 ? "" : "soft corner"}`).join("\n")}\n`;
    const { first, rows, taps } = await all(file(csv));
    expect([first.lines, first.rows.length, taps]).toEqual([1200, 25, 3]);
    expect(new Set(rows.map((r) => r.name)).size).toBe(1200);
    expect(rows.slice(0, 7).map((r) => r.name)).toEqual(["Player 0", "Player 3", "Player 6", "Player 9", "Player 12", "Player 1", "Player 2"]);
    await put(file(csv));
    expect((await post<MoreRows>(preview, { ...file(csv), from: 1190 })).rows.map((r) => r.isNew)).toEqual(Array(10).fill(false));
  });
});

describe("a typed line", () => {
  it("of another year, number, set, condition, grade or printing is another card", async () => {
    await put(lines("1977 Topps Largent raw NM\n1970 Topps Bradshaw football raw good\n1971 Topps Clemente #630 psa 5"));
    for (const line of [
      "1978 Topps Largent #443 raw VG", "1972 Topps Bradshaw football #150 raw good", "1971 Topps Clemente #630 psa 6", "1971 Topps Clemente #630 sgc 5", "1971 Topps Clemente #631 psa 5",
      "1971 O-Pee-Chee Clemente #630 psa 5", "1971 Topps Clemente #630 raw VG", "1970 Topps Bradshaw football raw NM", "1977 Topps Chrome Largent raw NM",
    ]) await isNew(line);
  });
  it("keeps ten years of the same players apart, and typed again it doubles none of them", async () => {
    // One at a time, so that every one meets all the others.
    for (const line of LEDGER) await put(lines(line));
    expect(cards()).toHaveLength(40);
    const all = cards();
    expect(await put(lines(LEDGER.join("\n")))).toMatchObject({ created: 0, filled: 0 });
    expect(cards()).toEqual(all);
    await isNew("1980 Topps Bradshaw football #100 raw VG");
  });
  it("that says more is asked about, with no answer given beforehand, and nothing is saved without one", async () => {
    await put(lines("1977 Topps Largent raw VG"));
    const line = "1977 Topps Largent #177 raw VG", p = await look(lines(line));
    expect(p.question).toMatchObject({ id: "same", must: true, pairs: [{ line: "Largent, 1977 Topps #177, VG", have: "Largent, 1977 Topps, VG" }] });
    expect(p.question!.options.map((o) => [o.value, o.label])).toEqual([["same", "Yes: fill in #177 on my card"], ["add", "No, it is another card: add it"]]);
    expect(p).toMatchObject({ newCount: 0, fillCount: 0 });
    expect(await put(lines(line))).toMatchObject({ status: 409 });
    expect(cards()).toEqual(["1977 Topps Largent VG"]);
    expect(await look(lines(line, "same"))).toMatchObject({ newCount: 0, fillCount: 1 });
    expect(await look(lines(line, "add"))).toMatchObject({ newCount: 1, fillCount: 0 });
    expect(await put(lines(line, "same"))).toMatchObject({ created: 0, filled: 1 });
    expect(cards()).toEqual(["1977 Topps Largent 177 VG"]);
  });
  it("answered with No is a card of its own", async () => {
    await put(lines("1977 Topps Largent raw VG"));
    expect(await put(lines("1977 Topps Largent #177 raw VG", "add"))).toMatchObject({ created: 1, filled: 0 });
    expect(cards()).toEqual(["1977 Topps Largent 177 VG", "1977 Topps Largent VG"]);
  });
  it("that says less leaves the card as it is, and one that fits two years is a card of its own", async () => {
    await put(lines("1977 Topps Largent #177 raw VG"));
    expect((await look(lines("Topps Largent #177"))).question?.options[0].label).toBe("Yes: leave my card as it is");
    expect(await put(lines("Topps Largent #177", "same"))).toMatchObject({ created: 0, filled: 0 });
    await put(lines("1978 Topps Largent #177 raw VG"));
    expect((await look(lines("Topps Largent #177"))).question).toBeNull();
  });
  it("puts the sport out of an old name with a yes, and only then", async () => {
    const old = createCard(dwayne.id, { name: "Bradshaw football", category: "Football", set_name: "Topps", year: 1973, card_number: "15", condition: "GD" });
    const line = "1973 Topps Bradshaw football #15 raw good", p = await look(lines(line));
    expect(p.question?.options[0]).toEqual({ value: "same", label: "Yes: call it Bradshaw" });
    expect(await put(lines(line))).toMatchObject({ status: 409 });
    expect(getCard(old.id)!.name).toBe("Bradshaw football");
    expect(await put(lines(line, "same"))).toMatchObject({ created: 0, filled: 1 });
    expect(getCard(old.id)).toMatchObject({ name: "Bradshaw", year: 1973, card_number: "15", condition: "GD" });
    expect((await look(lines(line))).question?.must).toBeUndefined();
  });
});

describe("a file", () => {
  it("loaded again doubles nothing, and with another year in one row says which card it no longer has", async () => {
    expect(await put(file(SHEET))).toMatchObject({ created: 40 });
    const all = cards();
    expect(await put(file(SHEET))).toMatchObject({ created: 0 });
    expect(cards()).toEqual(all);
    const p = await look(file(SHEET.replace("Largent,1977,Topps,101,VG", "Largent,1987,Topps,101,VG")));
    expect(p.question).toBeNull();
    expect(p).toMatchObject({ newCount: 1, notInFile: { count: 1, cards: [{ name: "Largent" }] } });
  });
  it("with an id in the row is a correction of that card", async () => {
    const sheet = (year: number, no: number) => `Item ID,Name,Year,Set,Card Number,Condition\nA-17,Largent,${year},Topps,${no},VG\nA-18,Largent,1979,Topps,198,VG\n`;
    await put(file(sheet(1977, 177)));
    expect(await put(file(sheet(1978, 443)))).toMatchObject({ created: 0 });
    expect(cards()).toEqual(["1978 Topps Largent 443 VG", "1979 Topps Largent 198 VG"]);
  });
  it("fills in a year that was missing, and never takes another year's card for it", async () => {
    await put(file("Name,Year,Set,Card Number,Condition\nLargent,,Topps,177,VG\n"));
    expect(await put(file("Name,Year,Set,Card Number,Condition\nLargent,1977,Topps,177,VG\n"))).toMatchObject({ created: 0 });
    expect(cards()).toEqual(["1977 Topps Largent 177 VG"]);
    expect(await put(file("Name,Year,Set,Card Number,Condition\nLargent,1978,Topps,177,VG\n"))).toMatchObject({ created: 1 });
  });
  it("from elsewhere never fills in a card it contradicts, and asks where only a detail is missing", async () => {
    createCard(dwayne.id, { name: "Largent", category: "Football", set_name: "Topps", year: 1977, condition: "VG" });
    const row = (y: number) => file(`Name,Year,Set,Card Number,Condition\nLargent,${y},Topps,177,VG\n`);
    expect((await look(row(1978))).question).toBeNull();
    expect((await look(row(1977))).question).toMatchObject({ must: true });
    expect(await put(row(1977))).toMatchObject({ status: 409 });
  });
  it("takes the same number of another grading company for another slab", async () => {
    const slab = (g: string) => file(`Name,Year,Set,Grader,Grade,Cert Number\nLargent,1977,Topps,${g},8,12345678\n`);
    await put(slab("PSA"));
    expect(await put(slab("SGC"))).toMatchObject({ created: 1 });
    expect(cards()).toEqual(["1977 Topps Largent PSA 8", "1977 Topps Largent SGC 8"]);
    expect([await put(slab("SGC")), await put(slab("PSA"))]).toMatchObject([{ created: 0 }, { created: 0 }]);
  });
});

it("the quick page takes the number of a slab only from the same company", () => {
  const show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(dwayne.id, show.id, "E3");
  createCard(dwayne.id, { name: "Largent", year: 1977, set_name: "Topps", grader: "PSA", grade: "8", cert_number: "12345678" });
  saveQuick(dwayne.id, show.id, [{ key: "linelineline", text: "1978 Topps Bradshaw SGC 7 12345678" }]);
  expect(cards()).toHaveLength(2);
  expect(cards()).toContain("1977 Topps Largent PSA 8");
});

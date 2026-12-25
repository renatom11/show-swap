// A long list typed for a show, one tap from the case; and what is said when somebody was called away after "Only save".
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import type { ImportPreview, ImportSaved } from "@/app/cards/import/types";
import { removeFromCaseAction, waitingAction } from "@/app/my-shows/actions";
import { caseTop } from "@/app/my-shows/[slug]/caseTop";
import { addCardsToCase, createShow, getCase, getRegistration, registerForShow, removeManyFromCase, saveImport, searchShow, setStatus, todayIso, updateCard } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { plainList } from "@/lib/importers/plain-list";
import type { Show, User } from "@/lib/types";

let dwayne: User, show: Show;
const LEDGER = ["1986 fleer barkley #7 bgs 8.5", "1954 topps ernie banks #94 raw vg", "1960 topps yastrzemski rookie #148 psa 5", "1965 topps joe namath #122 psa 4", "1957 topps johnny unitas #138 psa 5", "1933 goudey babe ruth #144 sgc a", "1955 topps sandy koufax #123 psa 3", "1968 topps johnny bench #247 psa 6", "1987 topps jose canseco #620 psa 9"];
const post = async <T,>(to: (r: Request) => Promise<Response>, body: object) => (await to(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify(body) }))).json() as Promise<T>;
const list = (lines: string[]) => plainList(lines.join("\n"), true)!.text;
const typed = (lines: string[], put: boolean, more: object = {}) => post<ImportSaved>(save, { csv: list(lines), source: "generic", show: show.id, typed: true, put, ...more });
const reg = () => getRegistration(dwayne.id, show.id)!, inCase = () => getCase(reg().id).map((c) => c.name);
const line = () => caseTop(dwayne.id, show, reg(), { offMap: false }).now.find((n) => n.key === "typed")?.text;
const answer = (op: string) => { const f = new FormData(); f.set("op", op); return waitingAction(show.id, {}, f); };

beforeEach(() => {
  freshDb();
  dwayne = makeUser("Dwayne");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(dwayne.id, show.id, "E3");
  // At home: never meant for this show.
  saveImport(dwayne.id, "generic", Array.from({ length: 300 }, (_, i) => imported({ name: `Home ${i}` })));
  asks.who = dwayne;
});

describe("taking a ticked group out", () => {
  it("leaves what was sold or traded in the list of the show", async () => {
    await typed(LEDGER, true);
    const ids = getCase(reg().id).map((c) => c.show_card_id);
    setStatus(dwayne.id, ids[0], "sold"); setStatus(dwayne.id, ids[1], "traded");
    expect(await removeFromCaseAction(ids)).toMatchObject({ ok: true, message: expect.stringMatching(/^Took 7 cards/) });
    expect(getCase(reg().id).map((c) => c.status).sort()).toEqual(["sold", "traded"]);
    expect(await removeFromCaseAction(ids.slice(0, 2))).toMatchObject({ ok: false, message: expect.stringMatching(/stay in the list/) });
  });
});

describe("a typed list", () => {
  it("goes in My cards and in the case with one tap, and a visitor finds all nine", async () => {
    expect((await post<ImportPreview>(preview, { csv: list(LEDGER), source: "generic" })).forCase).toEqual({ typed: 9, fresh: 9 });
    expect(await typed(LEDGER, true)).toMatchObject({ created: 9, put: { added: 9 } });
    expect(inCase()).toHaveLength(9);
    for (const q of ["barkley", "banks", "yastrzemski", "namath", "unitas", "ruth", "koufax", "bench", "canseco"]) expect(searchShow(show.id, { q }).length, q).toBe(1);
    expect(line()).toBeUndefined();
  });
  it("is said on My case while it waits, and not after either answer", async () => {
    expect(line()).toBeUndefined();
    await typed(LEDGER, false);
    expect([inCase().length, line()]).toEqual([0, "9 cards you typed are not in your case yet"]);
    await expect(answer("in")).rejects.toThrow("?added=9&");
    expect([inCase().length, line()]).toEqual([9, undefined]);
    await typed(["1970 topps nolan ryan #712 psa 4"], false);
    expect(line()).toBe("1 card you typed is not in your case yet");
    expect(await answer("out")).toEqual({ said: "They stay out of your case" });
    expect([inCase().length, line()]).toEqual([9, undefined]);
  });
  it("offers a second list its own cards and no others, with the first one still waiting", async () => {
    await typed(LEDGER.slice(0, 7), false);
    const second = await typed(LEDGER.slice(7), false);
    expect(second.ids).toHaveLength(2);
    expect(line()).toBe("9 cards you typed are not in your case yet");
    expect(await typed(LEDGER.slice(7), true)).toMatchObject({ created: 0, put: { added: 2 } });
    expect(line()).toBe("7 cards you typed are not in your case yet");
  });
  it("does not count what is personal, or was taken out on purpose", async () => {
    const { ids } = await typed(LEDGER, false);
    updateCard(dwayne.id, ids![0], { intent: "pc" });
    addCardsToCase(dwayne.id, show.id, [ids![1]]);
    removeManyFromCase(dwayne.id, [getCase(reg().id)[0].show_card_id]);
    expect(line()).toBe("7 cards you typed are not in your case yet");
    expect((await typed(["1970 topps nolan ryan #712 psa 4"], true, { defaultIntent: "pc" })).put).toBeUndefined();
    expect(inCase()).toEqual([]);
  });
  it("puts a line in that is a card they have at home, too", async () => {
    saveImport(dwayne.id, "collectr", [imported({ name: "Ken Griffey Jr.", year: 1989, set_name: "Upper Deck", card_number: "1", grader: "PSA", grade: "9" })]);
    expect(await typed(["1989 upper deck ken griffey jr. #1 psa 9"], true)).toMatchObject({ put: { added: 1 } });
    expect(inCase()).toEqual(["Ken Griffey Jr."]);
  });
});

describe("a file from the page of a show", () => {
  const file = (names: string[]) => `Name,Set\n${names.map((n) => `${n},Base`).join("\n")}`;
  it("puts in only what is new, and what stays at home is not asked about", async () => {
    await post(save, { csv: file(["Lugia"]), source: "generic" });
    const csv = file(["Lugia", "Ho-Oh"]);
    expect((await post<ImportPreview>(preview, { csv, source: "generic" })).forCase).toEqual({ typed: 2, fresh: 1 });
    expect(await post(save, { csv, source: "generic", show: show.id, put: true })).toMatchObject({ put: { added: 1 } });
    expect(inCase()).toEqual(["Ho-Oh"]);
    await post(save, { csv: file(["Celebi"]), source: "generic", show: show.id, put: false });
    expect(line()).toBeUndefined();
  });
  it("does nothing at a show where they have no table", async () => {
    const other = createShow(makeUser("Org 2").id, { name: "Other", starts_on: todayIso(), timezone: "UTC" });
    expect((await post<ImportSaved>(save, { csv: file(["Lugia"]), source: "generic", show: other.id, put: true })).put).toBeUndefined();
  });
});

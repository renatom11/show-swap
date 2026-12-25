// After an import: "29 cards are not in this file. Look at them", "Sold or gone", "Put all back", and "Needs a look".
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { goneAction, lookAgainAction, looksRightAction, putBackAction, quickEditCard, soldItAction, undoSoldAction } from "@/app/cards/actions";
import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import type { ImportPreview, ImportSaved } from "@/app/cards/import/types";
import {
  acceptTrade, addCardsToCase, confirmReservation, countMyCards, createCard, createShow, deleteCard, fileListsOf, getCase, getCaseEntry, getRegistration, getVendorCase, listMyCardIds, listMyCards, proposeTrade, registerForShow,
  requestReservation, saveImport, searchShow, setLocation, setStatus, todayIso, wentOf,
} from "@/lib/data";
import { forgetPocket, pocketUpdate } from "@/lib/data/pocket";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { CardLocation, Show, User } from "@/lib/types";

let andre: User, fan: User, show: Show;
const post = async <T,>(to: (r: Request) => Promise<Response>, body: object) => (await to(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify(body) }))).json() as Promise<T>;
const HEAD = "Name,Set,Number,Year,Condition,Qty,Bin,Notes";
const sheet = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Player ${from + i},Pro Set,${from + i},${1980 + ((from + i) % 40)},NM,${(from + i) % 7 === 0 ? 3 : 1},${(from + i) % 40},`);
const csv = (lines: string[]) => [HEAD, ...lines].join("\n");
const check = (lines: string[]) => post<ImportPreview>(preview, { csv: csv(lines) });
const load = (lines: string[], more: object = {}) => post<ImportSaved>(save, { csv: csv(lines), source: "generic", ...more });
const missing = () => listMyCards(andre.id, { only: "missing" }).map((c) => c.name), look = () => listMyCards(andre.id, { only: "look", limit: 2000 });
const id = (name: string) => listMyCards(andre.id, { q: name }).find((c) => c.name === name)!.id;
const reg = () => getRegistration(andre.id, show.id)!;
/** Everything about a case that somebody could see, but when each entry was last touched. */
const inCase = () => getDb().prepare("SELECT sc.id, sc.card_id, sc.location, sc.status, sc.added_at, sc.moved_at, sc.at_table, sc.held, c.quantity, c.name FROM show_cards sc JOIN cards c ON c.id = sc.card_id ORDER BY sc.id").all();
const order = () => getCase(reg().id).map((c) => c.name);
const put = (names: string[], where: CardLocation = "on_floor") => addCardsToCase(andre.id, show.id, names.map(id), where);
const gone = async (ids: number[]) => { const r = await goneAction(ids, true); expect(r.ok, r.message).toBe(true); return r.gone!; };

beforeEach(() => {
  freshDb();
  [andre, fan] = [makeUser("Andre"), makeUser("Fan")];
  show = createShow(makeUser("Org").id, { name: "Motor City", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(andre.id, show.id, "F7");
  asks.who = andre;
});

describe("cards that are gone from the new file", () => {
  it("are named with year, set, number and bin, and settled in one go: nobody finds them in the case or the search", async () => {
    const whole = [...sheet(0, 149), "Tom Brady,Pro Set,399,2014,NM,1,12,"];
    const first = await check(whole);
    expect([first.notInFile, first.look]).toEqual([{ count: 0, part: false, cards: [] }, 0]);
    expect(await load(whole)).toMatchObject({ created: 150, notInFile: { count: 0 }, look: 0 });
    put(["Tom Brady", "Player 3", "Player 100"]);
    const evening = sheet(29, 149);
    const said = (await check(evening)).notInFile;
    expect([said.count, said.part, said.cards.length]).toEqual([30, false, 30]);
    expect(said.cards.find((c) => c.name === "Tom Brady")!.about).toBe("2014 · Pro Set · #399 · Bin 12");
    expect(missing()).toEqual([]); // looking at a file saves nothing
    expect((await load(evening)).notInFile).toEqual({ count: 30, part: false });
    expect(countMyCards(andre.id, { only: "missing" })).toBe(30);
    expect(missing().slice(0, 3)).toEqual(["Player 3", "Tom Brady", "Player 0"]); // in the case first
    expect(getCase(reg().id).every((c) => c.status === "available")).toBe(true); // nothing happened by itself
    expect([...wentOf(andre.id, listMyCardIds(andre.id))]).toEqual([]);

    const all = listMyCardIds(andre.id, { only: "missing" }), keep = id("Player 5"), picked = all.filter((c) => c !== keep), before = inCase();
    const asked = await goneAction(picked);
    expect(asked).toMatchObject({ ok: false, ask: { n: 29, left: "", question: "29 cards, 2 of them in your case at Motor City. Visitors will not find them any more." } });
    expect(inCase()).toEqual(before);
    expect(searchShow(show.id, { q: "brady" })).toHaveLength(1);
    expect(await gone(picked)).toHaveLength(29);
    // Not even as "Sold": in no search, not in the case, and not in the copy on a phone.
    expect([searchShow(show.id, { q: "brady" }), getVendorCase(reg().id)!.entries.map((e) => e.name)]).toEqual([[], ["Player 100"]]);
    forgetPocket();
    expect(pocketUpdate(show.slug)!.body).not.toContain("Brady");
    expect(missing()).toEqual(["Player 5"]);
    // The old file again: what went stays gone, also a line of three, and is not counted as missing.
    expect((await load(whole)).notInFile.count).toBe(0);
    expect(wentOf(andre.id, [id("Player 7")]).get(id("Player 7"))).toEqual({ as: "sold", sold: 1, traded: 0 });
    expect((await check(evening)).notInFile.cards.map((c) => c.name)).toEqual(["Player 5"]);
    expect(countMyCards(andre.id)).toBe(150);
  });

  it("come back to the same case, the same place and the same number, all at once or one by one", async () => {
    await load(sheet(0, 30));
    put(Array.from({ length: 12 }, (_, i) => `Player ${i}`));
    for (const n of [7, 2]) setLocation(andre.id, getCase(reg().id).find((c) => c.name === `Player ${n}`)!.show_card_id, "behind_case");
    getDb().prepare("UPDATE show_cards SET at_table = 'F7' WHERE id % 2 = 0").run();
    const cards = () => getDb().prepare("SELECT id, name, quantity, gone_qty, intent, notes FROM cards ORDER BY id").all(), was = [inCase(), order(), cards()], ids = listMyCardIds(andre.id);
    const went = await gone(ids);
    expect([went.length, searchShow(show.id, { q: "player" }).length]).toEqual([30, 0]);
    expect(await putBackAction(went)).toMatchObject({ ok: true, message: "30 cards are back as they were." });
    expect([inCase(), order(), cards()]).toEqual(was);
    expect(searchShow(show.id, { q: "player" })).toHaveLength(12);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM sales_kept").get()).toEqual({ n: 0 });
    // A second tap, and one that was put back by hand before: nothing to do, and no error.
    expect(await putBackAction(went)).toMatchObject({ ok: true, message: "0 cards are back as they were." });
    await gone(ids);
    await undoSoldAction(id("Player 7"), 1); // in the case, three copies
    await undoSoldAction(id("Player 14"), 1); // at home, three copies
    setStatus(andre.id, getCase(reg().id).find((c) => c.name === "Player 0")!.show_card_id, "available"); // in My case
    expect(listMyCards(andre.id, { q: "player" }).filter((c) => [0, 7, 14].includes(Number(c.name.slice(7)))).map((c) => c.quantity)).toEqual([3, 3, 3]);
    await putBackAction(ids);
    expect([inCase(), order(), cards()]).toEqual(was);
  });

  it("are left out and named when somebody waits for them", async () => {
    await load(sheet(0, 40));
    put(Array.from({ length: 8 }, (_, i) => `Player ${i}`));
    const entry = (n: number) => getCase(reg().id).find((c) => c.name === `Player ${n}`)!.show_card_id;
    confirmReservation(andre.id, requestReservation(fan.id, entry(1)).id);
    requestReservation(fan.id, entry(2));
    setStatus(andre.id, entry(3), "reserved");
    await quickEditCard(id("Player 4"), { intent: "for_trade", notes: "" });
    const own = createCard(fan.id, { name: "Typhlosion" });
    acceptTrade(andre.id, proposeTrade(fan.id, { attendeeCards: [own.id], vendorCards: [entry(4)] }).id);
    const ids = [1, 2, 3, 4, 5].map((n) => id(`Player ${n}`));
    expect((await goneAction(ids)).ask).toEqual({ n: 1, question: "1 card, in your case at Motor City. Visitors will not find it any more.", left: "4 are promised to somebody: Player 1, Player 2, Player 3, Player 4. Answer that first." });
    expect(await gone(ids)).toEqual([id("Player 5")]);
    expect([1, 2, 3, 4].map((n) => getCaseEntry(entry(n))!.status)).toEqual(["reserved", "available", "reserved", "reserved"]);
    expect(await goneAction(ids.slice(0, 4), true)).toMatchObject({ ok: false, message: expect.stringContaining("4 are promised to somebody") });
    // Somebody else's cards are nobody's to mark or to put back.
    asks.who = fan;
    expect([(await goneAction(ids, true)).ok, (await putBackAction(ids)).ok]).toEqual([false, false]);
  });

  it("a file that is a part marks nothing, and the list from the last big one stays", async () => {
    await load(sheet(0, 390));
    await load(sheet(29, 390));
    expect(countMyCards(andre.id, { only: "missing" })).toBe(29);
    const part = sheet(27, 67); // two of the 29 are back in it
    expect((await check(part)).notInFile).toEqual({ count: 0, part: true, cards: [] });
    expect((await load(part)).notInFile.count).toBe(0);
    expect(countMyCards(andre.id, { only: "missing" })).toBe(27);
    expect([...wentOf(andre.id, listMyCardIds(andre.id))]).toEqual([]);
    // More than one in five and less than half: listed, with the question whether it is a part.
    expect((await check(sheet(100, 390))).notInFile).toMatchObject({ count: 100, part: true });
    // Lines that were typed say nothing about the rest.
    expect((await load(sheet(100, 390), { typed: true })).notInFile.count).toBe(0);
    expect(countMyCards(andre.id, { only: "missing" })).toBe(27);
  });

  it("never counts a card typed by hand, one from another app, one that was sold, or one that the file has under another key", async () => {
    await load(["Mew,Fossil,1,1999,NM,1,1,", ...sheet(0, 30)]);
    createCard(andre.id, { name: "By hand" });
    saveImport(andre.id, "collectr", [imported({ name: "Elsewhere" })]);
    await soldItAction(id("Player 1"), 1, 1);
    put(["Player 2"]);
    setStatus(andre.id, getCase(reg().id)[0].show_card_id, "sold");
    await soldItAction(id("Player 7"), 3, 3);
    // The Mew is written another way now, and is still the same card.
    const next = [...sheet(0, 1), ...sheet(3, 7), ...sheet(9, 30), "Mew,Fossil Set,1/62,1999,,1,1,"];
    expect((await check(next)).notInFile.cards.map((c) => c.name)).toEqual(["Player 8"]);
    await load(next);
    expect(missing()).toEqual(["Player 8"]);
    // Deleted, and its number given to the next card that is typed in.
    deleteCard(andre.id, id("Player 8"));
    createCard(andre.id, { name: "Later" });
    expect(missing()).toEqual([]);
  });

  it("4,000 cards, of which 1,500 went: few rows are written, and one tap is quick", async () => {
    await load(sheet(0, 4000));
    const written = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n;
    await load(sheet(1500, 4000));
    const ids = listMyCardIds(andre.id, { only: "missing" });
    expect([ids.length, listMyCards(andre.id, { only: "missing", limit: 50 }).length]).toEqual([1500, 50]);
    addCardsToCase(andre.id, show.id, ids.slice(0, 200), "on_floor");
    const at = written();
    expect(await gone(ids)).toHaveLength(1500);
    expect(written() - at).toBeLessThan(1500 * 5);
    expect(await putBackAction(ids)).toMatchObject({ ok: true, message: "1,500 cards are back as they were." });
  });
});

describe("cells that nobody could read", () => {
  const lots = (n: number, qty = "lot") => Array.from({ length: n }, (_, i) => `Common ${i},Topps,${i},1987,NM,${qty},,`);
  it("are as many in My cards as the box said, each with what the file has", async () => {
    const lines = [...sheet(0, 20), ...lots(3), "Robin Yount,Topps,773,87?,NM,5+,,", "Paul Molitor,Topps,56,??,NM,1,,", "*** BASEBALL ***,,,,,,,", ",Topps,77,1987,NM,1,,", "Mew,Fossil,1,,NM,1,,"];
    const box = await check(lines), saved = await load(lines);
    expect([box.look, saved.look, look().length, countMyCards(andre.id, { only: "look" })]).toEqual([4, 4, 4, 4]); // "??" is nothing to read
    const words = fileListsOf(andre.id).look;
    expect(words.get(id("Common 0"))).toBe("Your file: Qty “lot”. Saved as 1.");
    expect(words.get(id("Robin Yount"))).toBe("Your file: Qty “5+”. Saved as 1. Your file: Year “87?”. Saved without a year.");
    // Not on what a visitor gets.
    put(["Common 0"]);
    expect(JSON.stringify(searchShow(show.id, { q: "common" }))).not.toContain("Your file");
  });
  it("300 are settled at once, and the same file does not ask again", async () => {
    await load([...sheet(0, 20), ...lots(300)]);
    const ids = listMyCardIds(andre.id, { only: "look" });
    expect(ids).toHaveLength(300);
    expect(await looksRightAction(ids)).toMatchObject({ ok: true, message: "300 cards settled.", looked: ids });
    expect(look()).toEqual([]);
    // Undo, once and twice.
    for (const n of [300, 0]) expect(await lookAgainAction(ids)).toMatchObject({ ok: true, message: `${n} cards are on the list again.` });
    expect([look().length, fileListsOf(andre.id).look.get(ids[0])]).toEqual([300, "Your file: Qty “lot”. Saved as 1."]);
    asks.who = fan;
    expect([await looksRightAction(ids), await lookAgainAction(ids)]).toMatchObject([{ message: "0 cards settled." }, { message: "0 cards are on the list again." }]);
    asks.who = andre;
    await looksRightAction(ids);
    const again = [...sheet(0, 20), ...lots(300)];
    expect([(await check(again)).look, (await load(again)).look, look().length]).toEqual([0, 0, 0]);
    expect((await check([...sheet(0, 20), ...lots(300, "a few")])).look).toBe(300); // another word is another question
  });
  it("end when the card is changed or a better file answers, and what was put right stays right", async () => {
    await load([...sheet(0, 20), ...lots(3), "Robin Yount,Topps,773,87?,NM,1,,"]);
    await quickEditCard(id("Common 0"), { intent: "pc", notes: "" });
    getDb().prepare("UPDATE cards SET quantity = 40 WHERE name = 'Common 0'").run();
    expect(look().map((c) => c.name)).toEqual(["Common 1", "Common 2", "Robin Yount"]);
    const better = [...sheet(0, 20), ...lots(1), "Common 1,Topps,1,1987,NM,12,,", "Common 2,Topps,2,1987,NM,lot,,", "Robin Yount,Topps,773,1987,NM,1,,"];
    expect((await check(better)).look).toBe(1);
    expect(await load(better)).toMatchObject({ created: 0, notInFile: { count: 0 }, look: 1 });
    expect(look().map((c) => c.name)).toEqual(["Common 2"]);
    expect(listMyCards(andre.id, { q: "common" }).map((c) => c.quantity)).toEqual([40, 12, 1]);
    expect(listMyCards(andre.id, { q: "yount" }).map((c) => c.year)).toEqual([1987]);
    expect(await load(better)).toMatchObject({ created: 0, notInFile: { count: 0 } });
  });
  it("the right quantity is typed in the list, and the same file does not change it back", async () => {
    const file = [...sheet(0, 20), ...lots(3)];
    await load(file);
    getDb().prepare("UPDATE cards SET notes = 'nice', intent = 'pc' WHERE name = 'Common 0'").run();
    for (const quantity of [0, -1, 1.5, NaN, 1e9]) expect(await quickEditCard(id("Common 0"), { quantity })).toMatchObject({ ok: false, message: "Type how many you have, 1 or more" });
    expect(await quickEditCard(id("Common 0"), { quantity: 40 })).toMatchObject({ ok: true });
    expect(await quickEditCard(id("Common 1"), { intent: "pc", notes: "", quantity: 7 })).toMatchObject({ ok: true });
    asks.who = fan;
    const other = listMyCards(andre.id, { q: "common" }).find((c) => c.name === "Common 2")!.id;
    expect((await quickEditCard(other, { quantity: 5 })).ok).toBe(false);
    asks.who = andre;
    for (let i = 0; i < 2; i++) {
      expect(look().map((c) => c.name)).toEqual(["Common 2"]);
      expect(listMyCards(andre.id, { q: "common" }).map((c) => [c.quantity, c.intent, c.notes])).toEqual([[40, "pc", "nice"], [7, "pc", ""], [1, "for_sale", ""]]);
      await load(file);
    }
  });
  it("without any there is no list", async () => {
    await load(sheet(0, 20));
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM file_lists").get()).toEqual({ n: 0 });
  });
});

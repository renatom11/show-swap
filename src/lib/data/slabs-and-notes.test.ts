import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { importCsv } from "@/lib/importers";
import type { ImportedCard } from "@/lib/importers";
import type { User } from "@/lib/types";
import { addCardsToCase, cardsCsv, createShow, deleteAccount, fileNotesOf, getCase, getMyCard, getRegistration, listMyCards, matchImport, notesFromFiles, registerForShow, rowsByKey, saveImport, setStatus, settleNotes, updateCard } from "./index";
import { freshDb, makeUser } from "./testkit";

const auth = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => auth.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/app/_lib/prices", () => ({ refreshPricesLater: () => {} }));
import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";

beforeEach(freshDb);

const HEAD = "Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-12-20),Price Override,Watchlist,Date Added,Notes\n";
const luka = (note: string, grade = "PSA 10.0") => `Show,Basketball,2018 Panini Prizm,Luka Doncic RC,280,Rookie,Base,${grade},,130,1,185,0,false,2026-05-26,${note}\n`;
const RAW = "Show,Pokemon,Base Set,Pikachu,58/102,Common,Unlimited,Ungraded,Lightly Played,2,6,4.5,0,false,2026-05-19,\n";
const A = luka("cert 45880177"), B = luka("cert 45880178");
const read = (rows: string) => importCsv(HEAD + rows).cards;
/** The same file as it was read before certs were looked for in notes. */
const before = (rows: string): ImportedCard[] => {
  const out = new Map<string, ImportedCard>();
  for (const c of read(rows)) {
    const key = c.bare_key ?? c.dedupe_key, have = out.get(key);
    if (have) have.quantity += c.quantity;
    else out.set(key, { ...c, dedupe_key: key, notes: c.cert_number ? `cert ${c.cert_number}` : c.notes, cert_number: "" });
  }
  return [...out.values()];
};
const shelf = (id: number) => listMyCards(id).map((c) => `${c.name}|${c.cert_number}|${c.quantity}`).sort();
const post = async (route: typeof save, user: User, rows: string, more: object = {}) => {
  auth.user = user;
  const r = await route(new Request("http://x/", { method: "POST", headers: { host: "x" }, body: JSON.stringify({ csv: HEAD + rows, source: "collectr", ...more }) }));
  return r.json();
};

describe("slabs with a cert", () => {
  it("are one card each, the same cert twice is one, and raw cards still add up", async () => {
    const me = makeUser(), file = A + B + luka("dup? same slab 45880177") + RAW + RAW;
    const seen = await post(preview, me, file);
    expect(seen).toMatchObject({ count: 3, newCount: 3 });
    expect(seen.warnings).toEqual(["Row 4: cert 45880177 (Luka Doncic RC PSA 10) is in this file already. It is one slab, so it counts once", "Row 6: Pikachu matches an earlier row, quantities were added together"]);
    await post(save, me, file);
    const want = ["Luka Doncic RC|45880177|1", "Luka Doncic RC|45880178|1", "Pikachu||12"];
    expect(shelf(me.id)).toEqual(want);
    expect(await post(save, me, file)).toMatchObject({ created: 0, updated: 3 });
    expect(await post(save, me, B + RAW + A + RAW)).toMatchObject({ created: 0, updated: 3 });
    expect(shelf(me.id)).toEqual(want);
  });
  it("names every card when many rows are added together", () => {
    const { warnings } = importCsv(HEAD + [1, 2, 3, 4].map((n) => RAW.replace("Pikachu", `Mew ${n}`).repeat(2)).join(""));
    expect(warnings).toEqual(["4 rows match an earlier row, so their quantities were added together: Mew 1 LP, Mew 2 LP, Mew 3 LP, Mew 4 LP (rows 3, 5, 7, 9)"]);
  });
  it("takes a number out of a note only where it can be a cert", () => {
    const cert = (note: string, grade?: string) => read(luka(note, grade)).map((c) => [c.cert_number, c.notes])[0];
    expect(cert("CGC 4022187003", "CGC 9")).toEqual(["4022187003", ""]);
    expect(cert("0013998221", "BGS 9.5")).toEqual(["0013998221", ""]);
    expect(cert("PSA cert #45880177 clean")).toEqual(["45880177", "PSA cert #45880177 clean"]);
    for (const note of ["call 3135551234", "20261224", "bought 2024-01-02", "cert 45880177 or cert 45880178", "at PSA, back jan"]) expect(cert(`"${note}"`), note).toEqual(["", note]);
    expect(cert("cert 45880177", "Ungraded")).toEqual(["", "cert 45880177"]);
  });
});

describe("two slabs that were saved as one entry", () => {
  const old = (u: User, rows = A + B) => saveImport(u.id, "collectr", before(rows).map((c) => ({ ...c, quantity: 2 }))).cardIds[0];
  it("come apart, and one of them stays that entry with its case", async () => {
    const me = makeUser(), id = old(me), show = createShow(me.id, { name: "S", starts_on: "2099-01-01", ends_on: "2099-01-02" });
    registerForShow(me.id, show.id, "1");
    addCardsToCase(me.id, show.id, [id]);
    for (const file of [B + A, A + B, B + A]) {
      await post(save, me, file);
      expect(shelf(me.id)).toEqual(["Luka Doncic RC|45880177|1", "Luka Doncic RC|45880178|1"]);
    }
    expect(getMyCard(me.id, id)).toMatchObject({ cert_number: "45880177", quantity: 1, notes: "cert 45880177" });
    expect(getCase(getRegistration(me.id, show.id)!.id).map((c) => c.id)).toEqual([id]);
  });
  it("one slab that was counted twice is one again", async () => {
    const me = makeUser(), id = old(me, A);
    await post(save, me, A + A);
    expect(listMyCards(me.id).map((c) => [c.id, c.cert_number, c.quantity])).toEqual([[id, "45880177", 1]]);
  });
  it("a cert typed in by hand is known again", async () => {
    const me = makeUser(), id = old(me);
    updateCard(me.id, id, { cert_number: "45880178" });
    await post(save, me, A + B);
    expect(getMyCard(me.id, id).cert_number).toBe("45880178");
    expect(shelf(me.id)).toHaveLength(2);
  });
  it("a slab without a cert keeps its own entry beside one with", async () => {
    const me = makeUser(), none = luka("");
    saveImport(me.id, "collectr", before(none));
    const [id] = listMyCards(me.id).map((c) => c.id);
    for (const file of [none + A, A + none, A + none + B]) await post(save, me, file);
    expect(shelf(me.id)).toEqual(["Luka Doncic RC|45880177|1", "Luka Doncic RC|45880178|1", "Luka Doncic RC||1"]);
    expect(getMyCard(me.id, id).cert_number).toBe("");
    // The merged entry had the first cert in its note, and the file has one without: three cards, and none of them twice.
    const you = makeUser();
    old(you, A + none);
    for (let i = 0; i < 3; i++) await post(save, you, none + A);
    expect(shelf(you.id)).toEqual(["Luka Doncic RC|45880177|1", "Luka Doncic RC||1"]);
  });
  it("of which one was sold stay one entry until the file has caught up, and the sold one does not come back", async () => {
    const me = makeUser(), id = old(me), show = createShow(me.id, { name: "S", starts_on: "2099-01-01", ends_on: "2099-01-02" });
    registerForShow(me.id, show.id, "1");
    addCardsToCase(me.id, show.id, [id]);
    const entry = getCase(getRegistration(me.id, show.id)!.id)[0].show_card_id;
    setStatus(me.id, entry, "sold");
    const inCase = () => getDb().prepare("SELECT status, COUNT(*) AS n FROM show_cards GROUP BY status ORDER BY status").all();
    for (let i = 0; i < 2; i++) {
      expect(await post(preview, me, A + B)).toMatchObject({ count: 1, newCount: 0 });
      expect(await post(save, me, A + B)).toMatchObject({ created: 0 });
      expect(shelf(me.id)).toEqual(["Luka Doncic RC||1"]);
      expect(inCase()).toEqual([{ status: "available", n: 1 }, { status: "sold", n: 1 }]);
    }
    expect(getMyCard(me.id, id) as object).toMatchObject({ mine_at: "" }); // counting fewer here does not say "I have it again"
    for (let i = 0; i < 2; i++) await post(save, me, B); // the app has been told
    expect(shelf(me.id)).toEqual(["Luka Doncic RC|45880178|1"]);
    expect(inCase()).toEqual([{ status: "available", n: 1 }, { status: "sold", n: 1 }]);
  });
  it("and both sold stay sold", async () => {
    const me = makeUser(), id = old(me), show = createShow(me.id, { name: "S", starts_on: "2099-01-01", ends_on: "2099-01-02" });
    registerForShow(me.id, show.id, "1");
    addCardsToCase(me.id, show.id, [id]);
    const entry = getCase(getRegistration(me.id, show.id)!.id)[0].show_card_id;
    for (let i = 0; i < 2; i++) setStatus(me.id, entry, "sold");
    for (let i = 0; i < 2; i++) await post(save, me, A + B);
    expect(shelf(me.id)).toHaveLength(1);
    expect(getDb().prepare("SELECT DISTINCT status FROM show_cards").all()).toEqual([{ status: "sold" }]);
  });
  it("of which one was handed over stay one entry until the file has caught up", async () => {
    const me = makeUser(), id = old(me), key = getMyCard(me.id, id).dedupe_key;
    getDb().prepare("UPDATE cards SET quantity = 1 WHERE id = ?").run(id);
    getDb().prepare("INSERT INTO handovers (card_id, from_id, from_source, from_key, status, title, had, sold_at, done_at, created_at, whole) VALUES (?, ?, 'collectr', ?, 'done', 'Luka', 2, '2026-01-01', '2026-01-01', '2026-01-01', 0)").run(id, me.id, key);
    for (let i = 0; i < 2; i++) {
      expect(await post(preview, me, A + B)).toMatchObject({ count: 1, newCount: 0 });
      const r = await post(save, me, A + B);
      expect(r).toMatchObject({ created: 0 });
      expect(r.leftOut).toHaveLength(1);
      expect(listMyCards(me.id).map((c) => [c.id, c.quantity])).toEqual([[id, 1]]);
    }
    await post(save, me, B);
    expect(shelf(me.id)).toHaveLength(1);
    await post(save, me, B);
    expect(shelf(me.id)).toEqual(["Luka Doncic RC|45880178|1"]);
  });
  it("match in one pass over a big file", () => {
    const me = makeUser(), rows = Array.from({ length: 3000 }, (_, i) => luka(`cert ${45000000 + i}`)).join("");
    saveImport(me.id, "collectr", before(rows));
    const start = performance.now(), keyed = matchImport(rowsByKey(me.id, "collectr"), read(rows));
    expect(performance.now() - start).toBeLessThan(2000);
    expect(new Set(keyed.map((c) => c.dedupe_key)).size).toBe(3000);
  });
});

describe("notes from a file", () => {
  const NOTED = luka('"at PSA, back jan"');
  it("are the owner's alone until the owner says otherwise", async () => {
    const me = makeUser(), other = makeUser();
    expect((await post(preview, me, NOTED)).notes).toEqual([{ name: "Luka Doncic RC", note: "at PSA, back jan" }]);
    await post(save, me, NOTED);
    const [card] = listMyCards(me.id);
    expect(JSON.stringify(getMyCard(me.id, card.id))).not.toContain("back jan");
    expect(fileNotesOf(me.id, [card.id]).get(card.id)).toBe("at PSA, back jan");
    expect(fileNotesOf(other.id, [card.id]).size).toBe(0);
    expect(notesFromFiles(me.id)).toEqual([]);
    // It follows the file, and once buyers read the same words it is one note.
    await post(save, me, luka("back"));
    expect(fileNotesOf(me.id, [card.id]).get(card.id)).toBe("back");
    updateCard(me.id, card.id, { notes: "back" });
    expect(fileNotesOf(me.id, [card.id]).size).toBe(0);
    expect(notesFromFiles(me.id)).toEqual([]);
  });
  it("are public when the owner chose that, and are not asked about again", async () => {
    const me = makeUser();
    await post(save, me, NOTED, { showNotes: true });
    expect(listMyCards(me.id)[0].notes).toBe("at PSA, back jan");
    expect(notesFromFiles(me.id)).toEqual([]);
  });
  it("that were public before stay so, and are asked about once", async () => {
    for (const stay of [true, false]) {
      const me = makeUser();
      saveImport(me.id, "collectr", read(NOTED));
      getDb().prepare("UPDATE users SET notes_seen = 0 WHERE id = ?").run(me.id); // as it is for everybody from before
      await post(save, me, NOTED);
      expect(listMyCards(me.id)[0].notes).toBe("at PSA, back jan");
      expect(notesFromFiles(me.id)).toEqual([{ name: "Luka Doncic RC", note: "at PSA, back jan" }]);
      settleNotes(me.id, stay);
      expect(notesFromFiles(me.id)).toEqual([]);
      const [card] = listMyCards(me.id);
      expect([card.notes, fileNotesOf(me.id, [card.id]).get(card.id)]).toEqual(stay ? ["at PSA, back jan", undefined] : ["", "at PSA, back jan"]);
    }
  });
  it("go along in their own download, and with the account", async () => {
    const me = makeUser();
    await post(save, me, NOTED);
    expect(importCsv(cardsCsv(me.id)).cards[0].notes).toBe("at PSA, back jan");
    // A card that somebody else got stays as their record, and nothing the owner wrote does.
    getDb().prepare("INSERT INTO handovers (card_id, from_id, status, sold_at, created_at) VALUES (?, ?, 'done', '2026-01-01', '2026-01-01')").run(listMyCards(me.id)[0].id, me.id);
    deleteAccount(me.id, "password1");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 1 });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM file_notes").get()).toEqual({ n: 0 });
  });
});

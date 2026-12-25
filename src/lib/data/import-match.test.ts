import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { importCsv } from "@/lib/importers";
import { bulkSetIntent, countMyCards, listMyCards, saveImport, updateCard } from "./cards";
import { matchImport, rowsByKey } from "./import-match";
import { addCardsToCase, getCase, setStatus } from "./case";
import { createShow } from "./shows";
import { getRegistration, registerForShow } from "./vendors";
import { freshDb, makeUser } from "./testkit";

beforeEach(freshDb);

// One TCGplayer id for the card, whatever shape the copy is in.
const HEAD = "Name,Set,Number,Condition,Quantity,Market Price,TCGplayer ID\n";
const NM = "Snorlax,Jungle,11/64,NM,3,$80,45678\n";
const LP = "Snorlax,Jungle,11/64,LP,1,$50,45678\n";
const load = (userId: number, rows: string) => saveImport(userId, "generic", importCsv(HEAD + rows, "generic").cards);
const shelf = (userId: number) => Object.fromEntries(listMyCards(userId).map((c) => [c.id, `${c.name} ${c.condition} x${c.quantity} ${c.market_cents}`]));

describe("entries that share the platform's id", () => {
  it("stay the same cards when the file comes in another order", () => {
    const u = makeUser();
    const first = load(u.id, NM + LP);
    expect(first).toMatchObject({ created: 2 });
    const before = shelf(u.id);
    expect(Object.values(before)).toEqual(["Snorlax NM x3 8000", "Snorlax LP x1 5000"]);
    expect(load(u.id, LP + NM)).toMatchObject({ created: 0, updated: 2 });
    expect(shelf(u.id)).toEqual(before);
  });

  it("find their own row when only one is left in the file", () => {
    const u = makeUser();
    const [nm, lp] = load(u.id, NM + LP).cardIds;
    expect(load(u.id, LP.replace("$50", "$55"))).toMatchObject({ created: 0, updated: 1, cardIds: [lp] });
    expect(shelf(u.id)).toEqual({ [nm]: "Snorlax NM x3 8000", [lp]: "Snorlax LP x1 5500" });
  });

  it("get a row of their own when they turn up later, wherever they stand in the file", () => {
    const u = makeUser();
    const [nm] = load(u.id, NM).cardIds;
    const again = load(u.id, LP + NM);
    expect(again).toMatchObject({ created: 1, updated: 1 });
    expect(shelf(u.id)[nm]).toBe("Snorlax NM x3 8000");
    expect(new Set(listMyCards(u.id).map((c) => c.dedupe_key)).size).toBe(2);
    expect(load(u.id, NM + LP)).toMatchObject({ created: 0, updated: 2 });
  });

  it("tell two copies apart by intent, and still find them after the vendor changed it here", () => {
    const u = makeUser();
    const csv = (a: string, b: string) => importCsv(`Name,Set,PC,Quantity,Item ID\n${a}${b}`, "generic").cards;
    const keep = "Mew,Fossil,yes,1,9\n", sell = "Mew,Fossil,no,4,9\n";
    const ids = saveImport(u.id, "generic", csv(keep, sell)).cardIds;
    saveImport(u.id, "generic", csv(sell, keep));
    const at = () => Object.fromEntries(listMyCards(u.id).map((c) => [c.id, c.quantity]));
    expect(at()).toEqual({ [ids[0]]: 1, [ids[1]]: 4 });
    bulkSetIntent(u.id, ids, "for_trade");
    expect(saveImport(u.id, "generic", csv(keep, sell))).toMatchObject({ created: 0, updated: 2 });
    expect(countMyCards(u.id)).toBe(2);
  });

  it("are not added together when the id stands for two different cards", () => {
    const u = makeUser();
    const pika = "Pikachu,Jungle,60/64,NM,2,$20,45678\n";
    const [snorlax, pikachu] = load(u.id, NM + pika).cardIds;
    load(u.id, pika + NM);
    expect(shelf(u.id)).toEqual({ [snorlax]: "Snorlax NM x3 8000", [pikachu]: "Pikachu NM x2 2000" });
    // A third one is a new card, not either of these.
    expect(load(u.id, "Eevee,Jungle,51/64,NM,1,$9,45678\n")).toMatchObject({ created: 1, updated: 0 });
  });

  it("do not take the place of one that was handed over", () => {
    const u = makeUser();
    const [nm, lp] = load(u.id, NM.replace(",3,", ",1,") + LP).cardIds;
    const key = listMyCards(u.id).find((c) => c.id === nm)!.dedupe_key;
    getDb().prepare("INSERT INTO handovers (from_id, card_id, status, whole, had, from_source, from_key, title, sold_at, done_at, created_at) VALUES (?, ?, 'done', 1, 1, 'generic', ?, 'Snorlax', 'x', 'x', 'x')").run(u.id, nm, key);
    const again = load(u.id, LP + NM.replace(",3,", ",1,"));
    expect(again).toMatchObject({ created: 0, updated: 1, cardIds: [lp] });
    expect(again.leftOut).toHaveLength(1);
    expect(shelf(u.id)).toEqual({ [lp]: "Snorlax LP x1 5000" });
  });
});

describe("a card held in two conditions", () => {
  const both = (u: number, rows: string) => expect(load(u, rows)).toMatchObject({ created: 0, updated: 2 });
  it("stays two cards when the app renames its set, its number or the card", () => {
    const u = makeUser().id;
    const [nm, lp] = load(u, NM + LP).cardIds;
    both(u, (LP + NM).replaceAll("Jungle", "Pokemon Jungle"));
    both(u, (LP + NM).replaceAll("11/64", "11"));
    both(u, (NM + LP).replaceAll("Snorlax", "Relaxo").replaceAll("Jungle", "Dschungel"));
    expect(shelf(u)).toEqual({ [nm]: "Relaxo NM x3 8000", [lp]: "Relaxo LP x1 5000" });
  });

  it("stays two cards when the file has no set and the vendor filled it in on one of them", () => {
    const u = makeUser().id;
    const [nm] = load(u, (NM + LP).replaceAll("Jungle", "")).cardIds;
    updateCard(u, nm, { set_name: "Jungle" });
    both(u, (LP + NM).replaceAll("Jungle", ""));
  });

  it("does not become a third card that shares the set and the id", () => {
    const u = makeUser().id;
    load(u, NM + "Pikachu,Jungle,60/64,NM,2,$20,45678\n");
    expect(load(u, NM.replace("Snorlax,Jungle,11/64", "Eevee,Jungle,51/64") + "Pikachu,Jungle,60/64,NM,2,$20,45678\n")).toMatchObject({ created: 1, updated: 1 });
  });

  it("follows a corrected condition while the card is still theirs", () => {
    const u = makeUser().id;
    const [nm, lp] = load(u, NM + LP).cardIds;
    both(u, LP.replace(",LP,", ",MP,") + NM);
    expect(shelf(u)).toEqual({ [nm]: "Snorlax NM x3 8000", [lp]: "Snorlax MP x1 5000" });
  });

  it("does not make a slab of a raw card, nor a raw card of a slab", () => {
    const u = makeUser().id;
    const [nm, lp] = load(u, NM + LP).cardIds;
    updateCard(u, lp, { condition: "", grader: "PSA", grade: "9" });
    const again = load(u, NM + LP);
    expect(again).toMatchObject({ created: 1, updated: 1 });
    expect(shelf(u)[lp]).toBe("Snorlax  x1 5000");
    expect(again.cardIds).toContain(nm);
  });
});

describe("a card that was sold", () => {
  const sell = (u: number, cardId: number) => {
    const show = createShow(u, { name: `S ${u}`, starts_on: "2099-01-01", ends_on: "2099-01-02" });
    registerForShow(u, show.id, "1");
    addCardsToCase(u, show.id, [cardId]);
    setStatus(u, getCase(getRegistration(u, show.id)!.id)[0].show_card_id, "sold");
  };
  const ONE = NM.replace(",3,", ",1,");
  const MP = LP.replace(",LP,", ",MP,");

  it("is not taken over by another copy, alone in the file or not", () => {
    for (const other of [LP, ""]) {
      const u = makeUser().id;
      const [nm] = load(u, ONE + other).cardIds;
      sell(u, nm);
      expect(load(u, other + MP)).toMatchObject({ created: 1 });
      expect(shelf(u)[nm]).toBe("Snorlax NM x1 8000");
      expect(load(u, MP + other)).toMatchObject({ created: 0 });
    }
  });

  it("is still the same card while the app goes on counting it, renamed or not", () => {
    const u = makeUser().id;
    const [nm] = load(u, ONE + LP).cardIds;
    sell(u, nm);
    expect(load(u, LP + ONE)).toMatchObject({ created: 0, updated: 2 });
    expect(load(u, (LP + ONE).replaceAll("Jungle", "Pokemon Jungle"))).toMatchObject({ created: 0, updated: 2 });
  });
});

it("a lone card that the app renamed or regraded is still the same card", () => {
  const u = makeUser();
  const [id] = load(u.id, NM).cardIds;
  expect(load(u.id, NM.replace("Snorlax", "Snorlax (Holo)").replace(",NM,", ",LP,"))).toMatchObject({ created: 0, cardIds: [id] });
});

it("search finds a card by what the new file says, and by a detail only the vendor filled in", () => {
  const u = makeUser();
  const [id] = load(u.id, NM).cardIds;
  updateCard(u.id, id, { variant: "Holo" });
  load(u.id, NM.replace("Jungle", "Jungle Unlimited"));
  expect(listMyCards(u.id, { q: "snorlax holo unlimited" }).map((c) => c.id)).toEqual([id]);
});

it("copes with a file where thousands of cards share one id", () => {
  const u = makeUser();
  const cards = importCsv(HEAD + Array.from({ length: 5000 }, (_, i) => `Card ${i},Set,${i},NM,1,$1,7\n`).join(""), "generic").cards;
  saveImport(u.id, "generic", cards);
  const start = performance.now();
  const matched = matchImport(rowsByKey(u.id, "generic"), importCsv(HEAD + Array.from({ length: 5000 }, (_, i) => `Card ${4999 - i},Set,${4999 - i},NM,1,$1,7\n`).join(""), "generic").cards);
  expect(performance.now() - start).toBeLessThan(5000);
  expect(matched[0].dedupe_key).toBe(cards[4999].dedupe_key);
  // The worst case: the app renamed all of them, and none of them agrees with its row.
  const renamed = performance.now();
  matchImport(rowsByKey(u.id, "generic"), importCsv(HEAD + Array.from({ length: 5000 }, (_, i) => `Other ${i},New,${i + 9000},LP,1,$1,7\n`).join(""), "generic").cards);
  expect(performance.now() - renamed).toBeLessThan(5000);
});

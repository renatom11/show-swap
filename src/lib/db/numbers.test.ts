import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { bulkDeleteCards, createCard, createShow, registerForShow, saveImport } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { NUMBERED } from "./schema";
import { nextNumber } from "./numbers";
import { setUpDb } from "./setup";

const top = (what: string) => (getDb().prepare("SELECT top FROM numbers_used WHERE what = ?").get(what) as { top: number } | undefined)?.top ?? 0;
const writes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n;

it("a new row never gets the number of one that is gone, by whatever way it went", () => {
  freshDb();
  const u = makeUser("Hoops"), ids = saveImport(u.id, "collectr", Array.from({ length: 50 }, (_, i) => imported({ name: `Card ${i}`, dedupe_key: `k${i}` }))).cardIds;
  expect(ids).toEqual(ids.map((_, i) => ids[0] + i));
  bulkDeleteCards(u.id, ids.slice(20));
  const again = saveImport(u.id, "collectr", [imported({ name: "New", dedupe_key: "n1" }), imported({ name: "Newer", dedupe_key: "n2" })]).cardIds;
  expect(again).toEqual([ids[49] + 1, ids[49] + 2]);
  getDb().prepare("DELETE FROM cards").run();
  expect(createCard(u.id, { name: "Last" }).id).toBe(ids[49] + 3);
  const show = createShow(u.id, { name: "Hall", starts_on: "2030-01-01" }), reg = registerForShow(u.id, show.id, "A1").id;
  getDb().prepare("DELETE FROM show_vendors WHERE id = ?").run(reg);
  expect(registerForShow(u.id, show.id, "A1").id).toBe(reg + 1);
});

it("costs one more row written at most, however many go at once and in whatever order", () => {
  freshDb();
  const db = getDb(), u = makeUser("Hoops").id;
  for (const order of ["ASC", "DESC"]) {
    const add = db.prepare("INSERT INTO cards (id, owner_id, name) VALUES (?, ?, 'x')"), first = nextNumber("cards");
    for (let i = 0; i < 500; i++) add.run(first + i, u);
    db.exec("CREATE TEMP TABLE wrote (n)");
    for (const when of ["INSERT", "UPDATE"]) db.exec(`CREATE TEMP TRIGGER wrote_${when} AFTER ${when} ON main.numbers_used BEGIN INSERT INTO wrote VALUES (1); END`);
    for (const r of [db.prepare(`SELECT json_group_array(id) AS ids FROM (SELECT id FROM cards ORDER BY id ${order})`).get() as { ids: string }]) db.prepare("DELETE FROM cards WHERE id IN (SELECT value FROM json_each(?))").run(r.ids);
    expect((db.prepare("SELECT COUNT(*) AS n FROM wrote").get() as { n: number }).n).toBeLessThanOrEqual(1);
    expect(top("cards")).toBe(first + 499);
    db.exec("DROP TRIGGER wrote_INSERT; DROP TRIGGER wrote_UPDATE; DROP TABLE wrote");
  }
});

it("leaves room for what was deleted before it was written down, once", () => {
  freshDb();
  const db = getDb(), id = createCard(makeUser("Hoops").id, { name: "Mew" }).id;
  expect(top("cards")).toBe(0);
  db.prepare("DELETE FROM numbers_used").run();
  setUpDb(db as never);
  expect(top("cards")).toBe(id + 1000);
  const before = writes();
  setUpDb(db as never);
  expect([top("cards"), writes()]).toEqual([id + 1000, before]);
});

it("every INSERT into such a table says the number", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|testkit/.test(f));
  const found = files.flatMap((f) => [...readFileSync(`src/${f}`, "utf8").matchAll(new RegExp(`INTO (${NUMBERED.join("|")})\\s*\\(\\s*(\\w+)`, "g"))].map((m) => [f, m[1], m[2]]));
  expect(found.length).toBeGreaterThan(8);
  expect(found.filter(([, , first]) => first !== "id")).toEqual([]);
});

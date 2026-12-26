import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { routeFor, type Answers } from "@/lib/found/box";
import type { User } from "@/lib/types";
import { addCardsToCase, blockPerson, createCard, createShow, foundHall, getOrCreateThread, getShow, registerForShow, saveBuying, setFirstFrom, setBuyingFull, setDealerDoors, setShowHours } from ".";
import { freshDb, makeUser } from "./testkit";

let org: User, ann: User, bo: User, cy: User, show: number;
const day = (n: number) => new Date(Date.parse(showToday(null)) + n * 86_400_000).toISOString().slice(0, 10);
const old: Answers = { what: "baseball", year: "old", cases: "no", many: "box", plan: "sell" };
const s = () => getShow(show)!, names = (user = 0) => routeFor(foundHall(user, s())!, old, 5).stops.map((x) => x.table.name).sort();
const fill = (u: User, category: string, year: number, n = 10) => addCardsToCase(u.id, show, Array.from({ length: n }, (_, i) => createCard(u.id, { name: `${u.name} ${i}`, category, set_name: "Topps", year }).id));
beforeEach(() => {
  freshDb();
  [org, ann, bo, cy] = ["Org", "Ann", "Bo", "Cy"].map(makeUser);
  show = createShow(org.id, { name: "Hall", starts_on: day(0), ends_on: day(1) }).id;
  [ann, bo, cy].forEach((u, i) => registerForShow(u.id, show, `A${i + 1}`));
  saveBuying(ann.id, { says: { kinds: ["baseball"], line: "Tigers first, and I look at everything" } });
  fill(bo, "Baseball", 1965); fill(cy, "Basketball", 2021);
});

describe("the hall for somebody with a box", () => {
  it("has the tables that say it and the ones that show it, for anybody without an account", () => {
    expect(names()).toEqual(["Ann", "Bo"]);
    const hall = foundHall(0, s())!;
    expect(hall).toMatchObject({ wait: "", joined: 3, slug: s().slug });
    expect(hall.tables.find((t) => t.name === "Ann")).toMatchObject({ booth: "A1", total: 0, says: { kinds: ["baseball"], line: "" } });
    expect(hall.tables.find((t) => t.name === "Bo")).toMatchObject({ says: null, total: 10, kinds: [["baseball", 10], ["sport:old", 10]] });
  });
  it("sends nobody to a table that is full for today, taken down, paused, blocked or their own", () => {
    setBuyingFull(ann.id, s(), true);
    expect(names()).toEqual(["Bo"]);
    setBuyingFull(ann.id, s(), false);
    expect(names(ann.id)).toEqual(["Bo"]);
    const fan = makeUser("Fan");
    blockPerson(bo.id, fan.id);
    expect(names(fan.id)).toEqual(["Ann"]);
    getDb().prepare("UPDATE show_vendors SET removed_at = '2026-01-01' WHERE user_id = ?").run(bo.id);
    expect(names()).toEqual(["Ann"]);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', '2026-01-01')").run(ann.id);
    expect(names()).toEqual([]);
  });
  it("sends the sentence of a table along only where it makes smaller what they buy", () => {
    const line = "Women’s basketball. Nobody else asks, so ask me.", of = (name: string) => foundHall(0, s())!.tables.find((t) => t.name === name)!;
    expect([of("Ann").line, of("Ann").narrow]).toEqual([undefined, undefined]);
    saveBuying(cy.id, { says: { kinds: ["basketball"], names: ["WNBA"], line } });
    expect(of("Cy")).toMatchObject({ line, narrow: ["basketball", "basketball/old", "basketball/mid", "basketball/new"], says: { line: "" } });
  });
  it("says whom to write to, and not at a table that takes no first messages from this person", () => {
    const to = (user = 0) => Object.fromEntries(foundHall(user, s())!.tables.map((t) => [t.name, t.to]));
    const all = { Ann: ann.id, Bo: bo.id, Cy: cy.id };
    expect(to()).toEqual(all);
    setFirstFrom(bo.id, "known");
    expect(to()).toEqual({ ...all, Bo: undefined });
    const fan = makeUser("Fan");
    expect(to(fan.id)).toEqual({ ...all, Bo: undefined });
    // The table asked this person for something itself, so they know each other.
    const t = getOrCreateThread(fan.id, bo.id, { showId: show, wordless: true });
    getDb().prepare("INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?, ?, 'Hi', '2026-01-01')").run(t.id, bo.id);
    expect(to(fan.id)).toEqual(all);
  });
  it("sees a table that has just taken its cards out or said something else", () => {
    saveBuying(ann.id, { says: { kinds: ["hockey"] } });
    expect(names()).toEqual(["Bo"]);
  });
  it("never sends anybody in before the doors, and keeps to itself which tables would rather not have callers then", () => {
    const later = createShow(org.id, { name: "Later", starts_on: day(5) }).id;
    registerForShow(ann.id, later, "B1");
    setDealerDoors(ann.id, later, { welcome: "no" });
    setShowHours(org.id, later, [{ opens: 600, closes: 1020 }]);
    const hall = foundHall(0, getShow(later)!)!;
    expect(hall.wait).toMatch(/^The show opens on .+ at 10 AM\. Go then\./);
    expect(hall.now).toBeNull();
    expect(JSON.stringify(hall)).not.toMatch(/welcome/);
  });
  it("waits for the doors, for tomorrow, and ends with the show", () => {
    setShowHours(org.id, show, [{ opens: 600, closes: 1020 }, { opens: 600, closes: 900 }]);
    getDb().prepare("UPDATE shows SET timezone = 'UTC', starts_on = '2030-05-04', ends_on = '2030-05-05' WHERE id = ?").run(show);
    saveBuying(ann.id, { says: { kinds: ["baseball"], when: "closing" } });
    const at = (t: string) => foundHall(0, s(), new Date(t)), timing = (t: string) => at(t)!.tables.find((x) => x.name === "Ann")!.timing;
    expect(at("2030-05-04T08:00:00Z")!.wait).toBe("The doors open at 10 AM. These are the tables to go to then.");
    expect(at("2030-05-04T12:00:00Z")!.wait).toBe("");
    expect(timing("2030-05-04T16:30:00Z")).toMatch(/That is now/);
    expect(at("2030-05-04T18:00:00Z")!.wait).toMatch(/tomorrow/);
    expect(timing("2030-05-04T18:00:00Z")).not.toMatch(/now/);
    expect(at("2030-05-05T18:00:00Z")).toBeNull();
    expect(at("2030-05-07T12:00:00Z")).toBeNull();
  });
  it("writes nothing", () => {
    const db = getDb(), n = () => (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n, before = n();
    foundHall(0, s()); foundHall(cy.id, s());
    expect(n()).toBe(before);
  });
});

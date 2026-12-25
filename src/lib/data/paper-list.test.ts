import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { PAPER_KEPT_DAYS, addCardsToCase, createCard, createShow, deleteAccount, deletePaper, organizerDesk, paperOf, registerForShow, repeatShow, savePaper, sweepPastShows, todayIso, updateShow } from ".";
import { createUser } from "./accounts";
import { freshDb, makeUser } from "./testkit";

let organizer: User, other: User, dot: User, slabs: User, show: Show;
const PAPER = Array.from({ length: 35 }, (_, i) => `${i + 1} ${i === 16 ? "Dot" : i === 11 ? "Slabs" : `Zebra Table ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${i > 25 ? "x" : ""}`}`).join("\n");
const rows = () => (getDb().prepare("SELECT COUNT(*) AS n FROM paper_lists").get() as { n: number }).n;

beforeEach(() => {
  freshDb();
  organizer = createUser({ email: "org@example.com", name: "Org", password: "long enough" });
  [other, dot, slabs] = ["Other", "Dot Kowalski", "Slabs"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Hall", starts_on: todayIso() });
  registerForShow(dot.id, show.id, "47"); registerForShow(slabs.id, show.id, "12");
  addCardsToCase(slabs.id, show.id, [createCard(slabs.id, { name: "Lugia", category: "Pokemon" }).id]);
});

describe("the organizer's paper list", () => {
  it("takes 35 lines at once, and says who has joined with cards, without, or not", () => {
    expect(savePaper(organizer.id, show.id, PAPER)).toBe(35);
    const p = paperOf(organizer.id, show.id);
    expect([p.total, p.missing.length, p.bare.map((l) => l.name), p.ready.map((l) => l.name), p.extra]).toEqual([35, 33, ["Dot"], ["Slabs"], []]);
    expect(p.bare[0]).toMatchObject({ booth: "17", sameBooth: false, on: { booth: "47" } });
    expect(p.missing.map((l) => l.booth).slice(0, 3)).toEqual(["1", "2", "3"]);
    // One row, whatever its length. Saved again, it is the new one.
    savePaper(organizer.id, show.id, "1 Ann");
    expect([rows(), paperOf(organizer.id, show.id).total]).toEqual([1, 1]);
  });
  it("is for nobody else: not another account, a vendor of the show or another organizer", () => {
    savePaper(organizer.id, show.id, PAPER);
    for (const who of [other, dot]) {
      expect(() => paperOf(who.id, show.id)).toThrow("Only the organizer");
      expect(() => savePaper(who.id, show.id, "1 X")).toThrow("Only the organizer");
      deletePaper(who.id, show.id);
    }
    expect(paperOf(organizer.id, show.id).total).toBe(35);
  });
  it("is read by no other part of the site, and signs nobody up", () => {
    const src = join(__dirname, "../.."), users = [] as string[];
    for (const f of readdirSync(src, { recursive: true, encoding: "utf8" })) if (/\.tsx?$/.test(f) && !/\.test\./.test(f) && /\bpaper_lists\b|\bpaperOf\b/.test(readFileSync(join(src, f), "utf8"))) users.push(f);
    expect(users.sort()).toEqual(["app/shows/[slug]/edit/tables/PaperList.tsx", "lib/data/index.ts", "lib/data/leave-account.ts", "lib/data/paper-list.ts", "lib/db/schema.ts"]);
    savePaper(organizer.id, show.id, PAPER);
    expect(organizerDesk(organizer.id, show.id).tables).toHaveLength(2);
    expect(JSON.stringify(getDb().prepare("SELECT name FROM users").all())).not.toContain("Zebra");
  });
  it("can be deleted, goes with the account, and goes by itself after the show", () => {
    savePaper(organizer.id, show.id, PAPER);
    deletePaper(organizer.id, show.id);
    expect([rows(), paperOf(organizer.id, show.id).total]).toEqual([0, 0]);
    savePaper(organizer.id, show.id, PAPER);
    sweepPastShows(new Date(Date.now() + (PAPER_KEPT_DAYS - 2) * 86_400_000));
    expect(rows()).toBe(1);
    sweepPastShows(new Date(Date.now() + (PAPER_KEPT_DAYS + 2) * 86_400_000));
    expect(rows()).toBe(0);
    savePaper(organizer.id, show.id, PAPER);
    // The show stays, because vendors are part of it. The list does not.
    deleteAccount(organizer.id, "long enough");
    expect([rows(), getDb().prepare("SELECT id FROM shows").all().length]).toEqual([0, 1]);
  });
  it("starts the next show's field with the lines of this one, and saves nothing by itself", () => {
    savePaper(organizer.id, show.id, "17 Dot");
    const next = repeatShow(organizer.id, show.id, "2099-02-01");
    expect(paperOf(organizer.id, next.id)).toMatchObject({ text: "17, Dot", from: "Hall", total: 0, missing: [] });
    expect(rows()).toBe(1);
  });
  it("says what is wrong with an empty or a far too long one, and keeps the old one", () => {
    savePaper(organizer.id, show.id, "17 Dot");
    for (const [text, why] of [["  \n", "at least one line"], ["1 A\n".repeat(501), "500 lines is the most"], [`1 ${"x".repeat(200)}`, "too long for a name"]]) expect(() => savePaper(organizer.id, show.id, text)).toThrow(why);
    expect(paperOf(organizer.id, show.id).total).toBe(1);
    updateShow(organizer.id, show.id, { name: "Hall 2" });
    expect(paperOf(organizer.id, show.id).total).toBe(1);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, caseDemand, confirmReservation, createCard, createShow, createWant, getWalk, listNotifications, listWants, packList, peopleLooking, planShow, registerForShow, requestReservation,
  searchShow, wantedCounts,
} from ".";
import { FEWEST_PEOPLE, SETTLED_DAYS, counted } from "./small-groups";
import { freshDb, makeNewcomer, makeUser } from "./testkit";

let vault: User, other: User, regular: User, show: Show;
const card = (owner: User, name: string) => createCard(owner.id, { name, category: "Pokemon", set_name: "Skyridge", intent: "for_sale" }).id;
const hunt = (u: User, query: string) => { createWant(u.id, { query }); planShow(u.id, show.id, "going"); return u; };
const entry = (name: string) => searchShow(show.id, { q: name })[0].show_card_id;

beforeEach(() => {
  freshDb();
  [vault, other, regular] = ["Vault", "Other booth", "Regular"].map((n) => makeUser(n));
  show = createShow(vault.id, { name: "Novi", starts_on: "2090-01-10" });
  for (const [v, booth] of [[vault, "A1"], [other, "B2"]] as const) registerForShow(v.id, show.id, booth);
});

describe("made-up accounts", () => {
  it("do not make one person's want show up anywhere a vendor looks", () => {
    const lugia = card(vault, "Lugia"), gengar = card(vault, "Gengar");
    addCardsToCase(vault.id, show.id, [gengar]);
    for (const u of [regular, makeNewcomer("Sock 1"), makeNewcomer("Sock 2")]) { hunt(u, "lugia"); createWant(u.id, { query: "gengar" }); }
    const seen = () => [wantedCounts(vault.id, show.id, [lugia, gengar]), caseDemand(vault.id, show.id), peopleLooking(vault.id, [show.id]).get(show.id), packList(vault.id, show.id).suggestions.length, packList(vault.id, show.id).items[0].reasons];
    expect(seen()).toEqual([{}, { people: 0, cards: 0 }, undefined, 0, []]);
    // Nor when that vendor plays along with them.
    for (const s of listUsers("Sock")) confirmReservation(vault.id, requestReservation(s, entry("gengar")).id);
    expect(wantedCounts(vault.id, show.id, [lugia, gengar])).toEqual({});
    for (const n of ["Second", "Third"]) { const u = makeUser(n); hunt(u, "lugia"); createWant(u.id, { query: "gengar" }); }
    expect(seen()).toEqual([{ [lugia]: 3, [gengar]: 3 }, { people: 3, cards: 1 }, 3, 1, ["Held for Sock 1", "Held for Sock 2", "3 want lists match"]]);
  });
  it("count after some days", () => {
    const people = [makeNewcomer(), makeNewcomer(), regular].map((u) => u.id);
    expect(counted(vault.id, people)).toEqual(new Set([regular.id]));
    getDb().prepare("UPDATE users SET created_at = ?").run(new Date(Date.now() - SETTLED_DAYS * 24 * 3600_000 - 1000).toISOString());
    expect(counted(vault.id, people)).toEqual(new Set(people));
    expect(counted(regular.id, people).has(regular.id)).toBe(false);
    expect(counted(vault.id, people.slice(1)).size).toBeLessThan(FEWEST_PEOPLE);
  });
});

describe("somebody on their first day", () => {
  it("gets alerts, matches and a walk like anybody else", () => {
    const fresh = hunt(makeNewcomer("First day"), "gengar");
    addCardsToCase(vault.id, show.id, [card(vault, "Gengar")]);
    expect(listNotifications(fresh.id).some((n) => n.kind === "want")).toBe(true);
    expect(listWants(fresh.id)[0].match_count).toBe(1);
    expect(getWalk(fresh.id, show.id, "2090-01-10T17:00:00.000Z").stops).toHaveLength(1);
  });
  it("counts for a vendor once another one has held a card for them", () => {
    const lugia = card(vault, "Lugia");
    addCardsToCase(other.id, show.id, [card(other, "Snorlax")]);
    const fresh = hunt(makeNewcomer("First day"), "lugia");
    for (const u of [regular, makeUser("Second")]) hunt(u, "lugia");
    expect(wantedCounts(vault.id, show.id, [lugia])).toEqual({});
    const hold = requestReservation(fresh.id, entry("snorlax"));
    expect(wantedCounts(vault.id, show.id, [lugia])).toEqual({});
    confirmReservation(other.id, hold.id);
    expect(wantedCounts(vault.id, show.id, [lugia])).toEqual({ [lugia]: 3 });
  });
});

function listUsers(name: string): number[] {
  return (getDb().prepare("SELECT id FROM users WHERE name LIKE ? ORDER BY id").all(`${name}%`) as { id: number }[]).map((r) => r.id);
}

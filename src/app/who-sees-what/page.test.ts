// The page is a list of promises. Those that can be tried without a browser are tried here, with more than one account.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch() {}, push() {} }), usePathname: () => "/" }));

import {
  ASKS_KEPT_DAYS, MIN_ASKERS, addCardsToCase, caseDemand, createCard, createShow, createWant, getOrCreateThread, getShow, getThread, listForVendor, organizerAsks, pruneAsks, recordAsk, registerForShow,
  requestReservation, searchShow, sendMessage, todayIso, vendorAsks,
} from "@/lib/data";
import { USER_COLUMNS } from "@/lib/data/leave-account";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { SiteFooter } from "@/components/SiteFooter";
import type { User } from "@/lib/types";
import Page from "./page";

let vendor: User, other: User, organizer: User, fan: User, show: number, lugia: number;
const text = JSON.stringify;
beforeEach(() => {
  freshDb();
  [vendor, other, organizer, fan] = ["Vault", "Other", "Organizer", "Zebedee"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Hall", starts_on: todayIso() }).id;
  registerForShow(vendor.id, show, "A1"); registerForShow(other.id, show, "A2");
  addCardsToCase(vendor.id, show, [createCard(vendor.id, { name: "Lugia", category: "Pokemon" }).id]);
  lugia = searchShow(show)[0].show_card_id;
});

describe("who sees what", () => {
  it("speaks of everything people asked about, and says what it is not", () => {
    const html = renderToStaticMarkup(Page());
    expect(html).toContain("If you say that you can’t hear them call, whoever is at that table reads it when your number is called, and nobody else.");
    for (const id of ["email", "name", "searches", "wants", "cards", "walk", "hold", "messages", "children", "deleted"]) expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(/not a contract or a legal notice/);
    expect(html).toContain(`once ${MIN_ASKERS} different people did`);
    expect(renderToStaticMarkup(SiteFooter())).toContain('href="/who-sees-what"');
  });
  it("begins with what a table shows and what nobody sees, and has everything else under its own heading", () => {
    const html = renderToStaticMarkup(Page()), short = html.slice(html.indexOf("data-short"), html.indexOf("<details"));
    for (const t of ["With a table, anybody can see", "The name you chose", "booth", "how many are sold", "When you are away, and until when", "Nobody at a show can see", "Your email", "What you search for", "What you paid", "Your walk", "The site never asks your age", "Use a shop name, not your full name"]) expect(short).toContain(t);
    expect(html.match(/<details(?=[ >])/g)).toHaveLength(10);
    expect(html).not.toMatch(/<details[^>]* open/);
  });
  it("asks nobody's age: there is no place for one", () => {
    expect((getDb().prepare("SELECT name FROM pragma_table_info('users')").all() as { name: string }[]).filter((c) => /age$|birth|born/.test(c.name) && !/image|page|message|language/.test(c.name))).toEqual([]);
  });
  it("searches: no account is kept, words are told from three people on, and all of it goes", () => {
    const columns = (getDb().prepare("SELECT name FROM pragma_table_info('show_asks')").all() as { name: string }[]).map((c) => c.name);
    expect(columns.sort()).toEqual(["asked_at", "asker", "category", "found", "id", "key", "show_id", "words"].filter((c) => columns.includes(c)).sort());
    expect(Object.keys(USER_COLUMNS).some((c) => c.startsWith("show_asks."))).toBe(false);
    const ask = (visit: string) => recordAsk({ showId: show, visit, q: "mewtwo", userId: fan.id });
    ask("a"); ask("b");
    expect(text([organizerAsks(organizer.id, show), vendorAsks(vendor.id, show)])).not.toMatch(/mewtwo/i);
    expect(organizerAsks(organizer.id, show)).toMatchObject({ asked: 2 });
    ask("c");
    expect(organizerAsks(organizer.id, show).missing).toMatchObject([{ people: 3 }]);
    expect(text(vendorAsks(vendor.id, show).missing)).toMatch(/mewtwo/i);
    expect(text([organizerAsks(organizer.id, show), vendorAsks(vendor.id, show)])).not.toMatch(/zebedee/i);
    const end = Date.parse(getShow(show)!.ends_on);
    pruneAsks(new Date(end + (ASKS_KEPT_DAYS - 2) * 86_400_000));
    expect(getDb().prepare("SELECT 1 FROM show_asks").all()).toHaveLength(3);
    pruneAsks(new Date(end + (ASKS_KEPT_DAYS + 3) * 86_400_000));
    expect(getDb().prepare("SELECT 1 FROM show_asks").all()).toHaveLength(0);
  });
  it("want list: a vendor reads a number, and from three people on", () => {
    const people = [fan, makeUser("B"), makeUser("C")];
    people.slice(0, 2).forEach((p) => createWant(p.id, { query: "lugia" }));
    expect(caseDemand(vendor.id, show)).toEqual({ people: 0, cards: 0 });
    createWant(people[2].id, { query: "lugia" });
    expect(caseDemand(vendor.id, show)).toEqual({ people: 3, cards: 1 });
  });
  it("cards: nobody finds one that is in no case", () => {
    createCard(fan.id, { name: "Umbreon", category: "Pokemon" });
    expect(searchShow(show, { q: "umbreon" })).toEqual([]);
  });
  it("a hold: the vendor reads name, message and time, and nobody else does", () => {
    requestReservation(fan.id, lugia, "for my brother", "11:30");
    expect(listForVendor(vendor.id)).toMatchObject([{ requester_name: "Zebedee", note: "for my brother", eta: "11:30" }]);
    expect(text(listForVendor(vendor.id))).not.toContain(fan.email);
    expect(listForVendor(other.id)).toEqual([]);
    expect(listForVendor(organizer.id)).toEqual([]);
    expect(text(searchShow(show))).not.toMatch(/zebedee|brother|11:30/i);
  });
  it("messages: the two of them, without an email", () => {
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId: lugia });
    sendMessage(fan.id, t.id, "Is it still there?");
    expect(getThread(vendor.id, t.id).messages.map((m) => m.body)).toEqual(["Is it still there?"]);
    expect(text(getThread(vendor.id, t.id))).not.toContain(fan.email);
    for (const p of [other, organizer]) expect(() => getThread(p.id, t.id)).toThrow();
  });
});

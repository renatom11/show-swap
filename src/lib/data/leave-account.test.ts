import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, authenticate, completeReservation, completeTrade, confirmReservation, createCard, createSession, createShow, createUser, createWant, dealCards, claimDeal,
  deleteAccount, getMyCard, getOrCreateThread, getPassport, getShow, getShowBySlug, getThread, getTrade, getUser, getVendor, listForRequester, listMyCards, listThreads, proposeTrade,
  registerForShow, report, requestReservation, searchShow, sendMessage, showsLeftBehind, todayIso, userFromToken, blockPerson, listBlocked,
} from "./index";
import { GONE_MESSAGE, GONE_NAME, MAX_WRONG_DELETE, USER_COLUMNS } from "./leave-account";
import { freshDb, makeUser } from "./testkit";

let vendor: User, fan: User;
let show: number, slug: string, reg: number;
const PASSWORD = "password1";
function inCase(name: string, notes = ""): number {
  const id = createCard(vendor.id, { name, category: "Pokemon", intent: "sale_or_trade", notes, market_cents: 500 }).id;
  addCardsToCase(vendor.id, show, [id]);
  return (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
}
/** Every text in the whole database. */
const everything = () => (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
  .map(({ name }) => `${name}: ${JSON.stringify(getDb().prepare(`SELECT * FROM "${name}"`).all())}`).join("\n");

beforeEach(() => {
  freshDb();
  vendor = createUser({ email: "vault@example.com", name: "Vaultson Cards", password: PASSWORD, bio: "Zebra bio" });
  fan = makeUser("Casey");
  const s = createShow(makeUser("Organizer").id, { name: "Hall", starts_on: todayIso() });
  show = s.id; slug = s.slug;
  reg = registerForShow(vendor.id, show, "A1", "Zebra blurb").id;
});

describe("deleting an account", () => {
  it("knows every column that names an account", () => {
    const tables = (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    const columns = tables.flatMap((t) => (getDb().prepare(`SELECT "from" AS col FROM pragma_foreign_key_list('${t}') WHERE "table" = 'users'`).all() as { col: string }[]).map((c) => `${t}.${c.col}`));
    expect(columns.length).toBeGreaterThan(50);
    expect(columns.filter((c) => !(c in USER_COLUMNS)), "Say in USER_COLUMNS what happens to it, and empty it in remove()").toEqual([]);
    expect(Object.keys(USER_COLUMNS).filter((c) => !columns.includes(c))).toEqual([]);
  });
  it("asks for the password, not for ever, and refuses demo accounts", () => {
    const at = Date.now();
    for (let i = 0; i < MAX_WRONG_DELETE; i++) expect(() => deleteAccount(vendor.id, "wrong", at)).toThrow(/not your password/);
    expect(() => deleteAccount(vendor.id, PASSWORD, at)).toThrow(/Too many/);
    expect(getUser(vendor.id)?.name).toBe("Vaultson Cards");
    const demo = createUser({ email: "Fan@showswap.test", name: "Fan", password: PASSWORD });
    expect(() => deleteAccount(demo.id, PASSWORD)).toThrow(/shared demo accounts/);
    expect(authenticate("fan@showswap.test", PASSWORD)).not.toBeNull();
  });
  it("leaves nothing of theirs, wherever it was, and frees the email", () => {
    const a = inCase("Lugia", "Zebra cost"), b = inCase("Mew");
    completeReservation(vendor.id, confirmReservation(vendor.id, requestReservation(fan.id, a, "for me").id).id, "sold");
    const thread = getOrCreateThread(fan.id, vendor.id, { showCardId: b });
    sendMessage(fan.id, thread.id, "Hello there");
    sendMessage(vendor.id, thread.id, "Zebra words");
    createWant(vendor.id, { query: "Zebra Pikachu" });
    report(fan.id, "vendor", reg);
    const { token } = createSession(vendor.id);
    deleteAccount(vendor.id, PASSWORD);
    const left = everything();
    for (const word of [/zebra/i, /vaultson/i, /vault@example/i]) expect(left).not.toMatch(word);
    expect(userFromToken(token)).toBeNull();
    expect(authenticate("vault@example.com", PASSWORD)).toBeNull();
    for (const [column, what] of Object.entries(USER_COLUMNS)) {
      const [table, col] = column.split(".");
      if (what === "delete") expect((getDb().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).get(vendor.id) as { n: number }).n, column).toBe(0);
    }
    expect(createUser({ email: "vault@example.com", name: "Next", password: PASSWORD }).id).not.toBe(vendor.id);
    expect(getVendor(reg)).toBeNull();
    expect(searchShow(show)).toEqual([]);
    // The buyer's side: what they bought, and what they wrote.
    expect(listForRequester(fan.id)).toMatchObject([{ status: "completed", card_name: "Lugia" }].map(({ status }) => ({ status })));
    expect(listThreads(fan.id)).toMatchObject([{ other_name: GONE_NAME }]);
    expect(getThread(fan.id, thread.id).messages.map((m) => m.body)).toEqual(["Hello there", GONE_MESSAGE]);
    expect(() => sendMessage(fan.id, thread.id, "Hm")).toThrow(/at the moment/);
  });
  it("lets a buyer still add the card they bought, and its passport says a collector", () => {
    const a = inCase("Lugia"), b = inCase("Mew");
    const sell = (id: number) => completeReservation(vendor.id, confirmReservation(vendor.id, requestReservation(fan.id, id).id).id, "sold");
    sell(a); sell(b);
    const before = dealCards(fan.id).find((d) => d.title.startsWith("Lugia"))!;
    claimDeal(fan.id, before.deal);
    deleteAccount(vendor.id, PASSWORD);
    claimDeal(fan.id, dealCards(fan.id).find((d) => d.title.startsWith("Mew"))!.deal);
    const mine = listMyCards(fan.id);
    expect(mine.map((c) => c.name)).toEqual(["Lugia", "Mew"]);
    for (const c of mine) {
      const p = JSON.stringify(getPassport(c.id));
      expect(p).toMatch(/a collector/);
      expect(p).not.toMatch(/Vaultson/);
    }
    expect(getMyCard(fan.id, mine[0].id).quantity).toBe(1);
  });
  it("keeps a finished trade as the other person's record, and ends an open one", () => {
    const eevee = createCard(fan.id, { name: "Eevee", intent: "sale_or_trade" }).id, ditto = createCard(fan.id, { name: "Ditto", intent: "sale_or_trade" }).id;
    const done = proposeTrade(fan.id, { attendeeCards: [eevee], vendorCards: [inCase("Lugia")] });
    acceptTrade(vendor.id, done.id);
    completeTrade(vendor.id, done.id);
    const open = proposeTrade(fan.id, { attendeeCards: [ditto], vendorCards: [inCase("Mew")] });
    acceptTrade(vendor.id, open.id);
    deleteAccount(vendor.id, PASSWORD);
    expect(getTrade(fan.id, done.id)).toMatchObject({ status: "completed", get: [{ name: "Lugia" }], give: [{ name: "Eevee" }] });
    expect(getTrade(fan.id, open.id).status).toBe("cancelled");
    expect(listThreads(fan.id).some((t) => t.unread > 0)).toBe(true);
  });
  it("takes their shows along, but not one that other vendors are part of", () => {
    const own = createShow(vendor.id, { name: "Nobody else", starts_on: todayIso() });
    const shared = createShow(vendor.id, { name: "Shared", starts_on: todayIso() });
    registerForShow(vendor.id, own.id); registerForShow(fan.id, shared.id);
    expect(showsLeftBehind(vendor.id)).toEqual(["Shared"]);
    deleteAccount(vendor.id, PASSWORD);
    expect(getShow(own.id)).toBeNull();
    expect(getShowBySlug(shared.slug)).toMatchObject({ name: "Shared", vendor_count: 1 });
    expect(getShowBySlug(slug)).not.toBeNull();
  });
  it("works for a paused account and cleans up blocks", () => {
    blockPerson(fan.id, vendor.id);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', 'why', '2026-01-01')").run(vendor.id);
    deleteAccount(vendor.id, PASSWORD);
    expect(listBlocked(fan.id)).toEqual([]);
    expect(() => deleteAccount(vendor.id, PASSWORD)).toThrow(/not here/);
    expect(() => deleteAccount(vendor.id, "")).toThrow(/not here/);
  });
});

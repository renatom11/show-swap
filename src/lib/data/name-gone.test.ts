// VICTOR-28: "the name goes at once", also out of the sentences that other people read.
import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { seedDemo } from "@/lib/demo/seed";
import { showToday } from "@/lib/format";
import * as D from "./index";
import { withoutName } from "./name-gone";
import { freshDb, makeUser } from "./testkit";

const PASSWORD = "password1";
const tables = () => (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
/** Every row of the whole database that has these words in it. */
const rowsWith = (words: string) => tables().flatMap((t) => getDb().prepare(`SELECT * FROM "${t}"`).all().map((r) => `${t}: ${JSON.stringify(r)}`)).filter((r) => r.includes(words));

describe("a name in a sentence", () => {
  it("is taken out at the start, in the middle and before ’s, and not out of a longer word or name", () => {
    expect(withoutName("Vic says you swapped. Ask Vic. Vic’s table", "Vic")).toBe("Somebody who left says you swapped. Ask somebody who left. Somebody who left’s table");
    expect(withoutName("Victor and Vic’s Cards want what Vic has", "Vic", ["Vic’s Cards"])).toBe("Victor and Vic’s Cards want what somebody who left has");
    expect(withoutName("A.J. (Cards) says hello", "A.J. (Cards)")).toBe("Somebody who left says hello");
  });
  it("that is also a card or an everyday word goes only where it is surely a person", () => {
    expect(withoutName("Lugia says that Lugia is on hold. A trade with Lugia.", "Lugia", [], true)).toMatch(/^Somebody who left says .* A trade with somebody who left\.$/);
    expect(withoutName("Trade agreed: meet at A12", "Trade", [], true)).toBe("Trade agreed: meet at A12");
  });
});

it("nothing keeps the name of somebody who did a bit of everything", () => {
  freshDb();
  const [org, vault, paldea] = ["Org", "Vault", "Paldea"].map((n) => makeUser(n));
  const victor = D.createUser({ email: "v@example.com", name: "Victorious Q", password: PASSWORD }), today = showToday(null);
  const show = D.createShow(org.id, { name: "Hall", starts_on: today }), db = getDb();
  D.registerForShow(vault.id, show.id, "A12"); D.registerForShow(paldea.id, show.id, "B7");
  const card = (u: { id: number }, name: string, more = {}) => D.createCard(u.id, { name, category: "Pokemon", intent: "sale_or_trade", market_cents: 5000, ...more }).id;
  const entry = (id: number) => (db.prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
  const cased = (u: { id: number }, name: string) => { const id = card(u, name); D.addCardsToCase(u.id, show.id, [id]); return entry(id); };
  // A hold, a question, a trade with a claim, and a table of their own with somebody who holds, trades and buys there.
  D.requestReservation(victor.id, cased(vault, "Mew"), "please");
  D.sendMessage(victor.id, D.getOrCreateThread(victor.id, vault.id, { showCardId: cased(vault, "Eevee") }).id, "Is it there?");
  const t = D.proposeTrade(victor.id, { attendeeCards: [card(victor, "Jordan")], vendorCards: [cased(vault, "Lugia")], note: "" }).id;
  D.acceptTrade(vault.id, t); D.completeTrade(vault.id, t); D.tradeHappened(victor.id, t, true); D.notTheCard(victor.id, t);
  const table = D.registerForShow(victor.id, show.id, "C3").id, ho = cased(victor, "Ho-Oh");
  D.confirmReservation(victor.id, D.requestReservation(paldea.id, ho, "").id);
  const back = D.proposeTrade(paldea.id, { attendeeCards: [card(paldea, "Snorlax")], vendorCards: [cased(victor, "Abra")], note: "" }).id;
  D.declineTrade(victor.id, back);
  db.prepare("INSERT INTO walk_seen (user_id, show_id, show_card_id, show_vendor_id, title, vendor, booth) VALUES (?, ?, ?, ?, 'Ho-Oh', 'Victorious Q', 'C3')").run(paldea.id, show.id, ho, table);
  db.prepare("INSERT INTO bought (user_id, tap, show_id, show_card_id, name, show_vendor_id, vendor, booth, at) VALUES (?, 't1', ?, ?, 'Ho-Oh', ?, 'Victorious Q', '', '2026-01-01')").run(paldea.id, show.id, ho, table);
  db.prepare("INSERT INTO day_shares (token, user_id, show_id, side, doc, named, created_at, updated_at) VALUES ('x', ?, ?, 'walk', ?, ?, '', '')").run(paldea.id, show.id, JSON.stringify({ facts: { side: "walk", cards: [{ from: "Victorious Q" }] } }), JSON.stringify({ "Victorious Q": [victor.id] }));
  const claim = () => D.apartAt(vault.id, show.id).map((a) => a.text), kept = rowsWith("Victorious Q").map((r) => r.split(":")[0]);
  expect(claim()).toEqual(["Victorious Q says about your trade: Lugia is not the card you agreed on. See what to do now."]);
  expect(new Set(kept)).toEqual(new Set(["users", "notifications", "walk_seen", "bought", "day_shares", ...kept]));
  expect(D.whatNow(show, vault.id).suggestions.some((s) => JSON.stringify(s).includes("Victorious Q"))).toBe(true);
  D.deleteAccount(victor.id, PASSWORD);
  expect(rowsWith("Victorious Q")).toEqual([]);
  expect(claim()).toEqual(["Somebody who left says about your trade: Lugia is not the card you agreed on. See what to do now."]);
  expect(JSON.stringify([D.whatNow(show, vault.id), D.newsOf(vault.id), D.listThreads(vault.id), D.listNotifications(vault.id), D.listNotifications(paldea.id)])).not.toContain("Victorious Q");
});

it("the alerts of the whole demo show, one person after the other", () => {
  freshDb();
  seedDemo(() => PASSWORD);
  const db = getDb(), people = db.prepare("SELECT id, name FROM users ORDER BY id").all() as { id: number; name: string }[];
  for (const p of people.filter((x) => db.prepare("SELECT 1 FROM notifications WHERE instr(text, ?) > 0").get(x.name)).slice(0, 8)) {
    db.prepare("UPDATE users SET email = ? WHERE id = ?").run(`gone${p.id}@example.com`, p.id);
    D.deleteAccount(p.id, PASSWORD);
    // What people typed in a message is theirs, and a passport made up for the demo knows no account.
    expect(rowsWith(p.name).filter((r) => !/^(?:messages|passport_pages|users|threads):/.test(r)), p.name).toEqual([]);
  }
}, 90_000);

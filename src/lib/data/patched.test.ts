// ./../db/by-row.test.ts writes cards one by one at one show. This is a whole hall: holds, sales, deals, taking a sale back, moves, two shows, a table
// that leaves, an account that goes, one of several copies sold and back. After any number of them everything that is kept says what a fresh read says.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { todayIso } from "@/lib/format";
import {
  acceptTrade, addCardsToCase, addToWalk, applyListToCase, bulkUpdateCase, cancelReservation, cancelTrade, completeReservation, completeTrade, confirmReservation, createCard, createShow, declineReservation, deleteAccount, deleteCard, getRegistration,
  getShowStats, leaveShow, proposeTrade, registerForShow, removeFromCase, removeManyFromCase, requestReservation, saveImport, saveQuick, setLocation, setStatus, updateCard, updateRegistration,
} from ".";
import { createUser } from "./accounts";
import { holdsIn, ownCards, ownCardsLeft, ticksIn, visitsIn } from "./case-desk";
import { printedIn } from "./pocket";
import { cameLaterIn, cardsIn, howIn, listedAt, openCases } from "./sheets";
import { comingTo } from "./set-room";
import { ownedInSets, setNames } from "./sets";
import { searchShow } from "./case";
import { gotLent, lendCards, offerLent, openLent, returnLent } from "./lent";
import { freshDb, imported, makeUser } from "./testkit";

beforeEach(() => freshDb());

const JUNGLE = "pokemon:jungle";
const SEEDS = process.env.SEEDS ? Array.from({ length: Number(process.env.SEEDS) }, (_, i) => i + 100) : [1, 2];
describe("what is kept about a hall", () => {
  it.each(SEEDS)("says what a fresh read says, after anything (%i)", (seed0) => {
    let seed = seed0 * 7919;
    // By the high bits: the low ones of this row of numbers repeat, and some kinds of change then never came up together.
    const dice = (n: number) => Math.floor(((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 2 ** 31) * n);
    const one = <T>(list: readonly T[]) => list[dice(list.length)];
    const db = getDb(), ids = (sql: string, ...p: number[]) => (db.prepare(sql).all(...p) as { id: number }[]).map((r) => r.id);
    const boss = makeUser("Boss"), fans = ["Fan", "Fay"].map((x) => makeUser(x));
    const shows = [1, 2].map((k) => createShow(boss.id, { name: `Hall ${k}`, starts_on: todayIso(), timezone: "UTC" }).id);
    let made = 0;
    const vendor = (): User => { const v = createUser({ email: `v${made++}@t.test`, name: `V${made}`, password: "password12" }); for (const s of shows) if (s === shows[0] || dice(2)) registerForShow(v.id, s, `A${made}`); return v; };
    const vendors = [vendor(), vendor(), vendor()], names = ["Mew", "abra", "Zubat", "Élan", "pikachu 😀"];
    const everything = () => ({
      halls: shows.map((s) => ({ listed: listedAt(s), open: openCases(s), stats: getShowStats(s), coming: [...comingTo(s)].sort(), found: searchShow(s, { q: "mew" }).map((e) => [e.id, e.status, e.name]) })),
      tables: ids("SELECT id FROM show_vendors ORDER BY id").map((t) => ({
        cards: [...cardsIn(t).values()].sort((a, b) => a.id - b.id), printed: [...printedIn(t)].sort((a, b) => a.show_card_id - b.show_card_id), how: howIn(t), late: cameLaterIn(t), holds: holdsIn(t), visits: visitsIn(t), ticks: ticksIn(t),
      })),
      people: vendors.map((v) => ({ own: ownCards(v.id), left: ownCardsLeft(v.id) })),
      sets: [ownedInSets([...vendors, ...fans].map((p) => p.id), [JUNGLE]), setNames([{ id: 1, key: JUNGLE, have: new Map(), total: null } as never])],
    });
    const plain = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;
    let compared = 0, lent = 0;
    const split = new Set<number>();
    const worked = new Set<number>();
    for (let i = 0; i < 260; i++) {
      const k = dice(3), v = vendors[k], fan = one(fans), show = one(shows), cards = ids("SELECT id FROM cards WHERE owner_id = ?", v.id);
      const mine = ids("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ?", v.id), asked = (status: string) => ids(`SELECT r.id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND r.status = '${status}'`, v.id);
      const deals = (status: string) => ids(`SELECT id FROM trades WHERE vendor_id = ? AND status = '${status}'`, v.id);
      const what = dice(37);
      try {
        if (what < 2 || !cards.length) createCard(v.id, { name: one(names), category: "Pokemon", set_name: "Jungle", card_number: `${1 + dice(60)}/64`, quantity: 1 + dice(4), intent: "sale_or_trade" });
        else if (what === 2) saveQuick(v.id, show, [{ key: `q-${i}abcd`, text: `${one(names)} Jungle PSA ${1 + dice(9)}` }]);
        else if (what === 3) addCardsToCase(v.id, show, [one(cards), one(cards), one(cards)]);
        else if (what === 4) updateCard(v.id, one(cards), { name: one(names), grade: String(dice(9)), grader: "PSA", quantity: 1 + dice(4) });
        else if (what < 7) setStatus(v.id, one(mine), one(["available", "sold", "traded", "available"] as const));
        else if (what === 7) setLocation(v.id, one(mine), one(["on_floor", "behind_case", "off_site"] as const));
        else if (what === 8) { if (dice(3) === 0) removeFromCase(v.id, one(mine)); else setStatus(v.id, one(mine), "available"); }
        else if (what === 9 && dice(3) === 0) removeManyFromCase(v.id, [one(mine), one(mine)]);
        else if (what === 10 && dice(3) === 0) deleteCard(v.id, one(cards));
        else if (what === 11) bulkUpdateCase(v.id, [one(mine), one(mine), one(mine)], dice(2) ? { location: "behind_case" } : { status: "sold" });
        else if (what < 15) requestReservation(fan.id, one(mine));
        else if (what < 17) confirmReservation(v.id, one(asked("pending")));
        else if (what === 17) completeReservation(v.id, one(asked("confirmed")), one(["available", "sold", "traded"] as const));
        else if (what === 18) declineReservation(v.id, one(asked(dice(2) ? "confirmed" : "pending")));
        else if (what === 19) { const id = one(asked("confirmed")); cancelReservation((db.prepare("SELECT requester_id AS id FROM reservations WHERE id = ?").get(id) as { id: number }).id, id); }
        else if (what === 20) addToWalk(fan.id, one(mine));
        else if (what === 21) saveImport(v.id, "generic", names.map((name) => imported({ name, grade: String(dice(3)) })));
        else if (what === 22) { const own = createCard(fan.id, { name: one(names), intent: "sale_or_trade" }).id; acceptTrade(v.id, proposeTrade(fan.id, { attendeeCards: [own], vendorCards: [one(mine)] }).id); }
        else if (what === 23) { if (dice(3)) completeTrade(v.id, one(deals("accepted"))); else cancelTrade(v.id, one(deals("accepted"))); }
        else if (what === 24) updateRegistration(v.id, one(ids("SELECT id FROM show_vendors WHERE user_id = ?", v.id)), { booth: `B${i}` });
        else if (what === 25) { if (getRegistration(v.id, show) && dice(2)) leaveShow(v.id, show); else registerForShow(v.id, show, `C${i}`); applyListToCase(v.id, show, cards.slice(0, 5).map((id) => ({ card_id: id })) as never); }
        // Somebody else's card in this case: put there, asked for, given back by one of the two or by both.
        else if (what === 27 || what === 28) {
          const from = dice(2) ? fan : one(vendors);
          if (from === fan && dice(2)) createCard(fan.id, { name: one(names), category: "Pokemon", grader: "PSA", grade: "9", cert_number: `${7000 + i}`, quantity: 1 + dice(2), intent: "sale_or_trade" });
          offerLent(from.id, show, [one(ids("SELECT id FROM cards WHERE owner_id = ?", from.id))]);
          const o = db.prepare("SELECT id, code, cards FROM lent_offers WHERE owner_id = ?").get(from.id) as { id: number; code: string; cards: string };
          openLent(v.id, show, o.code); gotLent(v.id, o.id, JSON.parse(o.cards) as number[]);
          lendCards(from.id, o.id, (db.prepare("SELECT v FROM lent_offers WHERE id = ?").get(o.id) as { v: number }).v);
          lent++;
        } else if (what === 29) {
          const r = db.prepare("SELECT id, owner_id FROM lent_cards WHERE vendor_id = ? AND state = 'in' ORDER BY id LIMIT 1").get(v.id) as { id: number; owner_id: number };
          if (dice(2)) returnLent(r.owner_id, r.id, true); else { returnLent(v.id, r.id, true); if (dice(2)) returnLent(r.owner_id, r.id, true); }
        } else if (what === 30) { const c = one(ids("SELECT card_id AS id FROM lent_cards WHERE state = 'in'")); const by = (db.prepare("SELECT owner_id AS id FROM cards WHERE id = ?").get(c) as { id: number }).id; updateCard(by, c, dice(2) ? { intent: one(["pc", "for_sale"] as const) } : { market_cents: 100 * i }); }
        // One of several copies goes, or comes back (./copies.ts).
        else if (what > 30) {
          const back = dice(3) === 0;
          setStatus(v.id, one(ids(`SELECT sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.owner_id = ? AND ${back ? "c.copy_of IS NOT NULL AND c.quantity < 1" : "c.quantity > 1 AND sc.status IN ('available', 'reserved')"}`, v.id)), back ? "available" : one(["sold", "traded"] as const));
        }
        else if (dice(4) === 0) { deleteAccount(v.id, "password12"); vendors[k] = vendor(); }
        worked.add(what);
        for (const id of ids("SELECT id FROM cards WHERE copy_of IS NOT NULL AND quantity < 1")) split.add(id);
      } catch { /* most of them are not allowed at some moment, and what was half written is taken back */ }
      // Asked for now and then, so that sometimes one thing has changed since and sometimes many.
      if (dice(3)) continue;
      const kept = plain(everything());
      if (dice(2)) continue;
      db.exec("SELECT 1"); // counts as a change of everything
      expect(kept, `after step ${i}: ${what}`).toEqual(plain(everything()));
      compared++;
    }
    expect(compared).toBeGreaterThan(20);
    expect(split.size, "copies that went while others stayed").toBeGreaterThan(1);
    expect(lent, "cards that went into somebody else's case").toBeGreaterThan(2);
    expect(worked.size, "kinds of change that went through").toBeGreaterThan(18);
  }, 120_000);
});

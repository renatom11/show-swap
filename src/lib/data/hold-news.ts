// What whoever asked for a hold hears about it: a yes, a no, and every way it can end. One alert for each hold, which always says how it is
// now: when that changes, the old one goes and the new one is unread and on top. The pages they have open say it too (./news.ts).
//  - Never who got the card. "It has been sold" is all there is to know, also when the vendor was asked and said who.
//  - What they did themselves is no news: taking the hold back, or coming for the card.
//  - Not after the show: nobody is waiting then.
//  - A deal that made the hold (a trade, a loop, a lot) tells its own story: `quiet` in ./reservations.ts.
import { CARD_BOOTH, whereWhen } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { showPhase } from "@/lib/format";
import type { Card, CardLocation, CaseEntry, Show } from "@/lib/types";
import { copiesOf } from "./best";
import { tellLatest } from "./bring";
import { getCaseEntry } from "./case";
import { stir } from "./news";
import { notify, rowKey } from "./notifications";
import { shownSql } from "./part";
import { ringHold } from "./ring";
import { leftHere } from "./same-day";
import { closedTo } from "./standing";
import { cardOfEntry, knowsItIsThere, toldGone } from "./told-gone";
import { cleanIds, nowIso } from "./util";

type Row = Pick<Card, "name" | "grader" | "grade"> & Pick<Show, "starts_on" | "ends_on" | "timezone"> &
  { id: number; asks: number; copies: number; asked_with: number; created_at: string; person: number; status: string; entry: number; location: CardLocation; vendor: string; vendor_id: number; booth: string; show_id: number; slug: string; show: string };
export type HoldNews = "yes" | "no" | "released" | "sold" | "traded" | "out" | "left" | "again" | "back";

function rowsOf(where: "r.id" | "r.show_card_id", ids: readonly number[]): Row[] {
  return getDb().prepare(
    `SELECT c.name, c.grader, c.grade, r.id, r.asks, r.copies, r.asked_with, r.created_at, r.requester_id AS person, r.status, sc.id AS entry, sc.location, v.name AS vendor, v.id AS vendor_id, ${CARD_BOOTH} AS booth,
            s.id AS show_id, s.slug, s.name AS show, s.starts_on, s.ends_on, s.timezone
     FROM json_each(?) j CROSS JOIN reservations r ON ${where} = j.value JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     JOIN shows s ON s.id = sv.show_id JOIN users v ON v.id = sv.user_id JOIN cards c ON c.id = sc.card_id
     ${where === "r.id" ? "" : "WHERE r.status IN ('pending','confirmed')"} ORDER BY r.id`,
  ).all(JSON.stringify(cleanIds(ids))) as Row[];
}
const titled = (r: Row) => [r.name.trim(), r.grader, r.grade].filter(Boolean).join(" ");
/** What is kept for them: "Lugia", "4 Lugia", "2 of the 4 Lugia you asked for". Never how many there are. */
const keptOf = (r: Row) => (r.copies < r.asks ? `${r.copies} of the ${r.asks} ${titled(r)} you asked for` : r.copies > 1 ? `${r.copies} ${titled(r)}` : titled(r));
const keyFor = (r: Pick<Row, "id" | "created_at" | "show_id">) => `hold:${rowKey(r)}:show:${r.show_id}:`;

/** Copies of the same card at the show that this person could have instead. */
export const copiesLeft = (e: CaseEntry, userId: number): CaseEntry[] => copiesOf(e, userId).filter((c) => c.show_card_id !== e.show_card_id && c.status === "available" && c.location !== "off_site");
function others(r: Row): number {
  const e = getCaseEntry(r.entry);
  return e ? copiesLeft(e, r.person).length : 0;
}

const OUT = "It is no longer in their case, ", ENDED = "so your hold has ended.", NOBODY = "so nobody is holding it for you.";
function words(r: Row, how: HoldNews): { text: string; href: string } {
  const it = titled(r), got = keptOf(r), had = r.status === "confirmed", card = `/shows/${r.slug}/cards/${r.entry}`;
  const was = had ? hadIt(r) : askedIt(r), so = had ? ENDED : NOBODY;
  switch (how) {
    case "yes": return { text: `${r.vendor} is holding ${got} for you: ${whereWhen(r.show, r)}.${r.location === "off_site" && showPhase(r) === "live" ? " It is not at the show now, so message them before you walk over." : ""}`, href: card };
    case "again": return { text: had ? `${r.vendor} is holding ${got} for you after all: ${whereWhen(r.show, r)}.` : `${it} is not gone after all. ${r.vendor} has your question about it again: ${whereWhen(r.show, r)}.`, href: card };
    case "back": return { text: `${it} is back. ${r.vendor} ${had ? `is holding ${r.copies > 1 ? "them" : "it"} for you again` : "has your question about it again"}.`, href: card };
    case "no": return { text: `${r.vendor} can’t hold ${it} for you: ${whereWhen(r.show, r)}.`, href: card };
    case "released": return { text: `${was} They have let it go, ${so}`, href: card };
    case "out": return { text: `${was} ${OUT}${so}`, href: "/reservations" };
    case "left": return { text: `${was} They do not have a table there any more, ${so}`, href: "/reservations" };
    case "sold": case "traded": {
      const n = others(r);
      return { text: `${was} It has been ${how}, ${so}${n ? ` ${n} other ${n === 1 ? "copy" : "copies"} here.` : ""}`, href: n ? card : "/reservations" };
    }
  }
}

const awayKey = (entry: number, person: number) => `not-coming:${entry}:${person}`;
/** For the vendor: whoever a card was kept for is not coming for it. One line for a card and a person, the newest. Never why, and never what they bought instead. */
export function tellNotComing(reservationId: number): void {
  const [r] = rowsOf("r.id", [reservationId]);
  if (!r || showPhase(r) === "past" || closedTo(r.vendor_id).has(r.person)) return;
  const e = getCaseEntry(r.entry), who = (getDb().prepare("SELECT name FROM users WHERE id = ?").get(r.person) as { name: string }).name, them = r.copies > 1;
  forgetKey(r.vendor_id, awayKey(r.entry, r.person));
  notify(r.vendor_id, { kind: "not-coming", text: `${who} is not coming for ${them ? `${r.copies} ` : ""}${titled(r)}.${e?.status === "available" ? ` ${them ? "They are" : "It is"} free again.` : ""}`, href: "/reservations?tab=requests", dedupeKey: awayKey(r.entry, r.person) });
}
/** They want it again after all. */
export const comingAgain = (vendorId: number, entry: number, person: number): void => forgetKey(vendorId, awayKey(entry, person));

/** What an alert said is no longer so. */
export function forgetKey(person: number, key: string): void {
  getDb().prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(person, key);
  stir(person);
}
const keyTogether = (r: Pick<Row, "asked_with" | "show_id">) => `hold:with:${r.asked_with}:show:${r.show_id}:`;
const both = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const held = (rows: Row[]) => `${rows[0].vendor} is holding ${both(rows.map(keptOf))} for you: ${whereWhen(rows[0].show, rows[0])}.`;
/** One answer to a request for several cards: one alert, with what they hold and what they can't. */
export function tellTogether(yes: readonly number[], no: readonly number[]): void {
  const can = rowsOf("r.id", yes), not = rowsOf("r.id", no), [r] = [...can, ...not];
  if (!r || showPhase(r) === "past") return;
  if (!r.asked_with) return tellHold(r.id, can.length ? "yes" : "no");
  holdAgain(can);
  const names = both(not.map(titled));
  notify(r.person, {
    kind: "hold", href: "/reservations?tab=mine", dedupeKey: keyTogether(r),
    text: can.length ? `${held(can)}${names && ` They can’t hold ${names}.`}` : `${r.vendor} can’t hold ${names} for you: ${whereWhen(r.show, r)}.`,
  });
}
/** The table has another number (./moved): what the alerts about its open holds say of where it is. Nothing else about them changes, also not whether they were read. */
export function boothInAlerts(showVendorId: number): void {
  const ids = (getDb().prepare("SELECT r.id FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.show_vendor_id = ? AND r.status IN ('pending','confirmed')").all(showVendorId) as { id: number }[]).map((x) => x.id);
  for (const r of ids.length ? rowsOf("r.id", ids) : []) for (const key of [keyFor(r), ...(r.asked_with ? [keyTogether(r)] : [])]) {
    const had = alertOf(r.person, key), from = had ? had.text.indexOf(`: ${r.show}`) + 2 : 1;
    if (!had || from < 2) continue;
    const rest = / (?:It is not at the show now|They can’t hold) .*$/.exec(had.text.slice(from))?.[0] ?? "", text = `${had.text.slice(0, from)}${whereWhen(r.show, r)}.${rest}`;
    if (text === had.text) continue;
    getDb().prepare("UPDATE notifications SET text = ? WHERE user_id = ? AND dedupe_key = ?").run(text, r.person, key);
    stir(r.person);
  }
}
/** Something has changed for one card of such an answer, which tells its own story now. The alert about all of them names what still stands. */
function lessTogether(r: { id: number; asked_with: number; show_id: number; person: number }): void {
  const key = r.asked_with ? keyTogether(r) : "", had = key && getDb().prepare("SELECT 1 FROM notifications WHERE user_id = ? AND dedupe_key = ?").get(r.person, key);
  if (!had) return;
  const ids = (getDb().prepare("SELECT id FROM reservations WHERE asked_with = ? AND requester_id = ? AND id <> ? AND status = 'confirmed'").all(r.asked_with, r.person, r.id) as { id: number }[]).map((x) => x.id), left = rowsOf("r.id", ids);
  if (!left.length) return forgetKey(r.person, key);
  getDb().prepare("UPDATE notifications SET text = ? WHERE user_id = ? AND dedupe_key = ?").run(held(left), r.person, key);
  stir(r.person);
}
const hadIt = (r: Row) => `${r.vendor} was holding ${titled(r)} for you at ${r.show}.`, askedIt = (r: Row) => `You asked ${r.vendor} to hold ${titled(r)} at ${r.show}.`;
/** They have a hold on this card again: that an older one on it had ended is no news any more. That one went with its entry, so its words say which card it was. */
export function holdAgain(rows: readonly Pick<Row, "id">[]): void {
  for (const r of rowsOf("r.id", rows.map((x) => x.id))) {
    const own = keyFor(r), old = getDb().prepare("SELECT dedupe_key AS key FROM notifications WHERE user_id = ? AND kind = 'hold' AND dedupe_key > 'hold:' AND dedupe_key < 'hold;' AND instr(dedupe_key, ?) > 0 AND dedupe_key <> ? AND (instr(text, ?) = 1 OR instr(text, ?) = 1)")
      .all(r.person, `:show:${r.show_id}:`, own, hadIt(r), askedIt(r)) as { key: string }[];
    for (const o of old) forgetKey(r.person, o.key);
  }
}
const GONE: ReadonlySet<HoldNews> = new Set(["sold", "traded", "out", "left"]);
function say(r: Row, how: HoldNews): void {
  if (showPhase(r) === "past") return;
  const it = cardOfEntry(r.entry);
  if (it && GONE.has(how)) toldGone(r.person, it.show_id, [it.card]);
  else if (it && how !== "no" && how !== "released") knowsItIsThere(r.person, it.show_id, it.card);
  if (how === "yes" || how === "again" || how === "back") holdAgain([r]);
  lessTogether(r);
  const { text, href } = words(r, how), key = keyFor(r);
  const had = getDb().prepare("SELECT text FROM notifications WHERE user_id = ? AND dedupe_key = ?").get(r.person, key) as { text: string } | undefined;
  if (had?.text === text) return;
  if (had) forgetKey(r.person, key);
  notify(r.person, { kind: "hold", text, href, dedupeKey: key });
}

// ---------------------------------------------------------------- taken out of the case, and back (./hold-back.ts)

type Alert = { text: string; href: string; created_at: string; read_at: string | null };
/** What stood in their alerts: about this hold, and about the whole request it came with. */
export type OldNews = [own: Alert | null, together: Alert | null];
const alertOf = (person: number, key: string) => (getDb().prepare("SELECT text, href, created_at, read_at FROM notifications WHERE user_id = ? AND dedupe_key = ?").get(person, key) as Alert | undefined) ?? null;
export const newsOf = (person: number, r: Pick<Row, "id" | "created_at" | "asked_with" | "show_id">): OldNews => [alertOf(person, keyFor(r)), r.asked_with ? alertOf(person, keyTogether(r)) : null];
/** The hold is there again. They have not read yet that it had ended: then nothing has happened, and their alerts are as before. False: they have. `was`: its number then. */
export function newsAsItWas(reservationId: number, was: number, [own, together]: OldNews): boolean {
  const [r] = rowsOf("r.id", [reservationId]);
  if (!r) return true;
  const key = keyFor({ ...r, id: was }), now = alertOf(r.person, key), put = (key: string, a: Alert, text = a.text) =>
    getDb().prepare("INSERT OR REPLACE INTO notifications (user_id, kind, text, href, dedupe_key, created_at, read_at) VALUES (?, 'hold', ?, ?, ?, ?, ?)").run(r.person, text, a.href, key, a.created_at, a.read_at);
  if (now) forgetKey(r.person, key);
  if (!now || now.read_at !== null) return false;
  if (own) put(keyFor(r), own);
  if (together && r.asked_with && r.status === "confirmed") {
    const ids = (getDb().prepare("SELECT id FROM reservations WHERE asked_with = ? AND requester_id = ? AND status = 'confirmed'").all(r.asked_with, r.person) as { id: number }[]).map((x) => x.id);
    put(keyTogether(r), together, held(rowsOf("r.id", ids)));
  }
  return true;
}
/** The card is in the case again some time later, and nobody holds it. The old alert leads to it. */
export function backToAsk(person: number, r: Pick<Row, "id" | "created_at">, showCardId: number): void {
  const at = getDb().prepare("SELECT s.id, s.slug, s.starts_on, s.ends_on, s.timezone FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.id = ?")
    .get(showCardId) as (Pick<Show, "starts_on" | "ends_on" | "timezone"> & { id: number; slug: string }) | undefined;
  if (!at || showPhase(at) === "past") return;
  const again = "It is back in their case. Ask again.";
  const n = getDb().prepare("UPDATE notifications SET text = replace(replace(text, ?, ?), ?, ?), href = ? WHERE user_id = ? AND dedupe_key = ? AND instr(text, ?) > 0")
    .run(OUT + ENDED, again, OUT + NOBODY, again, `/shows/${at.slug}/cards/${showCardId}`, person, keyFor({ ...r, show_id: at.id }), OUT).changes;
  if (n) stir(person);
}

/** It was answered. */
export function tellHold(reservationId: number, how: HoldNews): void {
  for (const r of rowsOf("r.id", [reservationId])) say(r, how);
}
/** These cards are about to go: everybody with an open hold or question on them, but not whoever got one. Call it before the holds are ended. */
export function tellGone(showCardIds: readonly number[], how: "sold" | "traded" | "released" | "out" | "left", except = 0): void {
  for (const r of rowsOf("r.show_card_id", showCardIds)) if (r.id !== except && (how !== "released" || r.status === "confirmed")) say(r, how);
}
/** There is nothing to say about it any more: they ended it themselves, they have the card, or a deal tells it. */
export function forgetHold(r: Pick<Row, "id" | "asked_with" | "created_at" | "show_id"> & { requester_id: number }): void {
  lessTogether({ ...r, person: r.requester_id });
  forgetKey(r.requester_id, keyFor(r));
}

/** The card stays at home, or comes after all. The hold itself stands. Before and during a show, and only when that changes something. */
export function tellHome(showCardIds: readonly number[], coming: boolean): void {
  for (const r of rowsOf("r.show_card_id", showCardIds)) {
    const phase = showPhase(r), it = titled(r), had = r.status === "confirmed";
    if (phase === "past") continue;
    tellLatest(
      r.person, `hold-home:${rowKey(r)}`,
      coming
        ? `${phase === "live" ? `${it} is at ${r.show} after all.` : `${r.vendor} is bringing ${it} to ${r.show} after all.`}${had ? " It is still held for you." : ""}`
        : `${phase === "live" ? `${r.vendor} has ${it} at home. It is not at ${r.show}.` : `${r.vendor} is leaving ${it} at home, not bringing it to ${r.show}.`} You ${had ? "had it on hold" : "asked them to hold it"}, so message them before you ${phase === "live" ? "walk over" : "make the trip"}.`,
      `/shows/${r.slug}/cards/${r.entry}`,
      { onlyIfTold: coming },
    );
  }
}

/**
 * "Undo" of a sale: whoever had the card on hold, or had asked, has that again, and hears it. Not when they have asked anew since, not for more
 * copies than there are, and not a hold that belongs to a deal which is over. `first`: the one that went with this copy. Run it inside a transaction.
 */
export function holdsBack(showCardIds: readonly number[], first = 0): void {
  const db = getDb(), now = nowIso();
  for (const entry of showCardIds) {
    const rows = db.prepare(
      `SELECT r.id, r.was, r.status, r.outcome, r.asks, r.copies AS n, r.kept, r.requester_id AS person, sv.user_id AS vendor, s.starts_on, s.ends_on, s.timezone, MAX(${shownSql()}, 1) AS copies, sc.lent, sc.held
       FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
       WHERE r.show_card_id = ? AND r.was <> '' AND r.status IN ('completed','declined') AND sc.status IN ('available','reserved')
         AND NOT EXISTS (SELECT 1 FROM reservations o WHERE o.show_card_id = r.show_card_id AND o.requester_id = r.requester_id AND o.status IN ('pending','confirmed'))
         AND NOT EXISTS (SELECT 1 FROM lot_holds h WHERE h.reservation_id = r.id)
         AND NOT EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.reservation_id = r.id AND t.status <> 'accepted')
         AND NOT EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.reservation_id = r.id AND l.status <> 'agreed')
       ORDER BY r.id = ? DESC, r.updated_at DESC, r.was = 'confirmed' DESC, r.id`,
    ).all(entry, first) as (Pick<Show, "starts_on" | "ends_on" | "timezone"> & { id: number; was: "pending" | "confirmed"; status: string; outcome: string; asks: number; n: number; kept: number; person: number; vendor: number; copies: number; lent: number; held: number })[];
    // Kept for fewer because there were fewer: that hold goes on, and can have its own again.
    const less = db.prepare("SELECT id, copies AS n, kept FROM reservations WHERE show_card_id = ? AND status = 'confirmed' AND kept > copies ORDER BY id").all(entry) as { id: number; n: number; kept: number }[];
    const line = rows[0] ?? (less.length ? db.prepare(`SELECT MAX(${shownSql()}, 1) AS copies, sc.lent, sc.held FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND sc.status IN ('available','reserved')`).get(entry) as { copies: number; lent: number; held: number } | undefined : undefined);
    if (!line) continue;
    const several = line.copies > 1 && !line.lent, own = several ? line.copies - line.held : 1, most = Math.min(own, leftHere(entry) - (several ? line.held : 0)), back = new Set<number>();
    let holds = (db.prepare("SELECT COALESCE(SUM(copies), 0) AS n FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").get(entry) as { n: number }).n;
    for (const r of rows) {
      if (showPhase(r) === "past" || back.has(r.person) || closedTo(r.person).has(r.vendor) || closedTo(r.vendor).has(r.person)) continue;
      if (r.was === "confirmed" && holds >= most) continue;
      // As many as were kept for them, if there are as many again.
      const n = r.was === "confirmed" ? Math.min(r.kept || r.n, most - holds) : r.asks;
      if (r.was === "confirmed") holds += n;
      back.add(r.person);
      db.prepare("UPDATE reservations SET status = ?, was = '', outcome = '', copies = ?, updated_at = ? WHERE id = ?").run(r.was, n, now, r.id);
      if (r.was === "confirmed") ringHold(r.person, r.id);
      // Whoever was marked as the buyer was told nothing, so there is nothing to put right.
      if (!r.outcome) tellHold(r.id, "again");
    }
    for (const r of less) {
      const n = Math.min(r.kept - r.n, most - holds);
      if (n < 1) continue;
      holds += n;
      db.prepare("UPDATE reservations SET copies = copies + ? WHERE id = ?").run(n, r.id);
      tellHold(r.id, "yes");
    }
    // Of several copies another may be undone next, and then the others get theirs.
    if (!several) db.prepare("UPDATE reservations SET was = '' WHERE show_card_id = ? AND was <> ''").run(entry);
    if (holds >= own) db.prepare("UPDATE show_cards SET status = 'reserved', updated_at = ? WHERE id = ? AND status = 'available'").run(now, entry);
  }
}

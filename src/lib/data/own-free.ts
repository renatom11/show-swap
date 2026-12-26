// "You have 1 in My cards. Missing: 3", next to a line of a list that is pasted onto the want list. Said too often, somebody goes home without the
// card, so a copy counts only when it is surely that card and surely free: not sold, promised, on hold, reported missing, lent, or in their case
// for others to take: those are told apart, and counted when they say so. Whatever is in doubt is looked for, as it was before.
import { getDb } from "@/lib/db";
import { normalizeText } from "@/lib/db/text";
import { FLAG, codeIn, withoutOne } from "@/lib/search/deck";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { isSetCode } from "@/lib/search/meaning";
import { sameNumber } from "@/lib/pricing/cardtext";
import type { Own } from "@/lib/wants/own";
import { ownCardsLeft } from "./case-desk";
import { IN_LOT } from "./lot-guard";
import { myMissingIds } from "./missing";
import { holdsToday, promisedBy, unavailableCollectionCards } from "./trades";
import { setUnsaid, wantMatcher } from "./want-match";

interface Printed { name: string; set_name: string; card_number: string; variant: string }
const packed = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
/** Every word of the line is on the card, and it is that card: "Mew" is not Mewtwo or "Mew ex", but "Zoro OP01-025" says which one it is by its number. */
function isIt(query: string, card: Printed, text: string): boolean {
  const line = withoutOne(query).replace(FLAG, "").trim(), words = ` ${normalizeText(line)} `, number = normalizeText(card.card_number), code = codeIn(line);
  if (line !== withoutOne(query).trim() && !/foil|etched/i.test(card.variant)) return false;
  // "(M11) 149" on a card that says "Magic 2011": a code that ShowSwap cannot read is believed where the name and the number are right.
  const strange = code && code.number && !isSetCode(code.code.toLowerCase()) && sameNumber(card.card_number, code.number) ? `${code.name} ${code.number}` : "", needles = searchNeedles(strange || line);
  if (!needles?.length || !matchesNeedles(` ${text} `, needles) || (!strange && setUnsaid(line, [[card.name, card.set_name, card.variant, card.card_number].join(" ")]))) return false;
  const numbered = number !== "" && (line.includes("#") || /\D/.test(number)) && (words.includes(` ${number} `) || (packed(number).length > 4 && /[a-z]/.test(number) && packed(line).includes(packed(number))));
  return Boolean(numbered) || normalizeText(card.name.split(" // ")[0]).split(" ").every((w) => words.includes(` ${w} `));
}

const slab = (c: { grader: string; grade: string }): 0 | 1 => (c.grader.trim() || c.grade.trim() ? 1 : 0);
/** Owner only. By the place of each line, the cards in My cards that are it, with how many of each are free. */
export function ownFree(userId: number, lines: readonly string[]): Record<number, Own[]> {
  const cards = ownCardsLeft(userId).filter((c) => c.quantity > 0);
  if (!cards.length) return {};
  // Nobody's: a want never means a card of whoever wants it.
  const find = wantMatcher(cards), found = lines.map((query) => (query.trim() ? find({ user_id: 0, query, form: "any", min_grade: null }) : [])), ids = [...new Set(found.flat().map((c) => c.card_id))];
  if (!ids.length) return {};
  const db = getDb(), json = JSON.stringify(ids);
  const printed = new Map((db.prepare("SELECT c.id, c.name, c.set_name, c.card_number, c.variant FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value").all(json) as (Printed & { id: number })[]).map((c) => [c.id, c]));
  const out = new Set([...unavailableCollectionCards(ids).keys(), ...myMissingIds(userId, ids), ...(db.prepare(
    `SELECT sc.card_id AS id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE sc.status IN ('available','reserved') AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone)
       AND (sc.status = 'reserved' OR sc.held > 0 OR ${IN_LOT} OR EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status IN ('pending','confirmed')))`,
  ).all(json, holdsToday()) as { id: number }[]).map((r) => r.id)]), promised = promisedBy(userId), sale = new Set((db.prepare(
    `SELECT sc.card_id AS id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE sc.status = 'available' AND c.intent <> 'pc' AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone)`,
  ).all(json, holdsToday()) as { id: number }[]).map((r) => r.id));
  return Object.fromEntries(found.flatMap((l, i) => {
    const own = l.flatMap((c): Own[] => {
      const n = c.quantity - (promised.get(c.card_id)?.n ?? 0);
      return n > 0 && !out.has(c.card_id) && isIt(lines[i], printed.get(c.card_id)!, c.text) ? [sale.has(c.card_id) ? [c.card_id, n, slab(c), 1] : [c.card_id, n, slab(c)]] : [];
    });
    return own.length ? [[i, own]] : [];
  }));
}

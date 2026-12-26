// "6 older cards can be read better": what src/lib/db/read-again.ts found among the cards a vendor once typed as lines. The kinds it moved are
// told once; a name, a year or a set changes only with the vendor's yes, and to exactly what they were shown. One row per vendor, gone with the answers.
import { getDb } from "@/lib/db";
import { aboutOf, betterOwn, type Better } from "@/lib/tables/better";
import type { Card } from "@/lib/types";
import { updateCard } from "./cards";
import { NotAllowedError, ValidationError } from "./errors";
import { MARKED_GONE, isHandedOver } from "./handed";
import { assertActive } from "./standing";
import { twinIds } from "./twice";
import { tx } from "./util";

export interface Offer { id: number; was: { name: string; about: string }; is: { name: string; about: string }; /** What a yes sends back. */ key: string }
export interface ReadAgain { moved: string[]; offers: Offer[] }
interface Row { moved: number[]; cards: number[] }

function rowOf(userId: number): Row | null {
  const r = getDb().prepare("SELECT moved, cards FROM read_again WHERE user_id = ?").get(userId) as { moved: string; cards: string } | undefined;
  return r ? { moved: JSON.parse(r.moved) as number[], cards: JSON.parse(r.cards) as number[] } : null;
}
const cardsOf = (userId: number, ids: readonly number[]) =>
  getDb().prepare(`SELECT c.* FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ? AND c.quantity > 0 AND NOT ${MARKED_GONE("c")} ORDER BY c.id`).all(JSON.stringify(ids), userId) as Card[];
const offered = (userId: number, ids: readonly number[]): (Offer & { better: Better })[] => cardsOf(userId, ids).flatMap((c) => {
  const better = betterOwn(c);
  if (!better || isHandedOver(c.id)) return [];
  const is = { name: better.name, about: aboutOf(c, better) };
  return [{ id: c.id, was: { name: c.name, about: aboutOf(c) }, is, key: `${c.id} ${is.name} | ${is.about}`, better }];
});

/** One look for a vendor who has none. */
export function readAgainFor(userId: number): ReadAgain | null {
  const row = rowOf(userId);
  if (!row) return null;
  const moved = cardsOf(userId, row.moved).filter((c) => c.category === "Non-sport").map((c) => c.name), twins = twinIds(userId), offers = offered(userId, row.cards).filter((o) => !twins.has(o.id)).map(({ id, was, is, key }) => ({ id, was, is, key }));
  return moved.length || offers.length ? { moved, offers } : null;
}
/** "yes" to what was on the screen, "no" to all of it, or "seen": the kinds that moved were read. Returns the cards that changed. */
export function answerReadAgain(userId: number, answer: "yes" | "no" | "seen", keys: readonly string[] = []): number[] {
  assertActive(userId);
  return tx(() => {
    const row = rowOf(userId), db = getDb();
    const changed: number[] = [];
    if (!row) return changed;
    if (answer === "yes") {
      for (const o of offered(userId, row.cards)) {
        if (!keys.includes(o.key)) continue;
        try {
          updateCard(userId, o.id, o.better);
          changed.push(o.id);
        } catch (e) {
          // In somebody else's case just now: it stays as it is.
          if (!(e instanceof ValidationError || e instanceof NotAllowedError)) throw e;
        }
      }
    }
    if (answer === "seen" && row.cards.length) db.prepare("UPDATE read_again SET moved = '[]' WHERE user_id = ?").run(userId);
    else db.prepare("DELETE FROM read_again WHERE user_id = ?").run(userId);
    return changed;
  });
}

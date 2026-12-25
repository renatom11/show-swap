// Several copies in one go: "I need 4", four kept, four sold. A hold says how many it is about (reservations.copies), and so does a sale.
//
// Four sold are four rows, each a sold copy as any other (./copies.ts), so that what counts sold cards, by day, by show or by value, has nothing
// to learn. One of them stands for all: the row the buyer's hold is on, and the one that is handed over. The others name it in show_cards.gone_with.
// "Undo" right after the sale takes all of them back. "Available" on one line of the list takes back one.
import { getDb } from "@/lib/db";
import type { ShowCardStatus } from "@/lib/types";
import { holdsBack } from "./hold-news";
import { backOnWant } from "./hold-want";
import { applyShowCardStatus } from "./util";

type Opts = NonNullable<Parameters<typeof applyShowCardStatus>[2]>;
/** `n` copies go in one sale. Returns the entry that stands for all of them. Run it inside a transaction. */
export function sellSeveral(entryId: number, status: "sold" | "traded", n: number, opts: Opts): number {
  const others: number[] = [];
  // The hold is over by now, so nothing here takes it for one of the others'.
  for (let i = 1; i < n; i++) others.push(applyShowCardStatus(entryId, status, { ...opts, exceptReservationId: undefined }));
  const head = applyShowCardStatus(entryId, status, opts), put = getDb().prepare("UPDATE show_cards SET gone_with = ? WHERE id = ?");
  for (const id of others) put.run(head, id);
  return head;
}

/** The sale this entry went in, when it was several copies: the entry that stands for it, and the others. */
export function groupOf(entryId: number): { head: number; others: number[] } | null {
  const db = getDb(), e = db.prepare("SELECT gone_with AS w FROM show_cards WHERE id = ?").get(entryId) as { w: number } | undefined;
  const head = e && (db.prepare("SELECT sc.id AS id, sc.show_vendor_id AS reg, sc.card_id AS card, COALESCE(c.copy_of, 0) AS line FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND sc.status IN ('sold','traded')").get(e.w || entryId) as { id: number; reg: number; card: number; line: number } | undefined);
  if (!head) return null;
  // A number can be given to another row once its own is gone, so it is asked whether they are copies of the same line.
  const others = (db.prepare("SELECT sc.id AS id FROM cards c JOIN show_cards sc ON sc.card_id = c.id WHERE c.copy_of IN (?, ?) AND c.quantity < 1 AND sc.gone_with = ? AND sc.show_vendor_id = ? AND sc.status IN ('sold','traded') ORDER BY sc.id")
    .all(head.card, head.line, head.id, head.reg) as { id: number }[]).map((r) => r.id);
  return others.length && (head.id === entryId || others.includes(entryId)) ? { head: head.id, others } : null;
}
/** How many went in it. */
export const groupSize = (entryId: number): number => 1 + (groupOf(entryId)?.others.length ?? 0);

const BUYER = "show_card_id = ? AND status = 'completed' AND outcome IN ('sold','traded')";
/** Not sold after all. `whole`: all that went in that sale, and else this one. Returns the entry of the line. Run it inside a transaction. */
export function undoSale(entryId: number, status: ShowCardStatus, whole: boolean, opts: Opts): number {
  const g = status === "sold" || status === "traded" ? null : groupOf(entryId), db = getDb();
  if (!g) return applyShowCardStatus(entryId, status, opts);
  if (!whole) {
    // Another one stands for the rest of them.
    let head = g.head;
    if (entryId === head) {
      const [next, ...rest] = g.others, put = db.prepare("UPDATE show_cards SET gone_with = ? WHERE id = ?");
      for (const r of db.prepare(`SELECT id FROM reservations WHERE ${BUYER}`).all(head) as { id: number }[]) db.prepare("UPDATE reservations SET show_card_id = ? WHERE id = ?").run(next, r.id);
      db.prepare("UPDATE handshake_cards SET show_card_id = ?, card_id = (SELECT card_id FROM show_cards WHERE id = ?) WHERE show_card_id = ? AND outcome = 'sold'").run(next, next, head);
      put.run(0, next);
      for (const id of rest) put.run(next, id);
      head = next;
    } else db.prepare("UPDATE show_cards SET gone_with = 0 WHERE id = ?").run(entryId);
    for (const r of db.prepare(`SELECT id FROM reservations WHERE ${BUYER}`).all(head) as { id: number }[]) {
      backOnWant(r.id, 1);
      db.prepare("UPDATE reservations SET copies = MAX(1, copies - 1) WHERE id = ?").run(r.id);
    }
    return applyShowCardStatus(entryId, status, opts);
  }
  const theirs = db.prepare(`SELECT id FROM reservations WHERE ${BUYER} AND was = 'confirmed'`).get(g.head) as { id: number } | undefined;
  // The line itself first, when it was among them: then the others have something to come back to.
  const to = applyShowCardStatus(g.head, status, { ...opts, holdsToo: false });
  for (const id of g.others) applyShowCardStatus(id, "available", { ...opts, holdsToo: false });
  if (opts.holdsToo) holdsBack((db.prepare("SELECT o.id AS id FROM show_cards o JOIN show_cards e ON e.card_id = o.card_id WHERE e.id = ?").all(to) as { id: number }[]).map((r) => r.id), theirs?.id);
  return to;
}

// A vendor's answer about a raw card, put into the note buyers see. Their own words, by their own tap, and out again the same way.
import { asksCondition } from "@/lib/condition-ask";
import { getDb } from "@/lib/db";
import { lineHasPrice } from "@/lib/tables/line";
import type { CaseEntry, Message } from "@/lib/types";
import { getCaseEntry } from "./case";
import { getMyCard, updateCard } from "./cards";
import { NotFoundError, ValidationError } from "./errors";
import { assertActive } from "./standing";

const MAX_NOTE = 2000;
const parts = (notes: string) => notes.split("\n\n");

/** Raw, still to be had, and the vendor's own: a graded card's label has said it, and somebody else's card has no note of theirs. */
const takesNote = (e: CaseEntry | null, userId: number) => e !== null && e.vendor_id === userId && !e.lent && !e.grader && e.status !== "sold" && e.status !== "traded";

/** Of a conversation the vendor reads: the answers that can go into the note (false), or are in it (true). The latest answer, and those that are in. */
export function answersForNote(userId: number, entry: CaseEntry | null, messages: readonly Message[]): Map<number, boolean> {
  const out = new Map<number, boolean>();
  const from = takesNote(entry, userId) ? messages.findIndex((m) => m.sender_id !== userId && asksCondition(m.body)) : -1;
  if (from < 0) return out;
  const said = parts(entry!.notes), mine = messages.slice(from).filter((m) => m.sender_id === userId && m.body.trim());
  for (const m of mine) if (said.includes(m.body.trim())) out.set(m.id, true);
  const last = mine.at(-1);
  if (last && !out.has(last.id) && !lineHasPrice(last.body)) out.set(last.id, false);
  return out;
}

/** Vendor only: their own message goes into the note of the card the conversation is about, or out of it. */
export function putInNote(userId: number, messageId: number, on: boolean): void {
  assertActive(userId);
  const m = getDb().prepare("SELECT m.body AS body, t.show_card_id AS entry FROM messages m JOIN threads t ON t.id = m.thread_id WHERE m.id = ? AND m.sender_id = ? AND t.vendor_id = ?").get(messageId, userId, userId) as { body: string; entry: number | null } | undefined;
  const e = m?.entry ? getCaseEntry(m.entry) : null;
  if (!m || !e || !takesNote(e, userId)) throw new NotFoundError("That card is not one of yours any more, or it is graded");
  const body = m.body.trim(), said = parts(getMyCard(userId, e.id).notes).filter(Boolean);
  if (said.includes(body) === on) return;
  if (on && lineHasPrice(body)) throw new ValidationError("Leave out the price. You agree on it at the table");
  const notes = (on ? [...said, body] : said.filter((p) => p !== body)).join("\n\n");
  if (notes.length > MAX_NOTE) throw new ValidationError(`The note would be too long. It can have ${MAX_NOTE.toLocaleString("en-US")} characters`);
  updateCard(userId, e.id, { notes });
}

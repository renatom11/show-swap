// Ends requests for a second pair of eyes (./eyes) that nobody can answer any more, and tells whoever was counting on one.
// case.ts, util.ts and leaving.ts call into this file, so nothing here may import them back at run time beyond util's helpers.
import { getDb } from "@/lib/db";
import { LOOK_MINUTES } from "@/lib/eyes/items";
import { notify } from "./notifications";
import { chunks, cleanIds, nowIso, placeholders } from "./util";

/**
 * SQL: answer `a` was reported by the vendor whose card it is about, and nobody else has judged it yet. That takes away its words and
 * pictures, which can hurt somebody, but not what the looker ticked: a vendor must not be able to make "the corners are soft" disappear.
 * Once one of the site's owners has taken it down (taken_down, ./reports), all of it is gone.
 */
export const VENDOR_REPORTED = `(a.role = 'looker' AND a.hidden_by = (SELECT q.vendor_id FROM eyes_requests q WHERE q.id = a.request_id)
  AND NOT EXISTS (SELECT 1 FROM taken_down td WHERE td.kind = 'eyes_answer' AND td.target_id = a.id))`;
/** SQL: there is something left of answer `a` to read. */
export const READABLE = `(a.hidden_by IS NULL OR ${VENDOR_REPORTED})`;

export interface EyesRow {
  id: number; show_id: number; show_card_id: number | null; vendor_id: number; asker_id: number; name: string; title: string; items: string; question: string; day: string;
  status: "open" | "answered" | "cancelled" | "declined" | "gone" | "closed" | "hidden"; ended: string; looker_id: number | null; taken_at: string | null; after_it: number;
  passing: number | null; passing_at: string | null; created_at: string; updated_at: string;
}
export type EndedStatus = Exclude<EyesRow["status"], "open" | "answered">;

/** Is somebody on their way to look right now? */
export function isTaken(r: Pick<EyesRow, "looker_id" | "taken_at">, now: string): boolean {
  return r.looker_id !== null && r.taken_at !== null && Date.parse(now) - Date.parse(r.taken_at) < LOOK_MINUTES * 60_000;
}

const WHY: Record<string, string> = {
  sold: "it was sold", traded: "it was traded", home: "it is no longer at the booth", out: "it is no longer in that case",
};
export const eyesHref = (id: number) => `/eyes/${id}`;

/** End one open request. The asker hears why, unless it was their own doing, and so does somebody who is on the way to look. */
export function endEyes(r: EyesRow, status: EndedStatus, ended = "", now = nowIso()): void {
  const db = getDb();
  const done = db.prepare("UPDATE eyes_requests SET status = ?, ended = ?, updated_at = ? WHERE id = ? AND status = 'open'").run(status, ended, now, r.id).changes;
  if (!done) return;
  const vendor = (db.prepare("SELECT name FROM users WHERE id = ?").get(r.vendor_id) as { name: string }).name;
  const said = db.prepare(`SELECT 1 FROM eyes_answers a WHERE a.request_id = ? AND ${READABLE}`).get(r.id) !== undefined;
  const text: Partial<Record<EndedStatus, string>> = {
    gone: `Nobody can look at ${r.title} for you any more: ${WHY[ended] ?? WHY.out}.`,
    declined: `${vendor} would rather not have ${r.title} looked at for somebody else. You can still message them about it.`,
    closed: said
      ? `The doors have closed. Nobody else got to look at ${r.title}, but ${vendor} answered you.`
      : `The doors closed before anybody could look at ${r.title} for you. ${vendor} still has your best answer: message them.`,
    hidden: `Your question about ${r.title} was reported by somebody who read it, so it was taken down.`,
  };
  if (text[status]) notify(r.asker_id, { kind: "eyes", text: text[status], href: eyesHref(r.id), dedupeKey: `eyes:${r.id}:end` });
  if (isTaken(r, now) && status !== "closed" && status !== "hidden") {
    const why = status === "gone" ? WHY[ended] ?? WHY.out : status === "declined" ? "the vendor would rather not" : "they no longer need it";
    notify(r.looker_id!, { kind: "eyes", text: `No need to look at the ${r.name} any more: ${why}. Thank you for offering.`, href: eyesHref(r.id), dedupeKey: `eyes:${r.id}:off` });
  }
}

/** Call it after any change to where these cards are or whether they are to be had, and (`out`) before they are deleted. */
export function settleEyes(showCardIds: readonly number[], out = false): void {
  const db = getDb();
  for (const ids of chunks(cleanIds(showCardIds))) {
    const rows = db
      .prepare(
        `SELECT r.*, sc.status AS card_status, sc.location AS location FROM eyes_requests r JOIN show_cards sc ON sc.id = r.show_card_id
         WHERE r.status = 'open' AND r.show_card_id IN (${placeholders(ids.length)}) ORDER BY r.id`,
      )
      .all(...ids) as (EyesRow & { card_status: string; location: string })[];
    for (const r of rows) {
      const ended = out ? "out" : r.card_status === "sold" || r.card_status === "traded" ? r.card_status : r.location === "off_site" ? "home" : "";
      if (ended) endEyes(r, "gone", ended);
    }
  }
}

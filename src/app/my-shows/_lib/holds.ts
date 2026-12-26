// Server only (imports the data layer).
import { asideOf, getCaseEntry, listForVendor } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { CardHolds } from "./holdWords";

export interface HoldTarget {
  show_card_id: number;
  card_id: number;
  quantity: number;
  /** Put aside by hand. */
  held?: number;
  /** Not 0: this case has some of several copies, and the rest is elsewhere. */
  part?: number;
  away?: number;
}

/**
 * Open reservations on the vendor's case entries, by show card id. Entries nobody has asked for are left out.
 * `elsewhere` counts requests for the same single-copy card in the vendor's other shows: selling it closes those too.
 * (The data layer's openReservationCounts gives the per-entry counts; this adds the holder's name and the other shows.)
 */
export function holdsFor(userId: number, entries: readonly HoldTarget[]): Map<number, CardHolds> {
  const out = new Map<number, CardHolds>();
  const open = listForVendor(userId).filter((r) => r.status === "pending" || r.status === "confirmed");
  if (!open.length && !entries.some((e) => e.held)) return out;
  for (const e of entries) {
    const h: CardHolds = { confirmed: 0, pending: 0, heldFor: "", elsewhere: 0, holders: [], ...(e.quantity > 1 && { copies: e.quantity, aside: e.held ?? 0 }) };
    for (const r of open) {
      if (r.show_card_id === e.show_card_id) {
        if (r.status === "confirmed") {
          h.confirmed++;
          h.heldFor ||= r.requester_name;
          h.holders?.push({ id: r.id, name: r.requester_name, ...(e.quantity > 1 && r.copies > 1 && { n: r.copies }) });
          if (e.quantity > 1) h.kept = (h.kept ?? 0) + r.copies;
        } else {
          h.pending++;
        }
      } else if (r.card_id === e.card_id && (e.away || (e.quantity <= 1 && !e.part))) {
        // What was on hold at a show that is over is promised to nobody.
        if (r.status === "confirmed" && showPhase(r) === "past") continue;
        if (r.status === "confirmed") (h.there ??= []).push({ name: r.requester_name, show: r.show_name });
        else h.elsewhere++;
      }
    }
    if (e.away && h.there) h.away = true;
    if (h.confirmed || h.pending || h.elsewhere || h.there || h.aside) out.set(e.show_card_id, h);
  }
  return out;
}

/** The same, for show card ids sent by the browser. Ids that are not the vendor's simply find no reservations. */
export function holdsForIds(userId: number, showCardIds: readonly number[]): CardHolds[] {
  if (!listForVendor(userId).some((r) => r.status === "pending" || r.status === "confirmed")) return [];
  const targets: HoldTarget[] = [];
  for (const id of showCardIds) {
    const e = getCaseEntry(id);
    if (e) targets.push({ show_card_id: e.show_card_id, card_id: e.id, quantity: e.lent ? 1 : e.quantity, held: asideOf(e.show_card_id), part: e.part, away: e.away });
  }
  return [...holdsFor(userId, targets).values()];
}

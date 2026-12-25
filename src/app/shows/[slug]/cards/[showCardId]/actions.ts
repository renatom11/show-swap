"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { copiesWanted, getCaseEntry, getMyOpenReservation, getShow, isNewTo, once, requestReservation } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { MAX_ETA_LENGTH, MAX_NOTE_LENGTH, TIME_GONE } from "./limits";
import { showIsOver } from "./show-over";

export interface ReserveState {
  error?: string;
  etaError?: string;
  noteError?: string;
  /** What was typed, so a rejected form keeps it. */
  eta?: string;
  note?: string;
  /** Counts successful saves, so the form can tell a new one from the last. */
  saved?: number;
  /** The vendor had a time, and has none now. */
  timeGone?: boolean;
  said?: string;
  at?: string;
}

/** Makes a reservation, or updates the time and note of the one you already have open on this card. */
export async function reserveCard(prev: ReserveState, formData: FormData): Promise<ReserveState> {
  const id = parseId(formData.get("showCardId"));
  const entry = id === null ? null : getCaseEntry(id);
  const show = entry && getShow(entry.show_id);
  if (!entry || !show) return { error: "That card is no longer in a case" };
  const user = await requireUser(`/shows/${show.slug}/cards/${entry.show_card_id}`);

  const eta = formText(formData, "eta");
  const note = formText(formData, "note");
  const typed = { eta, note };
  // Without the question it is as many as their want list says: one, for nearly everybody.
  const said = formText(formData, "copies");
  if (showIsOver(show)) return { ...typed, error: "This show has ended" };
  if (eta.length > MAX_ETA_LENGTH) return { ...typed, etaError: `Keep this under ${MAX_ETA_LENGTH} characters` };
  if (note.length > MAX_NOTE_LENGTH) return { ...typed, noteError: `Keep this under ${MAX_NOTE_LENGTH} characters` };
  let had: boolean, left: boolean, timeGone: boolean;
  const tap = await tapId();
  try {
    // `left`: the vendor has several messages waiting, or takes no words from new people, so what was typed as a note stayed behind.
    ({ had, left, timeGone } = once(user.id, tap, () => {
      const open = getMyOpenReservation(user.id, entry.show_card_id);
      return { had: open !== null, timeGone: Boolean(open?.eta) && !eta, left: requestReservation(user.id, entry.show_card_id, note, eta, false, false, said ? Number(said) : open ? undefined : copiesWanted(user.id, entry.show_card_id)).note !== note };
    }));
  } catch (err) {
    return { ...typed, error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { ...typed, saved: (prev.saved ?? 0) + 1, timeGone, ...(left ? { said: isNewTo(user.id, entry.vendor_id) ? "It went without your note: this table takes no notes from new people." : "It went without your note: the vendor has several messages from you and has not answered yet.", at: "my-hold" } : had ? { said: timeGone ? TIME_GONE : "Saved. The vendor sees the new details." } : { said: "Hold asked, not answered yet.", at: "my-hold" }) };
}

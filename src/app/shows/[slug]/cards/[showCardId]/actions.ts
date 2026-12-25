"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { getCaseEntry, getMyOpenReservation, getShow, requestReservation } from "@/lib/data";
import { MAX_ETA_LENGTH, MAX_NOTE_LENGTH } from "./limits";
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
  if (showIsOver(show)) return { ...typed, error: "This show has ended" };
  if (eta.length > MAX_ETA_LENGTH) return { ...typed, etaError: `Keep this under ${MAX_ETA_LENGTH} characters` };
  if (note.length > MAX_NOTE_LENGTH) return { ...typed, noteError: `Keep this under ${MAX_NOTE_LENGTH} characters` };
  const had = getMyOpenReservation(user.id, entry.show_card_id) !== null;
  let left: boolean;
  try {
    // The vendor has several messages waiting, so what was typed as a note stayed behind.
    left = requestReservation(user.id, entry.show_card_id, note, eta).note !== note;
  } catch (err) {
    return { ...typed, error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { ...typed, saved: (prev.saved ?? 0) + 1, ...(left ? { said: "It went without your note: the vendor has several messages from you and has not answered yet.", at: "my-hold" } : had ? { said: "Saved. The vendor sees the new details." } : { said: "Hold asked, not answered yet.", at: "my-hold" }) };
}

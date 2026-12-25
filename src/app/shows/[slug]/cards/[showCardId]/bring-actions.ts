"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { getCaseEntry, getShow, requestBring, withdrawBring } from "@/lib/data";

export interface BringState { error?: string; saved?: number; said?: string; at?: string }

/** "Bring it, I'll come see it", or a new day and time for one you already asked for. */
export async function bringAction(prev: BringState, form: FormData): Promise<BringState> {
  const id = parseId(form.get("showCardId"));
  const entry = id === null ? null : getCaseEntry(id);
  const show = entry && getShow(entry.show_id);
  if (!entry || !show) return { error: "That card is no longer in a case" };
  const user = await requireUser(`/shows/${show.slug}/cards/${entry.show_card_id}`);
  try {
    if (form.get("op") === "withdraw") withdrawBring(user.id, entry.show_card_id);
    else requestBring(user.id, entry.show_card_id, { day: formText(form, "day"), time: formText(form, "time") });
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { saved: (prev.saved ?? 0) + 1, said: form.get("op") === "withdraw" ? "Taken back. They don’t bring it for you." : "Asked. You hear what they decide.", at: "bring" };
}

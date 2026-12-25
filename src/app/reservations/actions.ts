"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  cancelReservation, completeReservation, confirmReservation, declineAll, declineReservation, getOrCreateThread, getReservation, offerCards,
} from "@/lib/data";
import type { FormState } from "../cards/_lib/options";
import { errorMessage, parseId } from "./_lib/forms";

export interface ActionState {
  error?: string;
  said?: string;
  at?: string;
}
/** What was done, for whoever only hears it. */
const SAID: Record<string, string> = {
  confirm: "Held for them. They hear it now.", decline: "You said no. They hear it now.", cancel: "Hold taken back.", sold: "Marked sold.", traded: "Marked traded.", available: "Back on sale.",
};

/** One form, several buttons: `op` says which was pressed. The data layer checks who may do what. */
export async function updateReservation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/reservations");
  const id = parseId(formData.get("reservationId"));
  if (id === null) return { error: "That hold is not there any more" };
  try {
    switch (formData.get("op")) {
      case "confirm": confirmReservation(user.id, id); break;
      case "decline": declineReservation(user.id, id); break;
      case "cancel": cancelReservation(user.id, id); break;
      case "sold": completeReservation(user.id, id, "sold"); break;
      case "traded": completeReservation(user.id, id, "traded"); break;
      case "available": completeReservation(user.id, id, "available"); break;
      default: return { error: "Choose what to do with this hold" };
    }
    // Whoever took it home can have the card in their collection too, with its passport.
    const done = getReservation(id);
    if (done?.status === "completed") offerCards(done.requester_id, "reservation", id);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  // The card's status shows on the case, search, card and dashboard pages too.
  revalidatePath("/", "layout");
  return { said: SAID[String(formData.get("op"))], at: "hold" };
}

/** "No to all": the requests of one person that this page showed. */
export async function declineAllAction(ids: number[], _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await requireUser("/reservations?tab=requests");
  try {
    declineAll(user.id, Array.isArray(ids) ? ids.map(Number).slice(0, 200) : []);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return {};
}

/** Opens the conversation between the two people in a reservation, about that card. */
export async function openReservationThread(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/reservations");
  const id = parseId(formData.get("reservationId"));
  const r = id === null ? null : getReservation(id);
  if (!r || (r.requester_id !== user.id && r.vendor_id !== user.id)) return { error: "That hold is not there any more" };
  let threadId: number;
  try {
    threadId = getOrCreateThread(r.requester_id, r.vendor_id, { showCardId: r.show_card_id }).id;
  } catch (err) {
    return { error: errorMessage(err) };
  }
  redirect(`/inbox/${threadId}`);
}

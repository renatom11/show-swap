"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  answerTogether, assertBoothFree, cancelReservation, cancelThese, completeReservation, confirmReservation, declineAll, declineReservation, getOrCreateThread, getReservation, getShow, joinUnder, notMyHold, offerCards, once, setStatus, takeBackWaiting, undoHoldSale, updateRegistration, ValidationError,
} from "@/lib/data";
import { isNoBooth } from "@/lib/floormap";
import { tapId } from "@/lib/tap";
import { cleanCopies } from "@/lib/several";
import type { Show } from "@/lib/types";
import type { FormState } from "../cards/_lib/options";
import { notJoined } from "../cards/_lib/server";
import { errorMessage, formText, parseId } from "./_lib/forms";

export interface ActionState {
  error?: string;
  said?: string;
  at?: string;
}
/** What was done, for whoever only hears it. */
const SAID: Record<string, string> = {
  confirm: "Held for them. They hear it now.", decline: "You said no. They hear it now.", cancel: "Hold taken back.", sold: "Marked sold.", traded: "Marked traded.", other: "Marked sold. They hear that it is gone.", available: "Back on sale.",
  undo: "Back on the table, and on hold for them as before.", not_me: "Written down: it wasn’t you.", was_me: "Written down: it was you.",
};

/** Sold, and not to whoever had it on hold. */
function soldToOther(me: number, id: number): void {
  const r = getReservation(id);
  if (!r || r.vendor_id !== me || r.status !== "confirmed") throw new ValidationError("That hold is not there any more");
  setStatus(me, r.show_card_id, "sold", undefined, false, undefined, false, true);
}
/** `n`: how many, where the form asks. */
const ANSWERS: Record<string, (userId: number, id: number, n?: number) => unknown> = {
  confirm: (me, id, n) => confirmReservation(me, id, false, n), decline: (me, id) => declineReservation(me, id), cancel: (me, id) => cancelReservation(me, id),
  sold: (me, id, n) => completeReservation(me, id, "sold", false, n), traded: (me, id, n) => completeReservation(me, id, "traded", false, n), other: (me, id) => soldToOther(me, id), available: (me, id) => completeReservation(me, id, "available"), undo: (me, id) => undoHoldSale(me, id),
  not_me: (me, id) => notMyHold(me, id), was_me: (me, id) => notMyHold(me, id, true),
};

/** One form, several buttons: `op` says which was pressed. The data layer checks who may do what. */
export async function updateReservation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/reservations");
  const id = parseId(formData.get("reservationId"));
  if (id === null) return { error: "That hold is not there any more" };
  const op = String(formData.get("op")), many = formText(formData, "copies"), tap = await tapId();
  if (!Object.hasOwn(ANSWERS, op)) return { error: "Choose what to do with this hold" };
  try {
    once(user.id, tap, () => {
      ANSWERS[op](user.id, id, many ? cleanCopies(many) : undefined);
      // Whoever took it home can have the card in their collection too, with its passport.
      const done = getReservation(id);
      if (done?.status === "completed" && op !== "was_me") offerCards(done.requester_id, "reservation", id);
    });
  } catch (err) {
    return { error: errorMessage(err) };
  }
  // The card's status shows on the case, search, card and dashboard pages too.
  revalidatePath("/", "layout");
  return { said: SAID[op], at: "hold" };
}

/** Their number at a show that is open, said beside the holds they answer. */
export async function sayBoothAction(reg: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/reservations?tab=requests"), booth = formText(form, "booth").trim().slice(0, 20);
  if (isNoBooth(booth)) return { error: "Type the number on your table, like B14" };
  let show: Show | null = null;
  try {
    const { show_id } = updateRegistration(user.id, Number(reg) || 0, {});
    show = getShow(show_id);
    assertBoothFree(user.id, show_id, booth);
    // With a new name when theirs points at another table, as in My case.
    joinUnder(user.id, formText(form, "name").slice(0, 80), () => updateRegistration(user.id, reg, { booth }));
  } catch (err) {
    return notJoined(err, user, show, form);
  }
  revalidatePath("/", "layout");
  return { said: `Saved. Visitors read booth ${booth} now.` };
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

/** "Take it back", at the table they are done with (My walk). */
export async function cancelTheseAction(ids: number[], _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await requireUser("/reservations"), tap = await tapId();
  try {
    once(user.id, tap, () => cancelThese(user.id, Array.isArray(ids) ? ids.map(Number) : []));
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { said: "Taken back. They no longer hold it for you.", at: "stop-title" };
}

/** "Take back all 10", under Holds: what they asked one table for and it has not answered. */
export async function takeBackAllAction(ids: number[], _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await requireUser("/reservations?tab=mine"), tap = await tapId();
  let n: number;
  try {
    n = once(user.id, tap, () => takeBackWaiting(user.id, Array.isArray(ids) ? ids.map(Number) : []));
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return n ? { said: `Taken back: ${n} ${n === 1 ? "card" : "cards"}.` } : { error: "They have been answered in the meantime" };
}

/** One request for several cards: the ticked ones are held, the others of those that stood there get a no. */
export async function answerTogetherAction(ids: number[], _prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/reservations?tab=requests"), tap = await tapId();
  try {
    once(user.id, tap, () => answerTogether(user.id, Array.isArray(ids) ? ids.map(Number).slice(0, 20) : [], form.getAll("hold").map(Number).slice(0, 20),
      Object.fromEntries([...form].flatMap(([k, v]) => (/^copies-\d{1,15}$/.test(k) ? [[k.slice(7), cleanCopies(v)]] : [])))));
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { said: "Answered. They hear it now.", at: "hold" };
}

/** Opens the conversation between the two people in a reservation, about that card. */
export async function openReservationThread(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/reservations");
  const id = parseId(formData.get("reservationId"));
  const r = id === null ? null : getReservation(id);
  if (!r || (r.requester_id !== user.id && r.vendor_id !== user.id)) return { error: "That hold is not there any more" };
  let threadId: number;
  try {
    threadId = getOrCreateThread(r.requester_id, r.vendor_id, { showCardId: r.show_card_id, wordless: r.vendor_id === user.id }).id;
  } catch (err) {
    return { error: errorMessage(err) };
  }
  redirect(`/inbox/${threadId}`);
}

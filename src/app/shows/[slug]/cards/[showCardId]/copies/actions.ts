"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { addManyToWalk, addToWalk, copiesWanted, getCaseEntry, getMyOpenReservation, getShow, goNext, requestReservation, once } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { showIsOver } from "../show-over";

const GONE = "That card is no longer in a case";

/** One tap. A second one, or a hold asked for before, leaves the words and the time of the first alone. */
export async function holdCopyAction(showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _prev; void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const entry = getCaseEntry(toId(showCardId) ?? 0), show = entry && getShow(entry.show_id);
  if (!entry || !show) return { error: GONE };
  if (showIsOver(show)) return { error: "This show has ended" };
  try {
    once(user.id, await tapId(), () => { if (!getMyOpenReservation(user.id, entry.show_card_id)) requestReservation(user.id, entry.show_card_id, "", "", false, false, copiesWanted(user.id, entry.show_card_id)); });
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  return { said: "Hold asked, not answered yet." };
}

/** Puts the copy on their walk, as the next stop, and opens the walk. */
export async function goBackAction(showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _prev; void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const entry = getCaseEntry(toId(showCardId) ?? 0), show = entry && getShow(entry.show_id);
  if (!entry || !show) return { error: GONE };
  try {
    addToWalk(user.id, entry.show_card_id);
    goNext(user.id, show.id, entry.show_vendor_id);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  redirect(`/shows/${show.slug}/walk`);
}

/** The copies still to look at, on the walk they have already. */
export async function restToWalkAction(showId: number, showCardIds: number[], _prev: FormState, _form: FormData): Promise<FormState> {
  void _prev; void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    const { added, full } = addManyToWalk(user.id, show.id, Array.isArray(showCardIds) ? showCardIds.slice(0, 100) : []);
    revalidatePath(`/shows/${show.slug}`, "layout");
    return full ? { error: added ? "Your walk is full: not all of them fitted." : "Your walk is full. Take a card off to make room." } : { message: "On your walk." };
  } catch (e) {
    return { error: failure(e).message };
  }
}

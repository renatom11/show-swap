"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import {
  addToWalk, dismissGone, finishStop, getCaseEntry, getShow, goFirst, once, rememberWalk, removeFromWalk, reopenStop, restartWalk, setWalkHere, skipStop,
} from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData, act: (userId: number) => void, heard: FormState = {}): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    once(user.id, await tapId(), () => { act(user.id); });
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  return heard;
}

/** "Done here", "Skip for now" and "Put back", for one booth of the walk. */
export async function walkStopAction(showId: number, showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const act = { done: finishStop, skip: skipStop, reopen: reopenStop }[str(form.get("op"), 10)];
  if (!act) return { error: "Choose what to do with this booth" };
  // The page says what the next stop is.
  return run(showId, form, (userId) => void act(userId, showId, toId(showVendorId) ?? 0), act === reopenStop ? { said: "Back on your walk." } : { at: "stop-title" });
}

/** "Go here first", and with null "Back to the shortest way". */
export async function walkOrderAction(showId: number, stop: number | null, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => goFirst(userId, showId, stop === null ? null : toId(stop) ?? 0), { said: stop === null ? "Back to the shortest way." : "You go there first now.", at: "order-title" });
}

/** "I'm here": a booth, or nothing for the entrance. `turn`: said at the top of the page, about the table where it is their turn. */
export async function walkHereAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => void setWalkHere(userId, showId, str(form.get("booth"), 40)), { at: form.get("turn") === "1" ? "stop-title" : "you-are" });
}

export async function restartWalkAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => restartWalk(userId, showId), { said: "Your walk starts again.", at: "stop-title" });
}

export async function dismissGoneAction(showId: number, showCardIds: number[], _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => dismissGone(userId, showId, Array.isArray(showCardIds) ? showCardIds.slice(0, 1000) : []), { said: "Put away." });
}

/** Called by the page itself once it is on screen, so a card that sells later can be named. Changes nothing anyone sees. */
export async function rememberWalkAction(showId: number): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !getShow(toId(showId) ?? 0)) return;
  rememberWalk(user.id, showId);
}

/** Add a card to the walk, or take it off. */
export async function saveToWalkAction(showCardId: number, on: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  const id = toId(showCardId) ?? 0;
  const card = getCaseEntry(id), showId = card?.show_id;
  if (!showId) return { error: "That card is no longer in a case" };
  return run(showId, form, (userId) => (on === true ? addToWalk(userId, id) : removeFromWalk(userId, id)), { said: `${on === true ? "On" : "Off"} your walk: ${card.name}.` });
}

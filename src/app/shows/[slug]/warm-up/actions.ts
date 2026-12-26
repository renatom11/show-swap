"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dropKept, keepRound } from "@/app/_lib/taste";
import { getCurrentUser } from "@/lib/auth";
import { WANT_FORMS, addManyToWalk, checkRound, createWant, forgetAnswer, forgetTaste, getShow, saveRound, type AnswerRef, once } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { LONGEST } from "@/lib/taste";
import { oneOf, toId, toIds, type ActionResult, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure } from "../../../cards/_lib/server";

function cleanRefs(value: unknown): AnswerRef[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, LONGEST).flatMap((v) => {
    const id = toId((v as AnswerRef | null)?.id);
    return id ? [{ id, liked: (v as AnswerRef).liked === true }] : [];
  });
}

/** The end of a round. Signed in it goes into the account, otherwise into a cookie on the person's own device. */
export async function finishWarmUpAction(showId: number, answers: AnswerRef[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = toId(showId) ?? 0;
  try {
    const refs = cleanRefs(answers);
    if (user) saveRound(user.id, id, refs);
    else await keepRound(id, checkRound(id, refs));
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "" };
}

/** A suggested want, accepted with one tap. An ordinary want from then on: any show, alerts and all. */
export async function acceptWantAction(query: string, form: string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    once(user.id, await tapId(), () => { createWant(user.id, { query: String(query).slice(0, 200), form: oneOf(form, WANT_FORMS) }); });
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  return { message: "On your want list. You get an alert when another one turns up." };
}

/** The booths of the result, on the person's walk. */
export async function walkTheseAction(showId: number, showCardIds: number[]): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  let full: boolean;
  try {
    full = addManyToWalk(user.id, show.id, toIds(Array.isArray(showCardIds) ? showCardIds : [], 50)).full;
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  return full ? { error: "Your walk is full, so not all of them fitted. Take some off to make room." } : {};
}

/** Take back one answer, or with no card all of them. `showId`: then to the first question at that show, which says that it is done. */
export async function forgetTasteAction(showCardId: number | null, showId?: number): Promise<FormState> {
  const user = await getCurrentUser();
  const one = showCardId === null ? null : toId(showCardId) ?? 0;
  if (user) {
    if (one === null) forgetTaste(user.id);
    else forgetAnswer(user.id, one);
  }
  // Also when signed in: "erase" means nothing is left on this phone either.
  await dropKept(one ?? undefined);
  revalidatePath("/", "layout");
  const show = one === null && getShow(toId(showId) ?? 0);
  if (show) redirect(`/shows/${show.slug}/warm-up?erased=1#top`);
  return {};
}

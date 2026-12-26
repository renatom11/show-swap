"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { answerBinders, closeBinders, getShow, hideSaleCards, joinBinders, openBinders, showSaleCards, swapPick, weSwapped } from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData, act: (userId: number, showId: number) => { ok: boolean; message?: string } | void, clean = false): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  let out: FormState = {};
  try {
    const r = act(user.id, show.id);
    if (r && !r.ok) out = { error: r.message };
  } catch (e) {
    out = { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  // The used code goes from the address.
  if (clean && !out.error) redirect(`/shows/${show.slug}/binders`);
  return out;
}

export async function openAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, openBinders, true);
}
/** `code`: from a scanned link. Without it, what was typed. */
export async function joinAction(showId: number, code: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me, show) => joinBinders(me, show, String(code || str(form.get("code"), 40))), true);
}
export async function answerAction(showId: number, id: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => answerBinders(me, toId(id) ?? 0));
}
export async function pickAction(showId: number, id: number, cardId: number, on: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => swapPick(me, toId(id) ?? 0, toId(cardId) ?? 0, on === true));
}
export async function swappedAction(showId: number, id: number, rev: number, yes: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => weSwapped(me, toId(id) ?? 0, Number(rev), yes === true));
}
export async function closeAction(showId: number, id: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => closeBinders(me, toId(id) ?? 0));
}
/** Their own cards that are for sale only: shown to the other one, or not after all. `cards`: those on the screen. */
export async function showSaleAction(showId: number, id: number, cards: number[], _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => showSaleCards(me, toId(id) ?? 0, Array.isArray(cards) ? cards.slice(0, 50).map((c) => toId(c) ?? 0) : []));
}
export async function hideSaleAction(showId: number, id: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (me) => hideSaleCards(me, toId(id) ?? 0));
}

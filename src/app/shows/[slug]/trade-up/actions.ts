"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getShow, keepTradeUp, refusedTradeUp, startTradeUp, stopTradeUp, tradedUp } from "@/lib/data";
import { toId, toIds, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData, act: (userId: number) => FormState | void): Promise<FormState & { slug?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  let out: FormState | void;
  try {
    out = act(user.id);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/shows/${show.slug}/trade-up`);
  return { ...out, slug: show.slug };
}
const only = ({ error, message }: FormState): FormState => ({ ...(error && { error }), ...(message && { message }) });

export async function startAction(showId: number, dream: number, _prev: FormState, form: FormData): Promise<FormState> {
  const have = toIds(form.getAll("have"));
  const { slug, ...out } = await run(showId, form, (userId) => startTradeUp(userId, showId, { dream: toId(dream) ?? 0, have }));
  // With nothing ticked the form would go back to what was ticked at first.
  if (out.error || !slug) return { ...out, values: { have: have.join() } };
  redirect(`/shows/${slug}/trade-up`);
}
export async function tradedAction(showId: number, showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return only(await run(showId, form, (userId) => ({ message: tradedUp(userId, showId, toId(showCardId) ?? 0).say })));
}
export async function refusedAction(showId: number, showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return only(await run(showId, form, (userId) => refusedTradeUp(userId, showId, toId(showCardId) ?? 0)));
}
export async function keepAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return only(await run(showId, form, (userId) => keepTradeUp(userId, showId)));
}
export async function stopAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const { slug, ...out } = await run(showId, form, (userId) => stopTradeUp(userId, showId));
  if (out.error || !slug) return out;
  redirect(`/shows/${slug}/trade-up`);
}

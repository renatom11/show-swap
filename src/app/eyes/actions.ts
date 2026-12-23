"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/app/cards/_lib/options";
import { toId } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { askEyes, cancelEyes, passEyes, reportEyes, setCardEyes, setCaseEyes, setLooker, takeEyes, thankEyes } from "@/lib/data";

/** Signs in, does it, and turns what went wrong into a message. The data layer checks who may do what. */
async function run(work: (userId: number) => void, form?: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: form && typedValues(form) };
  let out: FormState = {};
  try {
    work(user.id);
  } catch (e) {
    out = { error: failure(e).message, values: form && typedValues(form) };
  }
  // Also after a refusal: the page then shows what changed.
  revalidatePath("/", "layout");
  return out;
}

export async function askEyesAction(showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  let id = 0;
  const out = await run((me) => {
    id = askEyes(me, toId(showCardId) ?? 0, { items: form.getAll("item").map((i) => str(i as FormDataEntryValue, 20)), question: str(form.get("question"), 500) });
  }, form);
  if (id) redirect(`/eyes/${id}`);
  return out;
}
export async function cancelEyesAction(id: number): Promise<FormState> {
  return run((me) => cancelEyes(me, toId(id) ?? 0));
}
export async function thankEyesAction(answerId: number): Promise<FormState> {
  return run((me) => thankEyes(me, toId(answerId) ?? 0));
}
/** An answer, or the question itself (answerId null). */
export async function reportEyesAction(id: number, answerId: number | null): Promise<FormState> {
  return run((me) => reportEyes(me, toId(id) ?? 0, answerId === null ? null : toId(answerId) ?? 0));
}

/** "I'll look at a card for someone if I'm passing", on the walk. */
export async function lookerAction(showId: number, on: boolean): Promise<FormState> {
  return run((me) => setLooker(me, toId(showId) ?? 0, on === true));
}
/** The offer on the walk: take a look, or not this time. */
export async function offerAction(id: number, _prev: FormState, form: FormData): Promise<FormState> {
  const yes = str(form.get("op"), 10) === "yes";
  const out = await run((me) => (yes ? takeEyes : passEyes)(me, toId(id) ?? 0));
  if (yes && !out.error) redirect(`/eyes/${toId(id)}`);
  return out;
}
/** "I can't after all", from the page with the form: back to the walk. */
export async function giveBackAction(id: number, walk: string): Promise<FormState> {
  const out = await run((me) => passEyes(me, toId(id) ?? 0));
  if (!out.error) redirect(/^[a-z0-9-]+$/.test(walk) ? `/shows/${walk}/walk` : "/eyes");
  return out;
}

export async function cardEyesAction(showCardId: number, on: boolean): Promise<FormState> {
  return run((me) => setCardEyes(me, toId(showCardId) ?? 0, on === true));
}
export async function caseEyesAction(showId: number, on: boolean): Promise<FormState> {
  return run((me) => setCaseEyes(me, toId(showId) ?? 0, on === true));
}

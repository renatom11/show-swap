"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ValidationError, askLent, dropLent, getShow, gotLent, lendCards, lentThread, offerLent, openLent, returnLent } from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../../cards/_lib/server";

export type LentStep = "offer" | "open" | "got" | "yes" | "drop" | "ask" | "back" | "not" | "write";
const idsIn = (form: FormData) => form.getAll("card").slice(0, 200).flatMap((v) => toId(Number(v)) ?? []);

/** Every tap of both people about a card in somebody else's case. Who may do what is asked in src/lib/data/lent.ts. `ref`: an offer or a record; `v`: what was on the screen. */
export async function lentAction(step: LentStep, showId: number, ref: number, v: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0), id = toId(Number(ref)) ?? 0;
  let thread = 0;
  try {
    if (!show) throw new ValidationError("That show is no longer listed");
    if (step === "offer") offerLent(user.id, show.id, idsIn(form));
    else if (step === "open") openLent(user.id, show.id, str(form.get("code"), 40));
    else if (step === "got") gotLent(user.id, id, idsIn(form));
    else if (step === "yes") lendCards(user.id, id, Number(v));
    else if (step === "drop") dropLent(user.id, id);
    else if (step === "ask") askLent(user.id, id);
    else if (step === "back" || step === "not") returnLent(user.id, id, step === "back");
    else if (step === "write") thread = lentThread(user.id, id);
  } catch (e) {
    return { error: failure(e).message };
  }
  if (thread) redirect(`/inbox/${thread}`);
  const base = `/shows/${show!.slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`/my-shows/${show!.slug}`);
  if (step === "offer" || step === "open" || step === "yes") redirect(`${base}/lent`);
  return {};
}

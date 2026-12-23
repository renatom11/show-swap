"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { answerAhead, buyingIdeas, getShow, myBuying, saveBuying, setBuyingFull } from "@/lib/data";
import type { Show } from "@/lib/types";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData, act: (userId: number, show: Show) => string | void): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  let message: string | void;
  try {
    message = act(user.id, show);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/my-shows/${show.slug}`, "layout");
  revalidatePath(`/shows/${show.slug}`, "layout");
  return message ? { message } : {};
}
export async function saveBuyingAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => {
    saveBuying(userId, {
      counts: form.get("counts") !== null,
      says: { kinds: form.getAll("kind"), names: str(form.get("names"), 400).split(/[,;\n]/), form: str(form.get("form"), 10), when: str(form.get("when"), 10), bulk: form.get("bulk") !== null, sealed: form.get("sealed") !== null, line: str(form.get("line"), 400) },
    });
    return "Saved. It stands on your page, and stays for your next show.";
  });
}
/** "I buy these": one of the suggestions, added to what they say already. */
export async function buyingIdeaAction(showId: number, key: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId, show) => {
    const { says, counts } = myBuying(userId, show), idea = buyingIdeas(userId, show.id, says).find((i) => i.key === key);
    if (idea) saveBuying(userId, { counts, says: { ...says, ...idea.says, kinds: [...says.kinds, ...(idea.says.kinds ?? [])], names: [...says.names, ...(idea.says.names ?? [])] } });
  });
}
export async function buyingFullAction(showId: number, full: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId, show) => setBuyingFull(userId, show, full === true));
}
export async function answerAheadAction(showId: number, askId: number, yes: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(showId, form, (userId) => answerAhead(userId, toId(askId) ?? 0, yes === true));
}

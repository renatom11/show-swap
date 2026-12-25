"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ValidationError, answerHelp, getShow, joinHelp, openHelp, stopHelp } from "@/lib/data";
import type { HelpReply } from "@/lib/helping/words";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../../cards/_lib/server";

/** What the vendor taps ("code", "answer"), and the yes and the stop of a helper. What a helper taps about cards goes to ../live. `ref`: a code for "join", else a number. */
export async function helpAction(what: "code" | "join" | "stop" | "answer", showId: number, ref: number | string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0), id = toId(Number(ref)) ?? 0;
  try {
    if (!show) throw new ValidationError("That show is no longer listed");
    if (what === "code") openHelp(user.id, show.id);
    else if (what === "join") joinHelp(user.id, show.id, String(ref));
    else if (what === "stop") stopHelp(user.id, id);
    else if (what === "answer") answerHelp(user.id, id, str(form.get("reply"), 10) as HelpReply | "");
  } catch (e) {
    return { error: failure(e).message };
  }
  const base = `/shows/${show!.slug}`;
  revalidatePath(base, "layout");
  revalidatePath(`/my-shows/${show!.slug}`);
  if (what === "code") redirect(`${base}/help?mine=1`);
  if (what === "join") redirect(`${base}/help?table=1`);
  return {};
}

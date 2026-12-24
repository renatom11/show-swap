"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import type { AlongReply } from "@/lib/along/words";
import { ValidationError, answerAlong, carryAlong, closeAlong, getShow, quitAlong, sendAlong, takeBackAlong } from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

/**
 * Everything on the page of both, and the form on the want list. `ref`: a list for "back" and "quit", a card for "answer" and "close", the
 * code of a link for "carry".
 */
export async function alongAction(what: "send" | "back" | "answer" | "close" | "carry" | "quit", showId: number, ref: number | string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(what === "send" ? Number(form.get("show")) : showId) ?? 0), id = toId(Number(ref)) ?? 0;
  try {
    if (!show) throw new ValidationError("That show is no longer listed");
    if (what === "send") sendAlong(user.id, show.id, form.getAll("want").slice(0, 200).flatMap((v) => toId(Number(v)) ?? []));
    else if (what === "back") takeBackAlong(user.id, id);
    else if (what === "answer") answerAlong(user.id, id, str(form.get("reply"), 10) as AlongReply | "");
    else if (what === "close") closeAlong(user.id, id, form.get("op") === "off");
    else if (what === "carry") carryAlong(user.id, show.id, String(ref));
    else if (what === "quit") quitAlong(user.id, id);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath(`/shows/${show!.slug}`, "layout");
  revalidatePath("/wants");
  if (what === "send" || what === "carry") redirect(`/shows/${show!.slug}/along`);
  return {};
}

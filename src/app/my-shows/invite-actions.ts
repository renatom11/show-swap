"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { acceptInvite, declineInvite, getShow, joinUnder, setInvites } from "@/lib/data";
import { toId, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, notJoined, str } from "../cards/_lib/server";

async function answer(showId: number, yes: boolean, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed." };
  try {
    if (yes) joinUnder(user.id, str(form.get("name"), 80), () => acceptInvite(user.id, show));
    else declineInvite(user.id, show.id);
  } catch (e) {
    return yes ? notJoined(e, user, show, form) : { error: failure(e).message };
  }
  revalidatePath("/my-shows", "layout");
  if (yes) revalidatePath("/shows", "layout");
  redirect(`/my-shows/${show.slug}?${yes ? "joined" : "declined"}=1`);
}

export async function acceptInviteAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return answer(showId, true, form);
}
export async function declineInviteAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return answer(showId, false, form);
}

export async function setInvitesAction(on: boolean, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  setInvites(user.id, on === true);
  revalidatePath("/account");
  revalidatePath("/my-shows", "layout");
  return {};
}

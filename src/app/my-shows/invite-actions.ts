"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { acceptInvite, declineInvite, getShow, setInvites } from "@/lib/data";
import { toId, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure } from "../cards/_lib/server";

async function answer(showId: number, yes: boolean): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed." };
  try {
    if (yes) acceptInvite(user.id, show);
    else declineInvite(user.id, show.id);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/my-shows", "layout");
  if (yes) revalidatePath("/shows", "layout");
  redirect(`/my-shows/${show.slug}?${yes ? "joined" : "declined"}=1`);
}

export async function acceptInviteAction(showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  return answer(showId, true);
}
export async function declineInviteAction(showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  return answer(showId, false);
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

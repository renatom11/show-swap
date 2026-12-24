"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getShow, inviteVendor } from "@/lib/data";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";

export async function inviteAction(showId: number, kind: string, showVendorId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed." };
  try {
    inviteVendor(user.id, show.id, String(kind), toId(showVendorId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  // The vendor moves to the list of people who were invited.
  revalidatePath(`/shows/${show.slug}/edit/missing`);
  return {};
}

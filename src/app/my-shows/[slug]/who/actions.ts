"use server";

import { revalidatePath } from "next/cache";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { getShow, sayTheyCame } from "@/lib/data";

/** "They came: say thank you", or the same taken back. The data layer checks whose table it is. */
export async function theyCameAction(showId: number, id: number, came: boolean, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    sayTheyCame(user.id, toId(id) ?? 0, came === true);
  } catch (e) {
    return { error: failure(e).message };
  }
  const show = getShow(toId(showId) ?? 0);
  if (show) revalidatePath(`/my-shows/${show.slug}`, "layout");
  return {};
}

"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { planShow } from "@/lib/data";
import { toId, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure } from "../cards/_lib/server";

/** "I'm going" and "Too far" share a form: `plan` says which was pressed, and "" takes it back. */
export async function planShowAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const plan = form.get("plan");
  try {
    planShow(user.id, toId(showId) ?? 0, plan === "going" || plan === "far" ? plan : null);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/shows");
  return {};
}

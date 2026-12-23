"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { tellMe } from "@/lib/data";
import { toId, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure } from "../cards/_lib/server";

/** "Tell me if one turns up" on an empty search. */
export async function tellMeAction(q: string, showId: number | null, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    tellMe(user.id, String(q ?? "").slice(0, 200), showId === null ? null : (toId(showId) ?? 0));
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/wants");
  revalidatePath("/search");
  revalidatePath("/shows", "layout");
  return {};
}

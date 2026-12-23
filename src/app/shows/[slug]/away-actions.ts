"use server";
// What somebody can do at a table nobody is at (src/lib/data/away.ts).

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { answerAway, atEmptyTable, getShow, goNext, remindWhenBack } from "@/lib/data";
import { toId, type FormState } from "../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../cards/_lib/server";

/** `op`: remind, forget, wait, later, here, or first (this booth comes next on the walk). */
export async function awayAction(showId: number, showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  const at = toId(showVendorId) ?? 0;
  try {
    switch (str(form.get("op"), 10)) {
      case "remind": remindWhenBack(user.id, show.id, at, true); break;
      case "forget": remindWhenBack(user.id, show.id, at, false); break;
      case "wait": answerAway(user.id, show.id, at, "wait"); break;
      case "later": answerAway(user.id, show.id, at, "later"); break;
      case "here": atEmptyTable(user.id, show.id, at); break;
      case "first": goNext(user.id, show.id, at); break;
      default: return { error: "Choose what to do" };
    }
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  revalidatePath("/my-shows", "layout");
  return {};
}

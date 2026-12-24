"use server";

import { revalidatePath } from "next/cache";
import { plural } from "@/components/format";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { toId, toIds, type FormState } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { addFound, getShow } from "@/lib/data";

/** The numbers they found at the show, out of the box and into My cards. */
export async function addFoundAction(showId: number, setIds: number[]): Promise<FormState> {
  const user = await getCurrentUser(), show = getShow(toId(showId) ?? 0);
  if (!user) return { error: SIGNED_OUT.message };
  if (!show) return { error: "That show is no longer listed" };
  try {
    const n = addFound(user.id, show, toIds(Array.isArray(setIds) ? setIds : []));
    revalidatePath("/", "layout");
    return { message: n ? `${plural(n, "card")} added to My cards.` : "They are in My cards already." };
  } catch (e) {
    return { error: failure(e).message };
  }
}

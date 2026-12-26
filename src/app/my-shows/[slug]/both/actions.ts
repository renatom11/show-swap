"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { ValidationError, decideWhere, undecided } from "@/lib/data";
import { sameOf } from "@/lib/same-day";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";

/** "Decide": this case or the other one. `cardId` 0: all that are undecided between the two, read here again. */
export async function decideAction(showId: number, otherId: number, cardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    const show = toId(showId) ?? 0, other = toId(otherId) ?? 0, one = toId(cardId), answer = sameOf(form);
    if (!answer) throw new ValidationError("Say where they will be");
    decideWhere(user.id, show, other, one ? [one] : undecided(user.id, show).find((u) => u.show_id === other)?.cards ?? [], answer);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
  return { said: "Saved" };
}

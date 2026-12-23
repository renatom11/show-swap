"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { beenBefore, getShow, setDealerDoors } from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

/** Nothing on the page is drawn again: it has the rest of the round already. */
export async function beenAction(showId: number, ticks: { id: number; been: boolean }[]): Promise<{ been?: number[]; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    return { been: beenBefore(user.id, toId(showId) ?? 0, (Array.isArray(ticks) ? ticks : []).flatMap((t) => { const id = toId(t?.id); return id ? [{ id, been: t.been === true }] : []; })) };
  } catch (e) {
    return { error: failure(e).message };
  }
}
export async function dealerDoorsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    const { welcome } = setDealerDoors(user.id, show.id, { welcome: str(form.get("welcome"), 5), line: str(form.get("line"), 200) });
    revalidatePath(`/my-shows/${show.slug}/before`);
    return { message: welcome === "yes" ? "Saved. Dealers at this show see that they are welcome." : welcome === "no" ? "Saved. You are on nobody’s round before the doors." : "Saved." };
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
}

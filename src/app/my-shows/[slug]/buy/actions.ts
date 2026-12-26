"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sameOf } from "@/lib/same-day";
import { ValidationError, bringToNext, getShow, saying, walkToBuy } from "@/lib/data";
import { refreshPricesLater } from "../../../_lib/prices";
import { toId, toIds, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, refused } from "../../../cards/_lib/server";

/** Put cards from this room on the walk, to buy for a later show. */
export async function walkToBuyAction(roomId: number, nextId: number, showCardIds: number[]): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let out: FormState = {};
  try {
    const { added, full } = walkToBuy(user.id, toId(roomId) ?? 0, toId(nextId) ?? 0, toIds(Array.isArray(showCardIds) ? showCardIds : []));
    if (full) out = { error: `Your walk is full. ${added} of these are on it; take some cards off to add the rest.` };
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
  return out;
}

/** "Bring it": one of the vendor's own cards goes into the next show's case. It leaves the list, so the page says what happened. */
export async function bringNextAction(roomId: number, nextId: number, cardId: number, page: "buy" | "recap", _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    const room = getShow(toId(roomId) ?? 0), next = getShow(toId(nextId) ?? 0);
    if (!room || !next) throw new ValidationError("That show is no longer listed");
    const id = toId(cardId) ?? 0;
    if (sameOf(form)?.do === "there") return { message: "It stays at your other show." };
    const { told } = saying(sameOf(form), () => bringToNext(user.id, next.id, id));
    target = `/my-shows/${room.slug}/${page === "recap" ? "recap" : "buy"}?for=${next.slug}&brought=${id}&told=${told}`;
    refreshPricesLater([id]);
  } catch (e) {
    return refused(e);
  }
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
  redirect(target);
}

"use server";

import { saying } from "@/lib/data";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sameOf } from "@/lib/same-day";
import { tapId } from "@/lib/tap";
import {
  LOCATIONS, ValidationError, createList, once, deleteList, getList, getShow, removeCardsFromList, renameList,
} from "@/lib/data";
import { plural } from "@/components/format";
import { addUnlessMissing, noticeParam } from "../../_lib/missing";
import { refreshPricesLater } from "../../_lib/prices";
import { oneOf, toId, toIds, type ActionResult, type FormState } from "../_lib/options";
import { SIGNED_OUT, failure, refused, str, typedValues } from "../_lib/server";

export async function createListAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let id: number;
  try {
    id = once(user.id, await tapId(), () => createList(user.id, str(form.get("name"), 80)).id);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath("/cards", "layout");
  redirect(`/cards/lists/${id}`);
}

export async function renameListAction(listId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  try {
    renameList(user.id, toId(listId) ?? 0, str(form.get("name"), 80));
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath("/cards", "layout");
  return { message: "List renamed." };
}

export async function deleteListAction(listId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    deleteList(user.id, toId(listId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/cards", "layout");
  redirect("/cards/lists?deleted=1");
}

export async function removeFromListAction(listId: number, cardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    n = removeCardsFromList(user.id, toId(listId) ?? 0, toIds(cardIds ?? []));
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/cards", "layout");
  return { ok: true, message: `Took ${plural(n, "card")} off the list. ${n === 1 ? "It is" : "They are"} still in your collection.` };
}

/** "Use this list at a show": every card on the list goes into the case for that show. */
export async function applyListAtShowAction(listId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const showId = toId(form.get("show"));
    const location = oneOf(form.get("location"), LOCATIONS);
    if (!showId || !location) throw new ValidationError("Pick a show and where the cards will be");
    const show = getShow(showId);
    if (!show) throw new ValidationError("That show is no longer listed");
    const ids = getList(user.id, toId(listId) ?? 0).cards.map((c) => c.id);
    const r = saying(sameOf(form), () => addUnlessMissing(user.id, showId, ids, location));
    refreshPricesLater(ids);
    target = `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}`;
  } catch (e) {
    return { ...refused(e), values: typedValues(form) };
  }
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
  redirect(target);
}

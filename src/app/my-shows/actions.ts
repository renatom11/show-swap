"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  LOCATIONS, SHOW_CARD_STATUSES, ValidationError, addCardsToCase, applyListToCase, bulkUpdateCase, getRegistration, getShow,
  leaveShow, registerForShow, removeFromCase, setLocation, setStatus, updateRegistration,
} from "@/lib/data";
import { plural } from "@/components/format";
import { oneOf, toId, toIds, type ActionResult, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../cards/_lib/server";

function refresh() {
  revalidatePath("/my-shows", "layout");
  // The public case and search pages show the same rows.
  revalidatePath("/shows", "layout");
}

export async function joinShowAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let slug: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    if (!show) throw new ValidationError("That show is no longer listed");
    if (getRegistration(user.id, show.id)) throw new ValidationError("You are already signed up for this show");
    registerForShow(user.id, show.id, str(form.get("booth"), 20), str(form.get("blurb"), 300));
    slug = show.slug;
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect(`/my-shows/${slug}?joined=1`);
}

export async function updateBoothAction(showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    updateRegistration(user.id, toId(showVendorId) ?? 0, { booth: str(form.get("booth"), 20), blurb: str(form.get("blurb"), 300) });
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  return { message: "Booth details saved." };
}

export async function leaveShowAction(showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    leaveShow(user.id, toId(showId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect("/my-shows?left=1");
}

/** From the add-cards picker: the ticked cards go into the case. */
export async function addCardsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    const ids = toIds(form.getAll("card"));
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location) throw new ValidationError("Pick where the cards will be");
    if (!ids.length) throw new ValidationError("Tick at least one card to add");
    const r = addCardsToCase(user.id, show.id, ids, location);
    target = `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}`;
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect(target);
}

export async function applyListAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    const listId = toId(form.get("list"));
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location || !listId) throw new ValidationError("Pick a list and where the cards will be");
    const r = applyListToCase(user.id, show.id, listId, location);
    target = `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}`;
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  redirect(target);
}

/** One tap on a card's location or status switch. */
export async function setCardAction(showCardId: number, patch: { location?: string; status?: string }): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const id = toId(showCardId) ?? 0;
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (!location && !status) throw new ValidationError("Nothing to change");
    if (location) setLocation(user.id, id, location);
    if (status) setStatus(user.id, id, status);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved" };
}

export async function bulkCaseAction(showCardIds: number[], patch: { location?: string; status?: string }): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (!location && !status) throw new ValidationError("Nothing to change");
    n = bulkUpdateCase(user.id, toIds(showCardIds ?? []), { ...(location ? { location } : {}), ...(status ? { status } : {}) });
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `Updated ${plural(n, "card")}` };
}

export async function removeFromCaseAction(showCardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const ids = toIds(showCardIds ?? []);
  let n = 0;
  try {
    for (const id of ids) {
      removeFromCase(user.id, id);
      n++;
    }
  } catch (e) {
    if (n === 0) return failure(e);
  }
  refresh();
  return { ok: true, message: `Took ${plural(n, "card")} out of the case. ${n === 1 ? "It is" : "They are"} still in your collection.` };
}

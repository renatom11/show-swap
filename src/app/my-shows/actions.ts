"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  assertBoothFree, setKidsLine, setPartial, LOCATIONS, SHOW_CARD_STATUSES, ValidationError, bulkUpdateCase, getList, getRegistration, getShow,
  leaveShow, listMyCardIds, offerSpareKey, registerForShow, removeManyFromCase, setLocation, setStatus, updateRegistration,
} from "@/lib/data";
import { plural } from "@/components/format";
import { addUnlessMissing, noticeParam } from "../_lib/missing";
import { refreshPricesLater } from "../_lib/prices";
import type { ShowCardStatus } from "@/lib/types";
import { oneOf, toId, toIds, type ActionResult, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../cards/_lib/server";
import { holdEffect } from "./_lib/holdWords";
import { holdsForIds } from "./_lib/holds";

function refresh() {
  revalidatePath("/my-shows", "layout");
  // The public case and search pages show the same rows.
  revalidatePath("/shows", "layout");
}

export async function joinShowAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let slug: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    if (!show) throw new ValidationError("That show is no longer listed");
    if (getRegistration(user.id, show.id)) throw new ValidationError("You are already signed up for this show");
    assertBoothFree(user.id, show.id, str(form.get("booth"), 20));
    registerForShow(user.id, show.id, str(form.get("booth"), 20), str(form.get("blurb"), 300));
    offerSpareKey(user.id, show);
    slug = show.slug;
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  redirect(`/my-shows/${slug}?joined=1`);
}

export async function updateBoothAction(showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  try {
    const reg = updateRegistration(user.id, toId(showVendorId) ?? 0, {}), booth = str(form.get("booth"), 20);
    if (booth !== reg.booth) assertBoothFree(user.id, reg.show_id, booth);
    updateRegistration(user.id, reg.id, { booth, blurb: str(form.get("blurb"), 300) });
    setPartial(user.id, reg.id, form.get("partial") === "1");
    const kids = form.get("kids");
    if (kids !== null) setKidsLine(user.id, reg.id, kids === "own" ? str(form.get("kids_own"), 200) : String(kids).slice(0, 200));
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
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
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    // "Select all" covers cards that were not on the page: the same search again, without the ones that were unticked.
    const except = new Set(toIds(form.getAll("except")));
    const ids = form.get("all") && show
      ? listMyCardIds(user.id, { q: str(form.get("q"), 200), listId: toId(form.get("list")), notAtShow: show.id }).filter((id) => !except.has(id))
      : toIds(form.getAll("card"));
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location) throw new ValidationError("Pick where the cards will be");
    if (!ids.length) throw new ValidationError("Tick at least one card to add");
    const r = addUnlessMissing(user.id, show.id, ids, location);
    refreshPricesLater(ids);
    target = `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}`;
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  redirect(target);
}

export async function applyListAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let target: string;
  try {
    const show = getShow(toId(showId) ?? 0);
    const location = oneOf(form.get("location"), LOCATIONS);
    const listId = toId(form.get("list"));
    if (!show) throw new ValidationError("That show is no longer listed");
    if (!location || !listId) throw new ValidationError("Pick a list and where the cards will be");
    const ids = getList(user.id, listId).cards.map((c) => c.id);
    const r = addUnlessMissing(user.id, show.id, ids, location);
    refreshPricesLater(ids);
    target = `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam(r)}`;
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  redirect(target);
}

/**
 * The case page asks before a tap that closes someone's reservation. If a request came in after the page was loaded the
 * vendor has not been asked, so stop here: the refreshed page shows the request and the next tap asks.
 */
function unseenHolds(userId: number, ids: number[], status: ShowCardStatus | undefined, sure: boolean): ActionResult | null {
  if (!status || sure) return null;
  if (!holdEffect(holdsForIds(userId, ids), status)) return null;
  refresh();
  return { ok: false, message: "Someone asked for a card here since this page loaded, so nothing was changed. Check the request on the card, then tap again." };
}

/** One tap on a card's location or status switch. `sure`: the vendor confirmed what happens to open reservations. */
export async function setCardAction(showCardId: number, patch: { location?: string; status?: string }, sure = false): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const id = toId(showCardId) ?? 0;
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (!location && !status) throw new ValidationError("Nothing to change");
    const stop = unseenHolds(user.id, [id], status, sure === true);
    if (stop) return stop;
    if (location) setLocation(user.id, id, location);
    if (status) setStatus(user.id, id, status);
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: "Saved" };
}

export async function bulkCaseAction(showCardIds: number[], patch: { location?: string; status?: string }, sure = false): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  let n: number;
  try {
    const location = oneOf(patch?.location, LOCATIONS);
    const status = oneOf(patch?.status, SHOW_CARD_STATUSES);
    if (!location && !status) throw new ValidationError("Nothing to change");
    const stop = unseenHolds(user.id, toIds(showCardIds ?? []), status, sure === true);
    if (stop) return stop;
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
  let n: number;
  try {
    n = removeManyFromCase(user.id, toIds(showCardIds ?? []));
  } catch (e) {
    return failure(e);
  }
  refresh();
  return { ok: true, message: `Took ${plural(n, "card")} out of the case. ${n === 1 ? "It is" : "They are"} still in your collection.` };
}

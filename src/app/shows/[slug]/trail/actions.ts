"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { claimWithCode, getCaseEntry, getShow, redeemClaims, stampWithCode, walkTrail, type StampTarget } from "@/lib/data";
import { toId, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../../cards/_lib/server";
import { dropClaims, keepClaim, waitingClaims } from "./claims";

/** The code typed off a vendor's screen: for one card, or for any exhibit at the show. */
export async function typeCodeAction(target: { showCardId?: number; showId?: number }, _prev: FormState, form: FormData): Promise<FormState> {
  const typed = str(form.get("code"), 20);
  const values = { code: typed };
  if (!typed) return { error: "Type the code on the vendor’s screen", values };
  const cardId = toId(target?.showCardId);
  const where: StampTarget = cardId ? { showCardId: cardId } : { showId: toId(target?.showId) ?? 0 };
  const user = await getCurrentUser();
  let to: string;
  try {
    const r = user ? stampWithCode(user.id, where, typed) : claimWithCode(where, typed);
    if (!r.ok) return { error: r.message, values };
    const show = getShow(getCaseEntry(r.show_card_id)!.show_id)!;
    if ("claim" in r) await keepClaim(r.claim);
    to = `/shows/${show.slug}/trail/${r.show_card_id}?stamp=${"claim" in r ? "waiting" : r.fresh ? "new" : "had"}`;
    revalidatePath(`/shows/${show.slug}`, "layout");
  } catch (e) {
    return { error: failure(e).message, values };
  }
  redirect(to);
}

/** Called by the page once somebody has signed in: the stamps their browser was holding become theirs. */
export async function keepStampsAction(): Promise<number[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const claims = await waitingClaims();
  await dropClaims();
  const cards = redeemClaims(user.id, claims);
  if (cards.length) {
    revalidatePath("/shows", "layout");
    revalidatePath("/seen");
  }
  return cards;
}

/** "Walk the trail": everything not stamped yet goes on the person's walk, and the walk opens. */
export async function walkTrailAction(showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  try {
    walkTrail(user.id, show.id);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  redirect(`/shows/${show.slug}/walk`);
}

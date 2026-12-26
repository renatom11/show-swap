"use server";
// Missing slabs: the owner's notice, and what somebody who has the slab can do. The rules are in src/lib/data/missing.ts.

import { saying } from "@/lib/data";
import { sameOf } from "@/lib/same-day";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, refused, str, typedValues } from "@/app/cards/_lib/server";
import { noticeParam } from "@/app/_lib/missing";
import { getCurrentUser } from "@/lib/auth";
import {
  addCardsToCase, disputeMissing, foundMissing, getShowBySlug, readMissing, renewMissing, saveMissingPhoto, saveMissingPolice, startMissing, writeToMissingOwner, once,
} from "@/lib/data";
import { tapId } from "@/lib/tap";

/** Does the work as whoever is signed in. `to`: where to go when it worked. */
async function run(work: (userId: number) => string | void, form?: FormData, done = "Saved."): Promise<FormState> {
  const values = form && typedValues(form);
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values };
  let to: string | void;
  try {
    to = once(user.id, await tapId(), () => work(user.id));
  } catch (e) {
    return { ...refused(e), values };
  }
  revalidatePath("/", "layout");
  if (to) redirect(to);
  return { message: done };
}

export async function startMissingAction(cardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => {
    const id = toId(cardId) ?? 0;
    startMissing(me, id, { last_on: str(form.get("last_on"), 10), show_id: toId(form.get("show")) ?? null, police: str(form.get("police"), 200), tell: form.get("tell") !== null });
    return `/cards/${id}/missing?up=1`;
  }, form);
}
export async function foundMissingAction(id: number, cardId: number): Promise<FormState> {
  return run((me) => { foundMissing(me, toId(id) ?? 0); return `/cards/${toId(cardId) ?? 0}?found=1`; });
}
export async function renewMissingAction(id: number): Promise<FormState> {
  return run((me) => renewMissing(me, toId(id) ?? 0), undefined, "It stays up for another month.");
}
export async function missingPoliceAction(id: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => saveMissingPolice(me, toId(id) ?? 0, str(form.get("police"), 200)), form);
}
export async function dropMissingPhotoAction(id: number): Promise<FormState> {
  return run((me) => saveMissingPhoto(me, toId(id) ?? 0, null), undefined, "The picture is gone.");
}

export async function disputeMissingAction(id: number): Promise<FormState> {
  return run((me) => disputeMissing(me, toId(id) ?? 0), undefined, "Thank you. The people who run ShowSwap will look at it. The owner is not told that it was you.");
}
export async function writeMissingAction(id: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => `/inbox/${writeToMissingOwner(me, toId(id) ?? 0, str(form.get("words"), 2000))}`, form);
}
/** They have read the notice, and it is their card and their decision. */
export async function missingToCaseAction(id: number, slug: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => {
    const view = readMissing(me, toId(id) ?? 0);
    const show = getShowBySlug(String(slug));
    if (!view?.holding || !show) return "/my-shows";
    const r = saying(sameOf(form), () => addCardsToCase(me, show.id, [view.holding!.card_id], "on_floor"));
    return `/my-shows/${show.slug}?added=${r.added}&skipped=${r.alreadyInCase}&sold=${r.skippedSold}${noticeParam({ notices: [], tickOff: r.tickOff, stay: r.stay })}`;
  });
}

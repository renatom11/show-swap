"use server";

import { revalidatePath } from "next/cache";
import { refreshPricesLater } from "@/app/_lib/prices";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { ValidationError, casePhotoChecked, dropCasePhoto, quickEntry, saveQuick, setCaseDot } from "@/lib/data";

type Done = { ok: true } | { error: string };
async function doing(work: (userId: number) => void): Promise<Done> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    work(user.id);
    revalidatePath("/my-shows", "layout");
    revalidatePath("/shows", "layout");
    return { ok: true };
  } catch (e) {
    return { error: failure(e).message };
  }
}
export async function dropPhotoAction(photoId: number): Promise<Done> {
  return doing((me) => dropCasePhoto(me, Number(photoId)));
}
/** The dots fit the new photo. */
export async function photoFitsAction(photoId: number): Promise<Done> {
  return doing((me) => casePhotoChecked(me, Number(photoId)));
}
/** A card that is in the photo and not in the list: the ordinary quick add, and its dot. `key` as in ../quick: sent twice it is one card. */
export async function addHereAction(showId: number, photoId: number, x: number, y: number, key: string, text: string): Promise<Done> {
  return doing((me) => {
    const { lines, touched } = saveQuick(me, Number(showId), [{ key, text }]), card = quickEntry(me, Number(showId), String(key));
    refreshPricesLater(touched);
    if (!card) throw new ValidationError(lines[String(key)]?.error ?? "That card could not be added");
    setCaseDot(me, { photo: Number(photoId), card, x, y, on: true });
  });
}

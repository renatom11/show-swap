"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getShow, passWhatNow, unpassWhatNow, whatNow } from "@/lib/data";
import { toId } from "@/app/cards/_lib/options";
import { str } from "@/app/cards/_lib/server";
import { tasteFor } from "@/app/_lib/taste";
import { whatNowView, type WhatNowView } from "@/app/_lib/whatNow";

/** "Not now" about one thing, or "Show what I put off". Answers with what comes next, or null when it could not be kept. */
export async function passAction(showId: number, form: FormData): Promise<WhatNowView | null> {
  const user = await getCurrentUser();
  const show = getShow(toId(showId) ?? 0);
  if (!user || !show) return null;
  if (form.get("back")) unpassWhatNow(user.id, show.id);
  else passWhatNow(user.id, show.id, str(form.get("key"), 60), Number(form.get("level")));
  const hasTaste = (await tasteFor(user.id)).some((a) => a.liked);
  return whatNowView(whatNow(show, user.id, { hasTaste }));
}

/** The same for a tap before the page's script has loaded: the page itself comes back with the next one. */
export async function passPlainAction(showId: number, form: FormData): Promise<void> {
  await passAction(showId, form);
  const show = getShow(toId(showId) ?? 0);
  if (show) revalidatePath(`/shows/${show.slug}`);
}

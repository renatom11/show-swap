"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { saveShowMap } from "@/lib/data";

/** The layout is whatever the browser sent: saveShowMap checks the organizer and every value in it. */
export async function saveMapAction(showId: number, layout: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: `${SIGNED_OUT.message} Do it in another tab and your changes here stay put.` };
  let message: string;
  try {
    const map = saveShowMap(user.id, Number(showId), layout);
    message = map ? `Saved. ${plural(map.booths.length, "booth")} on the map.` : "Saved. This show has no map now.";
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/shows", "layout");
  revalidatePath("/my-shows", "layout");
  return { ok: true, message };
}

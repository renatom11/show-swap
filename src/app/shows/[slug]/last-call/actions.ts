"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { getShow, passBooth } from "@/lib/data";
import { toId, type ActionResult } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure } from "../../../cards/_lib/server";

/** "Been there": the loop goes on from this booth. */
export async function passBoothAction(showId: number, showVendorId: number): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { ok: false, message: "That show is no longer listed" };
  try {
    passBooth(user.id, show.id, toId(showVendorId) ?? 0);
  } catch (e) {
    return failure(e);
  }
  revalidatePath(`/shows/${show.slug}`, "layout");
  return { ok: true, message: "" };
}

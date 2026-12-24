"use server";

import { revalidatePath } from "next/cache";
import { sweepLastCallLater } from "@/app/_lib/lastCall";
import { getCurrentUser } from "@/lib/auth";
import { getShow, saveLastCall } from "@/lib/data";
import { toId, toIds, type ActionResult } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure } from "../../../cards/_lib/server";

/** Exactly these cards are on last call from now on. None: take them all off. */
export async function saveLastCallAction(showId: number, showCardIds: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { ok: false, message: "That show is no longer listed" };
  let r;
  try {
    r = saveLastCall(user.id, show.id, toIds(Array.isArray(showCardIds) ? showCardIds : []));
  } catch (e) {
    return failure(e);
  }
  sweepLastCallLater(show.id, true);
  revalidatePath(`/shows/${show.slug}`, "layout");
  revalidatePath(`/my-shows/${show.slug}`, "layout");
  const left = r.skipped ? ` ${r.skipped === 1 ? "One card was" : `${r.skipped} cards were`} left out: somebody has asked for ${r.skipped === 1 ? "it" : "them"} since.` : "";
  return { ok: true, message: (r.called ? "Done. People with a match come first." : "Your cards are off last call.") + left };
}

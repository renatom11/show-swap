"use server";

import { toIds, toId, type ActionResult } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { keepPost } from "@/lib/data";

/** The address for a picture with these cards. `shared`: it goes out now, so it is kept. */
export async function postLinkAction(showId: number, showCardIds: number[], shared: boolean): Promise<ActionResult & { code?: string }> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    return { ok: true, message: "", code: keepPost(user.id, toId(showId) ?? 0, toIds(showCardIds), shared === true) };
  } catch (e) {
    return failure(e);
  }
}

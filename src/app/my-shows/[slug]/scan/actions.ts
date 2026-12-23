"use server";

import { revalidatePath } from "next/cache";
import { toId, type ActionResult } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, setCert, slabsAtShow } from "@/lib/data";
import { matchCode, readCode } from "@/lib/scan/cert";

/** "It is this one of mine": a card without a cert number gets the one on the slab. */
export async function setCertAction(cardId: number, cert: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const card = setCert(user.id, toId(cardId) ?? 0, String(cert));
    revalidatePath("/my-shows", "layout");
    revalidatePath("/cards", "layout");
    return { ok: true, message: `Saved. ShowSwap knows this ${card.name} from now on.` };
  } catch (e) {
    return failure(e);
  }
}

export interface Elsewhere { name: string; vendor: string; booth: string; href: string }
/** Not one of theirs: whose case at this show has a slab with that number? What it answers is on the public card page too. */
export async function whoseSlabAction(slug: string, code: string): Promise<Elsewhere[]> {
  const user = await getCurrentUser();
  const show = user && getShowBySlug(String(slug));
  if (!show) return [];
  const found = matchCode(slabsAtShow(show.id).filter((s) => s.vendor_id !== user.id), readCode(String(code).slice(0, 300)));
  return found.cards.slice(0, 3).map((s) => ({ name: s.name, vendor: s.vendor_name, booth: s.booth, href: `/shows/${show.slug}/cards/${s.show_card_id}` }));
}

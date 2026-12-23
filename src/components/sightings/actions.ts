"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { askFromSighting, tellMe, withdrawSightingAsks } from "@/lib/data";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";

function again(): void {
  revalidatePath("/wants");
  revalidatePath("/search");
}
/** Asked from a search, there may be no want yet: it is what tells them when the card is in a case. */
export async function askSightingAction(wantId: number | null, q: string, showCardId: number, showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    const want = wantId === null ? tellMe(user.id, String(q ?? "").slice(0, 200), null).id : (toId(wantId) ?? 0);
    askFromSighting(user.id, want, toId(showCardId) ?? 0, toId(showId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  again();
  return {};
}
export async function withdrawSightingAction(wantId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const id = toId(wantId);
  if (id) withdrawSightingAsks(user.id, { wantId: id });
  again();
  return {};
}

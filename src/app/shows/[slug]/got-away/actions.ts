"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { askToBring, tellOfAnother, withdrawSightingAsks, once } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";

async function act(slug: string, work: (userId: number) => void): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    once(user.id, await tapId(), () => work(user.id));
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath(`/shows/${encodeURIComponent(String(slug))}/got-away`);
  revalidatePath("/wants");
  return {};
}
export async function askAwayAction(slug: string, showCardId: number, showId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  return act(slug, (me) => askToBring(me, toId(showCardId) ?? 0, toId(showId) ?? 0));
}
export async function takeBackAwayAction(slug: string, wantId: number, vendorId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const want = toId(wantId), vendor = toId(vendorId);
  return act(slug, (me) => { if (want && vendor) withdrawSightingAsks(me, { wantId: want, vendorId: vendor }); });
}
export async function tellAwayAction(slug: string, showCardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  return act(slug, (me) => { tellOfAnother(me, toId(showCardId) ?? 0); });
}

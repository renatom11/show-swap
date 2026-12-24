"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { coverSlab, uncoverSlab } from "@/lib/data";

async function change(what: (userId: number, showCardId: number) => string, showCardId: number): Promise<{ slug: string } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    const slug = what(user.id, toId(showCardId) ?? 0);
    revalidatePath(`/my-shows/${slug}`, "layout");
    revalidatePath(`/shows/${slug}`, "layout");
    return { slug };
  } catch (e) {
    return { error: failure(e).message };
  }
}
/** From a row of My case and from the page itself. Leads to the code for visitors. */
export async function coverAction(showCardId: number): Promise<FormState> {
  const r = await change(coverSlab, showCardId);
  if ("error" in r) return r;
  redirect(`/my-shows/${r.slug}/guess`);
}
export async function uncoverAction(showCardId: number): Promise<FormState> {
  const r = await change(uncoverSlab, showCardId);
  return "error" in r ? r : {};
}

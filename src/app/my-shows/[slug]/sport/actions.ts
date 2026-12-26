"use server";

import { revalidatePath } from "next/cache";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import type { ActionResult } from "@/app/cards/_lib/options";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { saySports } from "@/lib/data";

/** What was on the screen when they tapped, by card. */
export async function saySportsAction(said: [id: number, sport: string][]): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  try {
    const n = saySports(user.id, new Map((Array.isArray(said) ? said : []).slice(0, 5_000).filter((p) => Array.isArray(p) && Number.isSafeInteger(p[0]) && typeof p[1] === "string")));
    revalidatePath("/my-shows", "layout");
    revalidatePath("/shows", "layout");
    revalidatePath("/cards", "layout");
    return { ok: true, message: `${plural(n, "card")} saved. People find ${n === 1 ? "it" : "them"} by sport now.` };
  } catch (e) {
    return { ok: false, message: failure(e).message };
  }
}

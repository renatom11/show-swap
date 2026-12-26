"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { markNotificationsRead, wordAlerts, wordsSeen } from "@/lib/data";
import { toIds } from "../cards/_lib/options";

/** The alerts that have been on screen. */
export async function markSeenAction(ids: number[]): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !Array.isArray(ids)) return;
  const words = Math.max(0, ...toIds(ids.map((id) => -Number(id)), 200)), read = markNotificationsRead(user.id, toIds(ids, 200));
  // The bell is in the root layout.
  if ((words > 0 && wordsSeen(user.id, words)) || read) revalidatePath("/", "layout");
}

export async function markAllReadAction(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const words = Math.max(0, ...wordAlerts(user.id).map((w) => w.id)), read = markNotificationsRead(user.id);
  if ((words > 0 && wordsSeen(user.id, words)) || read) revalidatePath("/", "layout");
}

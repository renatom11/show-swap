"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { markNotificationsRead } from "@/lib/data";
import { toIds } from "../cards/_lib/options";

/** The alerts that have been on screen. */
export async function markSeenAction(ids: number[]): Promise<void> {
  const user = await getCurrentUser();
  // The bell is in the root layout.
  if (user && Array.isArray(ids) && markNotificationsRead(user.id, toIds(ids, 200))) revalidatePath("/", "layout");
}

export async function markAllReadAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user && markNotificationsRead(user.id)) revalidatePath("/", "layout");
}

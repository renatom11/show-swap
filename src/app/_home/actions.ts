"use server";

import { refresh, revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { passSpareLine } from "@/lib/data";

/** "Not now", under "Write down a spare key". */
export async function passSpareLineAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) passSpareLine(user.id);
  revalidatePath("/");
  refresh();
}

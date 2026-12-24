"use server";

import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import type { SpotStatus } from "@/lib/casephoto/spot";
import { askSpot } from "@/lib/data";

/** "Not listed. Ask what this is?" */
export async function askSpotAction(photoId: number, x: number, y: number, v?: string): Promise<{ status: SpotStatus } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    return { status: askSpot(user.id, Number(photoId), { x, y }, undefined, v ? String(v) : undefined) };
  } catch (e) {
    return { error: failure(e).message };
  }
}

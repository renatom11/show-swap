"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure } from "@/app/cards/_lib/server";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { MapChangedError, mapVersion, saveShowMap } from "@/lib/data";

export type MapSaved = ActionResult & {
  /** Somebody else saved it meanwhile. Nothing was written. */
  changed?: boolean;
  /** After saving: what to send as `opened` next time. */
  version?: string;
};

/**
 * The layout is whatever the browser sent: saveShowMap checks the organizer and every value in it. `opened` is the version
 * the editor started from; null writes over whatever is there.
 */
export async function saveMapAction(showId: number, layout: unknown, opened: string | null): Promise<MapSaved> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: `${SIGNED_OUT.message} Do it in another tab and your changes here stay put.` };
  let message: string;
  let version: string;
  try {
    const map = saveShowMap(user.id, Number(showId), layout, opened === null ? undefined : String(opened));
    version = mapVersion(user.id, Number(showId));
    message = map ? `Saved. ${plural(map.booths.length, "booth")} on the map.` : "Saved. This show has no map now.";
  } catch (e) {
    return { ...failure(e), changed: e instanceof MapChangedError };
  }
  revalidatePath("/shows", "layout");
  revalidatePath("/my-shows", "layout");
  return { ok: true, message, version };
}

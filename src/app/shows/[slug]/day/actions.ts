"use server";

import { SIGNED_OUT, failure, str } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { getDay, getShowBySlug, shareDay, stopSharingDay, type DaySide } from "@/lib/data";
import { readChoices, type Choices } from "@/lib/day/facts";
import { MAX_PHOTO_BYTES } from "@/lib/eyes/photo";
import { draw, type Drawing } from "./draw";

export interface Which { slug: string; side: DaySide; day: string }
type Reply<T> = ({ ok: true } & T) | { ok: false; message: string };

const GONE = "This day is not here any more. Load the page again.";
/** Everything in here came from a browser. */
const read = (w: Which) => ({ show: getShowBySlug(String(w?.slug ?? "")), side: (w?.side === "table" ? "table" : "walk") as DaySide, day: String(w?.day ?? "") });

/** The picture again, with other ticks. Nothing is stored. */
export async function drawAction(which: Which, choices: Choices): Promise<Reply<{ drawing: Drawing }>> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT as { ok: false; message: string };
  try {
    const { show, side, day } = read(which);
    const page = show && getDay(user.id, show.id, { side, day });
    if (!page || page.day !== day || page.side !== side) return { ok: false, message: GONE };
    return { ok: true, drawing: draw(user.id, page, choices) };
  } catch (e) {
    return { ok: false, message: failure(e).message };
  }
}

/** Switch the link on, or put these ticks on the page. The form carries the preview picture, which only a browser can make. */
export async function shareAction(which: Which, form: FormData): Promise<Reply<{ path: string }>> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT as { ok: false; message: string };
  try {
    const { show, side, day } = read(which);
    if (!show) return { ok: false, message: GONE };
    let choices: unknown = null;
    try { choices = JSON.parse(str(form.get("choices"), 10_000)); } catch { return { ok: false, message: GONE }; }
    const file = form.get("preview");
    // Too big is as good as none: the page works without, and only the preview in a chat is plainer.
    const picture = file && typeof file !== "string" && file.size > 0 && file.size <= MAX_PHOTO_BYTES ? new Uint8Array(await file.arrayBuffer()) : null;
    const { token } = shareDay(user.id, show.id, { side, day, choices: readChoices(choices), picture });
    return { ok: true, path: `/day/${token}` };
  } catch (e) {
    return { ok: false, message: failure(e).message };
  }
}

export async function stopAction(which: Which): Promise<Reply<object>> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT as { ok: false; message: string };
  try {
    const { show, side, day } = read(which);
    if (show) stopSharingDay(user.id, show.id, side, day);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: failure(e).message };
  }
}

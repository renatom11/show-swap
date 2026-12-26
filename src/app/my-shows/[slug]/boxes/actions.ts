"use server";

import { revalidatePath } from "next/cache";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { getCurrentUser } from "@/lib/auth";
import { MAX_DIG_BOXES, NO_PRICE, SAY_WHAT, cleanDigBox, saveWithout, withoutPrice } from "@/lib/dig/boxes";
import { ValidationError, dropDigBox, saveDigBox, sayBox, once } from "@/lib/data";
import { tapId } from "@/lib/tap";

async function run(act: (userId: number) => string, form?: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    const message = once(user.id, await tapId(), () => act(user.id));
    revalidatePath("/", "layout");
    return { message };
  } catch (e) {
    return { error: failure(e).message, values: form && typedValues(form) };
  }
}
/** A box nobody lists: said, changed, or taken off the page. */
export async function digBoxAction(key: string, _prev: FormState, form: FormData): Promise<FormState> {
  const state = await run((userId) => {
    if (form.get("op") === "drop") { dropDigBox(userId, String(key).slice(0, 20)); return "That box is off your page."; }
    if (form.get("op") === "back") {
      const was = cleanDigBox(JSON.parse(str(form.get("box"), 5_000) || "null")), at = Math.min(Math.max(Math.trunc(Number(str(form.get("at"), 3))) || 0, 0), MAX_DIG_BOXES);
      if (!was) throw new ValidationError("That box could not be put back. Write it again below.");
      saveDigBox(userId, { ...was, at });
      return "It is on your page again.";
    }
    const words = (name: string, max: number) => (form.get("op") === "plain" ? withoutPrice(str(form.get(name), max)) : str(form.get(name), max));
    const box = saveDigBox(userId, { key: String(key).slice(0, 20), name: words("name", 60), kind: form.get("binder") === "1" ? "binder" : "box", says: words("says", 2_000), sort: str(form.get("sort"), 10) });
    return `Saved. People missing cards from ${box.says[0]}${box.says.length > 1 ? " and the others" : ""} are sent to your table.`;
  }, form);
  if (state.error !== NO_PRICE) return state;
  const says = str(form.get("says"), 2_000), name = str(form.get("name"), 60), left = withoutPrice(name), rest = withoutPrice(says);
  if (!rest) return { ...state, plain: true, error: `${NO_PRICE}${SAY_WHAT}` };
  return { ...state, plain: true, way: { op: "plain", label: saveWithout(`${says} ${name}`), note: `Then it says: ${rest}${left === name ? "" : left ? `. And its name is “${left}”` : ". And it has no name"}` } };
}
/** One of their private boxes, said to everybody. */
export async function sayBoxAction(showId: number, from: string): Promise<FormState> {
  return run((userId) => { sayBox(userId, toId(showId) ?? 0, String(from).slice(0, 40)); return "It is on your page now."; });
}

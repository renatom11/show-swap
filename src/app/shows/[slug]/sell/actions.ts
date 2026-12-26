"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { addSellLine, addToSell, askAhead, getShow, notOnSell, sayWhatItIs, sellableIds, takeBackAsk, takeOffSell, once } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { plural } from "@/components/format";
import { toId, toIds, type FormState } from "../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../cards/_lib/server";

async function run(showId: number, form: FormData | null, act: (userId: number) => FormState | void): Promise<FormState & { slug?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const show = getShow(toId(showId) ?? 0);
  if (!show) return { error: "That show is no longer listed" };
  let out: FormState | void;
  try {
    out = once(user.id, await tapId(), () => act(user.id));
  } catch (e) {
    return { error: failure(e).message, ...(form && { values: typedValues(form) }) };
  }
  revalidatePath(`/shows/${show.slug}/sell`);
  return { ...out, slug: show.slug };
}

/** Cards from My cards: the ticked ones, everything marked for sale or trade ("yes"), or what of that is not on the list yet ("new"). From a list that was just read: with its boxes, a line for each. */
export async function addCardsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const which = str(form.get("all"), 3), all = which === "yes" || which === "new";
  const { slug, ...out } = await run(showId, form, (userId) => {
    const ids = which === "new" ? notOnSell(userId, getShow(showId)!) : all ? sellableIds(userId) : toIds(form.getAll("card"));
    if (!ids.length && !form.has("box")) return { error: all ? "None of your cards is marked for sale or trade" : "Tick at least one card" };
    const { added, left } = addToSell(userId, showId, ids), boxes = form.getAll("box").slice(0, 12).map((b) => str(b, 100));
    if (boxes.length || form.has("fresh")) {
      const not = boxes.flatMap((b) => { try { addSellLine(userId, showId, b); return []; } catch (e) { return [`“${b}” is not on it: ${failure(e).message}`]; } });
      const why = [left, ...not].filter(Boolean).join(" ");
      return why ? { message: `${plural(added, "card")} added. ${why}` } : {};
    }
    return added ? (left ? { message: `${plural(added, "card")} added. ${left}` } : {}) : { error: left || "Those are on your list already" };
  });
  if (out.error || out.message || !slug) return out;
  redirect(`/shows/${slug}/sell`);
}
export async function addLineAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const { slug, ...out } = await run(showId, form, (userId) => addSellLine(userId, showId, str(form.get("line"), 400), str(form.get("kind"), 40)));
  if (out.error || !slug) return out;
  redirect(`/shows/${slug}/sell`);
}
/** A slab that was scanned or typed in. */
export async function addSlabAction(showId: number, cardId: number): Promise<{ ok: boolean; message: string }> {
  const { error } = await run(showId, null, (userId) => {
    const { added, left } = addToSell(userId, showId, toIds([cardId]));
    return added ? {} : { error: left || "It is on your list already" };
  });
  return error ? { ok: false, message: error } : { ok: true, message: "On your list" };
}
/** From My cards, for the cards that are ticked there. */
export async function sellPickedAction(showId: number, cardIds: number[]): Promise<{ ok: boolean; message: string }> {
  const { slug, error } = await run(showId, null, (userId) => {
    const { added, left } = addToSell(userId, showId, toIds(Array.isArray(cardIds) ? cardIds : []));
    // On the list already is as good.
    return !added && left ? { error: left } : {};
  });
  if (error || !slug) return { ok: false, message: error ?? "" };
  redirect(`/shows/${slug}/sell`);
}
/** "What are these?": a kind for each card that did not say. */
export async function sayKindsAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const { error } = await run(showId, form, (userId) => sayWhatItIs(userId, showId, [...form.entries()].slice(0, 100).flatMap(([k, v]) => (k.startsWith("kind-") && typeof v === "string" && v ? [[k.slice(5), v] as const] : []))));
  return error ? { error } : {};
}
/** `keys`: those only. Null: the whole list. */
export async function takeOffAction(showId: number, keys: string[] | null, _prev: FormState, form: FormData): Promise<FormState> {
  const { error } = await run(showId, form, (userId) => takeOffSell(userId, showId, keys === null ? null : (Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string").slice(0, 500)));
  return error ? { error } : {};
}
export async function askAheadAction(showId: number, showVendorId: number, keys: string[], _prev: FormState, form: FormData): Promise<FormState> {
  const { error } = await run(showId, form, (userId) => askAhead(userId, toId(showVendorId) ?? 0, (Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string").slice(0, 20)));
  return error ? { error } : {};
}
export async function takeBackAskAction(showId: number, showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const { error } = await run(showId, form, (userId) => takeBackAsk(userId, toId(showVendorId) ?? 0));
  return error ? { error } : {};
}

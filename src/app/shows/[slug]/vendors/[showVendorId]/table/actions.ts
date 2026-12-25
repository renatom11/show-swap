"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { askAtTable, endTable, getShow, getVendor, holdAtTable, once, sellAtTable, setQuiet, showTable } from "@/lib/data";
import { tapId } from "@/lib/tap";
import { toId, toIds, type FormState } from "../../../../../cards/_lib/options";
import { SIGNED_OUT, failure, str } from "../../../../../cards/_lib/server";

/** "Show them": exactly the ticked cards. This tap is the consent; nothing before it reaches the vendor. With `op` "hold" the ticked ones of the case are one request to hold them. */
export async function showTableAction(showVendorId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const vendor = getVendor(toId(showVendorId) ?? 0);
  if (!vendor) return { error: "That vendor is no longer at this show" };
  if (str(form.get("op"), 10) === "hold") {
    const tap = await tapId();
    try {
      once(user.id, tap, () => askAtTable(user.id, vendor.id, toIds(form.getAll("booth"))));
    } catch (e) {
      return { error: failure(e).message };
    }
    revalidatePath("/", "layout");
    return { said: `Asked. ${vendor.name} has your request.`, at: "asked" };
  }
  try {
    showTable(user.id, vendor.id, { booth: toIds(form.getAll("booth")), bag: toIds(form.getAll("bag")) });
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  redirect(`/shows/${getShow(vendor.show_id)!.slug}/vendors/${vendor.id}/table?on=1`);
}

/** Either of the two. */
export async function endTableAction(tableId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  endTable(user.id, toId(tableId) ?? 0);
  revalidatePath("/", "layout");
  return {};
}

/** Hold or sell one card on the list. The data layer checks who may do what. */
export async function tableCardAction(tableId: number, showCardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const op = str(form.get("op"), 10);
  let out: FormState = {};
  try {
    const [table, card] = [toId(tableId) ?? 0, toId(showCardId) ?? 0];
    if (op === "hold") holdAtTable(user.id, table, card);
    else if (op === "sell") sellAtTable(user.id, table, card);
    else out = { error: "Choose what to do with this card" };
  } catch (e) {
    out = { error: failure(e).message };
  }
  // Also after a refusal: the page then shows what changed in the meantime.
  revalidatePath("/", "layout");
  return out;
}

export async function quietAction(showId: number, quiet: boolean, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    setQuiet(user.id, toId(showId) ?? 0, quiet === true);
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/", "layout");
  return {};
}

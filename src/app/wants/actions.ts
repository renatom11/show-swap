"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import { WANT_FORMS, ValidationError, createWant, deleteWant, once, setWantPaused, updateWant, type WantInput } from "@/lib/data";
import { oneOf, toId, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../cards/_lib/server";

function wantInput(form: FormData): WantInput {
  const grade = str(form.get("min_grade"), 10);
  const show = str(form.get("show"), 20);
  const show_id = show ? toId(show) : null;
  if (show_id === undefined) throw new ValidationError("That show is no longer listed");
  return {
    query: str(form.get("query"), 500),
    form: oneOf(form.get("form"), WANT_FORMS),
    min_grade: grade ? Number(grade) : null,
    show_id,
    note: str(form.get("note"), 500),
  };
}

/** Add a want, or save the one with this id. */
export async function saveWantAction(wantId: number | null, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let id: number;
  try {
    const input = wantInput(form);
    id = wantId === null ? once(user.id, await tapId(), () => createWant(user.id, input).id) : updateWant(user.id, toId(wantId) ?? 0, input).id;
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath("/wants");
  redirect(`/wants?saved=${id}#want-${id}`);
}

/** Pause, resume and delete share a form: `op` says which was pressed. */
export async function changeWantAction(wantId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const id = toId(wantId) ?? 0;
  const op = form.get("op");
  try {
    if (op === "delete") deleteWant(user.id, id);
    else if (op === "pause" || op === "resume") setWantPaused(user.id, id, op === "pause");
    else throw new ValidationError("Choose what to do with this want");
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/wants");
  return { said: op === "delete" ? "Off your want list." : op === "pause" ? "Paused. It sends no alerts." : "On again. It sends alerts." };
}

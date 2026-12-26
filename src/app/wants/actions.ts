"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import { WANT_FORMS, ValidationError, createWant, createWants, deleteWant, once, setWantPaused, updateWant, type WantInput } from "@/lib/data";
import { isDeckGame } from "@/lib/wants/deck";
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
    ...(form.has("copies") && { copies: Number(str(form.get("copies"), 5)) || 1 }),
  };
}

/** What became of a pasted list: how many are on the list now, which they have bought already (by want, with a line of it in what was sent), and why each of the others is not, by its place there. */
export interface ListState { error?: string; saved?: number; /** Lines that were on the list already, by their place in what was sent, and how many are needed now. 0: it went off the list. */ on?: [at: number, now: number][]; bought?: [want: number, at: number][]; left?: [at: number, why: string][] }
/** A list that somebody pasted and looked through ("Have a list? Paste it"). */
export async function saveListAction(_prev: ListState, form: FormData): Promise<ListState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    const sent: unknown = JSON.parse(str(form.get("wants"), 200_000) || "[]");
    if (!Array.isArray(sent) || !sent.length) throw new ValidationError("There is nothing to save yet");
    const text = (v: unknown) => str(typeof v === "string" ? v : null, 500);
    const wants = sent.map((w: { q?: unknown; whom?: unknown; n?: unknown; form?: unknown; is?: unknown; missing?: unknown; game?: unknown }) => ({ query: text(w?.q), note: text(w?.whom), copies: w?.n === 0 && form.get("again") === "new" ? 0 : Number(w?.n) || 1, ...(isDeckGame(w?.game) && { game: w.game }), form: oneOf(typeof w?.form === "string" ? w.form : null, WANT_FORMS), ...(Number.isSafeInteger(w?.is) && { with: Number(w.is) }), ...(w?.missing === true && { missing: true }) }));
    const how = form.get("again"), again = how === "add" || how === "new" ? how : "higher";
    const state = once(user.id, await tapId(), (): ListState => {
      const done = createWants(user.id, wants, again);
      return { saved: done.filter((d) => "id" in d && d.now === undefined).length, on: done.flatMap((d, i): [number, number][] => ("id" in d && d.now !== undefined ? [[i, d.now]] : [])), bought: [...new Map(done.flatMap((d, i): [number, number][] => ("bought" in d ? [[d.bought, i]] : [])))], left: done.flatMap((d, i): [number, string][] => ("why" in d ? [[i, d.why]] : [])) };
    });
    revalidatePath("/wants");
    return state;
  } catch (e) {
    return { error: e instanceof SyntaxError ? "That list did not arrive whole. Send it again" : failure(e).message };
  }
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

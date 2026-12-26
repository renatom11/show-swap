"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { addManyToWalk, addMissingList, readSet, removeFromWalk, startSet, stopSet, tickSlot, updateSet, waveAwaySet } from "@/lib/data";
import { refreshSetListsLater } from "../_lib/sets";
import { PRINTINGS } from "@/lib/sets/identify";
import { oneOf, toId, toIds, type FormState } from "../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../cards/_lib/server";

async function run(act: (userId: number) => FormState | void, form?: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let out: FormState | void;
  try {
    out = act(user.id);
  } catch (e) {
    return { error: failure(e).message, values: form && typedValues(form) };
  }
  revalidatePath("/", "layout");
  return out ?? {};
}

/** "I'm building this" and "Not this one", for a set found in the collection. */
export async function pickSetAction(key: string, _prev: FormState, form: FormData): Promise<FormState> {
  let id = 0;
  const done = await run((userId) => {
    if (typeof key !== "string") return { error: "Choose a set" };
    if (form.get("op") !== "away") { id = startSet(userId, key).id; return; }
    waveAwaySet(userId, key);
    return { said: "Not one of your sets, then. It is under every other set." };
  });
  if (id) redirect(`/sets/${id}`);
  return done;
}

/** "4, 17, 23-30" of a set they may have no card from. */
export async function missingListAction(_prev: FormState, form: FormData): Promise<FormState> {
  const name = str(form.get("name"), 200);
  return run((userId) => {
    // Said before it is saved, and never a no.
    const { ask, known } = readSet(userId, name);
    if (ask && form.get("op") !== "as-is") return { error: ask, values: typedValues(form), way: { op: "as-is", label: "Save it as it is", note: "" } };
    const set = addMissingList(userId, { name, numbers: str(form.get("numbers"), 20_000), note: str(form.get("note"), 500) });
    refreshSetListsLater([{ key: set.set_key, total: null }]);
    if (set.added !== undefined) return { message: set.added ? `Saved. ${set.name} was under My sets already, and has ${plural(set.added, "more number")} now.` : `Nothing new: ${set.name} is under My sets already, with these numbers.` };
    return { message: `Saved. ${set.name} is under My sets now.${known ? "" : " No card of it is in a case here yet."}` };
  }, form);
}

export async function saveSetAction(chaseId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((userId) => {
    updateSet(userId, toId(chaseId) ?? 0, {
      checklist: form.has("checklist") ? str(form.get("checklist"), 20_000) : undefined,
      printing: oneOf(form.get("printing"), PRINTINGS),
      secrets: form.has("has_secrets") ? form.get("secrets") === "1" : undefined,
      note: form.has("note") ? str(form.get("note"), 500) : undefined,
    });
    return { message: "Saved." };
  }, form);
}

export async function stopSetAction(chaseId: number): Promise<FormState> {
  const done = await run((userId) => stopSet(userId, toId(chaseId) ?? 0));
  if (!done.error) redirect("/sets");
  return done;
}

/** "I have it", or empty the pocket again. `showCardId`: the copy they just got, which can come off the walk. */
export async function tickAction(chaseId: number, slot: string, on: boolean, showCardId: number | null): Promise<FormState> {
  return run((userId) => {
    tickSlot(userId, toId(chaseId) ?? 0, String(slot).slice(0, 20), on === true);
    const card = toId(showCardId);
    if (on === true && card) removeFromWalk(userId, card);
    return { said: on === true ? "Got it. Off your missing list." : "On your missing list again." };
  });
}

/** Put the cards that fill holes on the walk, from one booth or from all of them. */
export async function walkHolesAction(showId: number, showCardIds: number[]): Promise<FormState> {
  return run((userId) => {
    const { added, full } = addManyToWalk(userId, toId(showId) ?? 0, toIds(Array.isArray(showCardIds) ? showCardIds : []));
    if (full) return { error: `Your walk is full. ${added} of these are on it; take some cards off to add the rest.` };
    return { said: added === 1 ? "1 card added to your walk." : `${added} cards added to your walk.` };
  });
}

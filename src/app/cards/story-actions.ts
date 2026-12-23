"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { declineStory, setStory } from "@/lib/data";
import { toId, type FormState } from "./_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "./_lib/server";

function refresh() {
  revalidatePath("/cards", "layout");
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
}

/** The words on a personal collection card's placard. Empty takes them down. */
export async function saveStoryAction(cardId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let story: string;
  try {
    story = setStory(user.id, toId(cardId) ?? 0, str(form.get("story"), 1000));
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  refresh();
  return { message: story ? "It is on the placard." : "The placard has no story now." };
}

/** "Not this one": do not suggest writing this card's story again. */
export async function declineStoryAction(cardId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    declineStory(user.id, toId(cardId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  refresh();
  return {};
}

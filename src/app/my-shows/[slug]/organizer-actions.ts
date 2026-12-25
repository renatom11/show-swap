"use server";
// The vendor's answer to what the organizer changed about their table (src/lib/data/organizer.ts).
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { answerFix, askAboutName, hushOrganizer, sayHere } from "@/lib/data";
import { oneOf, toId, type FormState } from "../../cards/_lib/options";
import { SIGNED_OUT, failure } from "../../cards/_lib/server";

/** "That table uses my name": to the organizer, who can settle it. */
export async function nameAction(tableId: number, _prev: FormState, _form: FormData): Promise<FormState> {
  void _form;
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  try {
    askAboutName(user.id, toId(tableId) ?? 0);
  } catch (e) {
    return { error: failure(e).message };
  }
  return { message: "The organizer has it, with your name and booth. Nothing changes at that table until they decide." };
}

const OPS = ["back", "right", "here", "hush", "hear"] as const;
export async function organizerAction(tableId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  const id = toId(tableId) ?? 0, op = oneOf(form.get("op"), OPS);
  try {
    if (op === "back" || op === "right") answerFix(user.id, id, op === "right");
    else if (op === "here") sayHere(user.id, id);
    else if (op === "hush" || op === "hear") hushOrganizer(user.id, id, op === "hush");
    else return { error: "Choose what to do" };
  } catch (e) {
    return { error: failure(e).message };
  }
  revalidatePath("/my-shows", "layout");
  revalidatePath("/shows", "layout");
  return {};
}

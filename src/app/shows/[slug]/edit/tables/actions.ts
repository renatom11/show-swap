"use server";
// What the organizer can do about the tables of their own show (src/lib/data/organizer.ts asks whose it is, every time).
import { revalidatePath } from "next/cache";
import { plural } from "@/components/format";
import { getCurrentUser } from "@/lib/auth";
import { fixBooth, markNotHere, noteToVendors, takeBackNotHere } from "@/lib/data";
import { toId, type FormState } from "../../../../cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "../../../../cards/_lib/server";

async function run(form: FormData, work: (me: number) => string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values: typedValues(form) };
  let message: string;
  try {
    message = work(user.id);
  } catch (e) {
    return { error: failure(e).message, values: typedValues(form) };
  }
  revalidatePath("/shows", "layout");
  revalidatePath("/my-shows", "layout");
  return { message };
}

/** `seen`: the number this page showed. */
export async function fixBoothAction(tableId: number, seen: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => (fixBooth(me, toId(tableId) ?? 0, str(form.get("booth"), 60), String(seen).slice(0, 60)), "Changed everywhere. The vendor has been told."));
}
export async function notHereAction(tableId: number, here: boolean, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => {
    if (here) return takeBackNotHere(me, toId(tableId) ?? 0), "Visitors see them at the table again.";
    return markNotHere(me, toId(tableId) ?? 0), "Visitors read “Not at the table today”. The vendor has been told.";
  });
}
export async function noteAction(showId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run(form, (me) => {
    const n = noteToVendors(me, toId(showId) ?? 0, str(form.get("note"), 1000));
    return n ? `It is in the alerts of ${plural(n, "vendor")}.` : "Saved, but no vendor of this show gets these notes.";
  });
}

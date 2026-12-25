"use server";
// Reporting a thing and keeping a person away. Used wherever people meet: a conversation, a case, a card, a show, a second look.

import { revalidatePath } from "next/cache";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { blockPerson, report, unblockPerson, type ReportKind } from "@/lib/data";

async function run(work: (userId: number) => void, done: string, form?: FormData): Promise<FormState> {
  const values = form && typedValues(form);
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values };
  try {
    work(user.id);
  } catch (e) {
    return { error: failure(e).message, values };
  }
  revalidatePath("/", "layout");
  return { message: done };
}

export async function reportAction(kind: ReportKind, targetId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => report(me, kind, toId(targetId) ?? 0, str(form.get("why"), 1000), form.get("organizer") === "1"), "Thank you. Somebody will look at it. Nobody is told that it was you.", form);
}
export async function blockAction(personId: number): Promise<FormState> {
  return run((me) => blockPerson(me, toId(personId) ?? 0), "Blocked. They are not told.");
}
export async function unblockAction(personId: number): Promise<FormState> {
  return run((me) => unblockPerson(me, toId(personId) ?? 0), "Not blocked any more.");
}

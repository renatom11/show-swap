"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { claimDesk, decide, pausePerson, undoDecision, unpausePerson, type ReportKind } from "@/lib/data";

/** The data layer checks that it is an owner, every time. */
async function run(work: (userId: number) => void, form?: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message };
  let out: FormState = {};
  try {
    work(user.id);
  } catch (e) {
    out = { error: failure(e).message, values: form && typedValues(form) };
  }
  revalidatePath("/", "layout");
  return out;
}

/** The key is never sent back, not even with an error. */
export async function claimAction(_prev: FormState, form: FormData): Promise<FormState> {
  const out = await run((me) => claimDesk(me, str(form.get("key"), 500)));
  if (!out.error) redirect("/desk");
  return out;
}
export async function decideAction(kind: ReportKind, targetId: number, _prev: FormState, form: FormData): Promise<FormState> {
  const what = str(form.get("what"), 10);
  return run((me) => decide(me, kind, toId(targetId) ?? 0, what as "left" | "removed"));
}
export async function undoAction(kind: ReportKind, targetId: number): Promise<FormState> {
  return run((me) => undoDecision(me, kind, toId(targetId) ?? 0));
}
export async function pauseAction(personId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => pausePerson(me, toId(personId) ?? 0, str(form.get("note"), 1000)), form);
}
export async function unpauseAction(personId: number): Promise<FormState> {
  return run((me) => unpausePerson(me, toId(personId) ?? 0));
}

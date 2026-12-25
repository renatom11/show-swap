"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { atDesk, getCurrentUser, sessionToken } from "@/lib/auth";
import { claimDesk, decide, findLockedOut, makeWayBack, pausePerson, undoDecision, unpausePerson, type LockedOut, type ReportKind } from "@/lib/data";
import { vouchForSession } from "@/lib/data/accounts";

/** The data layer checks that it is an owner, every time. Here: that this browser may be at the desk. */
async function run(work: (userId: number) => void, form?: FormData, who: typeof atDesk = atDesk): Promise<FormState> {
  const user = await who();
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
  const out = await run((me) => claimDesk(me, str(form.get("key"), 500)), undefined, getCurrentUser);
  if (out.error) return out;
  vouchForSession(await sessionToken());
  redirect("/desk");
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

export interface WayBackState { error?: string; who?: LockedOut; /** Shown this once, and written down nowhere. */ link?: string }
/** Somebody is locked out. First whom that email belongs to; then, with the owner's own password, the link. Neither the password nor the link is logged. */
export async function wayBackAction(prev: WayBackState, form: FormData): Promise<WayBackState> {
  const user = await atDesk();
  if (!user) return { error: SIGNED_OUT.message };
  const password = form.get("password"), email = str(form.get("email"), 300);
  try {
    if (typeof password !== "string") return { who: findLockedOut(user.id, email) };
    const link = makeWayBack(user.id, email, password);
    revalidatePath("/desk");
    return { who: prev.who, link };
  } catch (e) {
    return { who: typeof password === "string" ? prev.who : undefined, error: failure(e).message };
  }
}

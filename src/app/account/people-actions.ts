"use server";
// Reporting a thing and keeping a person away. Used wherever people meet: a conversation, a case, a card, a show, a second look.

import { revalidatePath } from "next/cache";
import { toId, type FormState } from "@/app/cards/_lib/options";
import { SIGNED_OUT, failure, str, typedValues } from "@/app/cards/_lib/server";
import { getCurrentUser } from "@/lib/auth";
import { blockPerson, mySaid, report, tellOrganizerToo, unblockPerson, type ReportKind, once, setFirstFrom } from "@/lib/data";
import { blockedAt } from "@/components/sender";
import { tapId } from "@/lib/tap";

async function run(work: (userId: number) => string, form?: FormData, at?: string): Promise<FormState> {
  const values = form && typedValues(form);
  const user = await getCurrentUser();
  if (!user) return { error: SIGNED_OUT.message, values };
  let done: string;
  try {
    done = once(user.id, await tapId(), () => work(user.id));
  } catch (e) {
    return { error: failure(e).message, values };
  }
  revalidatePath("/", "layout");
  return { message: done, at };
}

export async function reportAction(kind: ReportKind, targetId: number, _prev: FormState, form: FormData): Promise<FormState> {
  return run((me) => {
    const id = toId(targetId) ?? 0;
    report(me, kind, id, str(form.get("why"), 1000), form.get("organizer") === "1");
    return whoReads(me, kind, id);
  }, form);
}
/** "Tell the organizer too", once it has been sent. */
export async function tellOrganizerAction(kind: ReportKind, targetId: number): Promise<FormState> {
  return run((me) => (tellOrganizerToo(me, kind, toId(targetId) ?? 0), whoReads(me, kind, toId(targetId) ?? 0)));
}
/** Null: enough people have said it, or somebody has looked at it as it is now. */
const whoReads = (me: number, kind: ReportKind, id: number) =>
  ({ none: "Thank you. The people who run ShowSwap know about this already.", site: "Thank you. Only the people who run ShowSwap read this.", both: "Thank you. The people who run ShowSwap and the show’s organizer read this. The organizer does not read your name." })[mySaidKey(mySaid(me, kind, id))];
const mySaidKey = (said: { both: boolean } | null) => (!said ? "none" : said.both ? "both" : "site");
export async function blockAction(personId: number): Promise<FormState> {
  return run((me) => (blockPerson(me, toId(personId) ?? 0), "Blocked. They are not told."), undefined, blockedAt(toId(personId) ?? 0));
}
/** "Who can write to me first?" */
export async function firstFromAction(_prev: FormState, form: FormData): Promise<FormState> {
  const first = str(form.get("end"), 1) ? "" : str(form.get("first"), 20), known = first === "known";
  if (first === "today") return run((me) => (setFirstFrom(me, "today"), "Saved. No messages from new people today."));
  return run((me) => (setFirstFrom(me, known ? "known" : ""), known ? "Saved. New people can’t write to you first." : "Saved. Anybody can write to you."));
}
export async function restTodayAction(): Promise<FormState> {
  const { message, ...rest } = await run((me) => (setFirstFrom(me, "today"), "For today, no messages from new people."));
  return { ...rest, ...(message && { said: message, at: "rest-today" }) };
}
export async function unblockAction(personId: number): Promise<FormState> {
  return run((me) => (unblockPerson(me, toId(personId) ?? 0), "Not blocked any more."));
}

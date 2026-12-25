"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/app/cards/_lib/options";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { NotAllowedError, needsNoAnswer, once, putInNote, sendMessage } from "@/lib/data";
import { tapId } from "@/lib/tap";

export interface SendState {
  error?: string;
  /** The rejected text, so it is not lost. */
  body?: string;
  sent?: boolean;
}

export async function sendReply(_prev: SendState, formData: FormData): Promise<SendState> {
  const threadId = parseId(formData.get("threadId"));
  if (threadId === null) return { error: "Conversation not found" };
  const user = await requireUser(`/inbox/${threadId}`);
  const body = formText(formData, "body"), tap = await tapId();
  try {
    once(user.id, tap, () => sendMessage(user.id, threadId, body).id);
  } catch (err) {
    // Same answer as for a thread that does not exist.
    return { body, error: err instanceof NotAllowedError ? "Conversation not found" : errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { sent: true };
}

/** "No answer needed": it leaves "Needs you now", and the page of whoever helps at the table. */
export async function noAnswerAction(threadId: number): Promise<FormState> {
  const user = await requireUser("/inbox");
  try {
    needsNoAnswer(user.id, parseId(String(threadId)) ?? 0);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return { said: "Nobody waits for an answer here any more." };
}

/** The vendor's own answer about a raw card goes into the note buyers see, or out of it. */
export async function noteAction(messageId: number, on: boolean): Promise<{ error?: string }> {
  const user = await requireUser("/inbox");
  try {
    putInNote(user.id, parseId(String(messageId)) ?? 0, on === true);
  } catch (err) {
    return { error: errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return {};
}

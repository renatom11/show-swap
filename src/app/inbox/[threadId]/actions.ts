"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { NotAllowedError, once, putInNote, sendMessage } from "@/lib/data";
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

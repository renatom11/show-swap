"use server";

import { revalidatePath } from "next/cache";
import { errorMessage, formText, parseId } from "@/app/reservations/_lib/forms";
import { requireUser } from "@/lib/auth";
import { NotAllowedError, sendMessage } from "@/lib/data";

export interface SendState {
  error?: string;
  /** The rejected text, so it is not lost. */
  body?: string;
}

export async function sendReply(_prev: SendState, formData: FormData): Promise<SendState> {
  const threadId = parseId(formData.get("threadId"));
  if (threadId === null) return { error: "Conversation not found" };
  const user = await requireUser(`/inbox/${threadId}`);
  const body = formText(formData, "body");
  try {
    sendMessage(user.id, threadId, body);
  } catch (err) {
    // Same answer as for a thread that does not exist.
    return { body, error: err instanceof NotAllowedError ? "Conversation not found" : errorMessage(err) };
  }
  revalidatePath("/", "layout");
  return {};
}

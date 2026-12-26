// Server-only helpers for the vendor pages' actions (src/app/cards and src/app/my-shows). Imports the data layer: never import from a client component.
import { plainText } from "@/lib/plain-text";
import { AuthError, BoothTakenError, ClosedHereError, NameTakenError, NotAllowedError, NotFoundError, OtherTableError, SameDayError, ValidationError } from "@/lib/data";
import type { ActionResult, FormState } from "./options";

export type { ActionResult } from "./options";

/** Turns a thrown data-layer error into a message. Anything unexpected is logged and hidden. */
export function failure(e: unknown): ActionResult {
  if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError || e instanceof AuthError) {
    return { ok: false, message: e.message, ...(e instanceof SameDayError && { same: e.ask }) };
  }
  console.error(e);
  return { ok: false, message: "Something went wrong on our side. Try again." };
}

/** For a form that puts cards into a case: the error, or the question that comes before it (src/lib/data/same-day.ts). */
export const refused = (e: unknown): FormState => { const { message, same } = failure(e); return { error: message, ...(same && { same }) }; };

/** Refused for a number or a name at a show: who can help is its organizer, unless that is them. */
export const canHelp = (e: unknown, show: { id: number; organizer_id: number } | null, userId: number | undefined): number | undefined =>
  show && show.organizer_id !== userId && (e instanceof ClosedHereError || e instanceof BoothTakenError) ? show.id : undefined;
/** The answer of a form by which a vendor joins, or changes their table. When their name is another table's already, or points at one, the form asks for another. */
export function notJoined(e: unknown, user: { id: number; name: string }, show: { id: number; organizer_id: number } | null, form: FormData): FormState {
  // A new name that was typed stays in its field while the number is still wrong.
  const typed = str(form.get("name"), 80);
  return { error: failure(e).message, values: typedValues(form), organizer: canHelp(e, show, user.id), ...((typed || e instanceof NameTakenError || e instanceof OtherTableError || e instanceof ClosedHereError && e.what === "name") && { rename: typed || user.name }) };
}

export const SIGNED_OUT: ActionResult = { ok: false, message: "You are signed out. Sign in again to continue." };

export function str(v: FormDataEntryValue | null, max = 2000): string {
  return typeof v === "string" ? plainText(v).trim().slice(0, max) : "";
}

/**
 * What was typed into a small form, sent back with an error so the form can refill itself (React clears a form after its
 * action runs). Text fields only; a name used more than once (checkbox groups) comes back comma-separated.
 */
export function typedValues(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  let n = 0;
  for (const [name, value] of form.entries()) {
    // Skip React's own hidden fields ($ACTION_...) and files.
    if (typeof value !== "string" || name.startsWith("$") || ++n > 400) continue;
    out[name] = name in out ? `${out[name]},${value.slice(0, 2000)}` : value.slice(0, 2000);
  }
  return out;
}

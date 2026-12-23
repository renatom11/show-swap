// Server-only helpers for the vendor pages' actions (src/app/cards and src/app/my-shows). Imports the data layer: never import from a client component.
import { AuthError, NotAllowedError, NotFoundError, ValidationError } from "@/lib/data";
import type { ActionResult } from "./options";

export type { ActionResult } from "./options";

/** Turns a thrown data-layer error into a message. Anything unexpected is logged and hidden. */
export function failure(e: unknown): ActionResult {
  if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError || e instanceof AuthError) {
    return { ok: false, message: e.message };
  }
  console.error(e);
  return { ok: false, message: "Something went wrong on our side. Try again." };
}

export const SIGNED_OUT: ActionResult = { ok: false, message: "You are signed out. Sign in again to continue." };

/** "$1,250.50" -> 125050. "" -> null. Throws ValidationError on anything else. */
export function parseMoney(raw: unknown, label: string): number | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const cleaned = s.replace(/[$,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) {
    throw new ValidationError(`${label}: enter dollars, like 45 or 45.50. Leave it empty for "Ask".`);
  }
  return Math.round(Number(cleaned) * 100);
}

export function str(v: FormDataEntryValue | null, max = 2000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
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

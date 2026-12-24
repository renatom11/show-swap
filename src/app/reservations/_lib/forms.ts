import { NotAllowedError, NotFoundError, ValidationError } from "@/lib/data";
import { plainText } from "@/lib/plain-text";

/** A positive row id from a URL or form, or null. */
export function parseId(value: unknown): number | null {
  return typeof value === "string" && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null;
}

/** Form text with the line breaks browsers send (CRLF) turned back into the ones they count (LF). */
export function formText(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? plainText(v).replace(/\r\n?/g, "\n").trim() : "";
}

/** The user-facing message of an expected failure. Anything else is a bug, so it is thrown again. */
export function errorMessage(err: unknown): string {
  if (err instanceof ValidationError || err instanceof NotAllowedError || err instanceof NotFoundError) return err.message;
  throw err;
}

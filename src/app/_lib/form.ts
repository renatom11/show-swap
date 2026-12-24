import { plainText } from "@/lib/plain-text";

/** Shared shape for useActionState forms: field errors, a form-level message and the submitted values to refill the form. */
export interface FormState<F extends string = string> {
  errors?: Partial<Record<F, string>>;
  message?: string;
  ok?: boolean;
  values?: Partial<Record<F, string>>;
}

/** A trimmed string field from FormData ("" when missing or a file). */
export function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? plainText(v).trim() : "";
}

/** First value of a search param. */
export function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

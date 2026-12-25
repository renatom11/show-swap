// "For whom, or a note" on a want or a set. Nobody but its owner ever sees one: no vendor, and no friend they share the want or set with.
import { ValidationError } from "./errors";

export const MAX_NOTE = 100;
export const cleanNote = (note: string): string => {
  const text = note.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (text.length > MAX_NOTE) throw new ValidationError(`Keep the note under ${MAX_NOTE} characters`);
  return text;
};
/** As a sentence, where it is read out. */
export const noteSaid = (note: string): string => (note ? `Your note: ${note}${/[.!?…]$/.test(note) ? "" : "."}` : "");

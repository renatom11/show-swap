// "Ask them before you go": the message that "Found a box of cards?" writes for one table, on its way to the field where it can be sent. It stays on this
// phone: in the memory of this tab, past a sign-up, and out of the address. Only pressing Send sends it. A browser that keeps nothing leaves the field empty.
const at = (vendor: number) => `found:${vendor}`;
/** Writes it down. */
export function boxNote(vendor: number, text: string): void {
  try { sessionStorage.setItem(at(vendor), text); } catch { /* No room, or not allowed. */ }
}
export function readBoxNote(vendor: number): string {
  try { return sessionStorage.getItem(at(vendor)) ?? ""; } catch { return ""; }
}
export function dropBoxNote(vendor: number): void {
  try { sessionStorage.removeItem(at(vendor)); } catch { /* The same. */ }
}

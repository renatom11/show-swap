// The table of the round, kept on the phone: a page that is opened again without signal can still say where to sit. Only what the
// person was told themselves, no names besides the one to start with, until the round is over or they sign out.
const KEY = "showswap-night-table";
export interface KeptTable { path: string; who: number; table: number; round: number; start: string; /** On this phone's clock. */ until: number }

export function keepTable(t: KeptTable | null): void {
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch { /* private mode: then there is nothing to come back to */ }
}
export function keptTable(path: string, now = Date.now()): KeptTable | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptTable | null;
    return t && t.path === path && t.until > now ? t : null;
  } catch {
    return null;
  }
}
/** Signed out (null), or somebody else on this phone. */
export function dropTableOfOthers(who: number | null): void {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptTable | null;
    if (t && t.who !== who) localStorage.removeItem(KEY);
  } catch {}
}

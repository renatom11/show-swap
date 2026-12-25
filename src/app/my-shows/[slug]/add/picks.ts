// What a vendor ticked on "Add cards to the case" and has not saved, as text on their phone (src/components/typed.tsx). Pure.
// Only numbers of cards. The page asks for those it shows, and it shows no card that was sold, taken out or is in the case: such a one is never ticked again.
export interface Picks {
  /** Ticked one by one, whatever was searched for. */
  on: number[];
  /** "Select all": of which search, how many there were, and the ones unticked since. */
  all?: { view: string; total: number; except: number[] };
}
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => Number.isSafeInteger(n) && n > 0) : []);
export function readPicks(text: string): Picks {
  try {
    const p = JSON.parse(text || "{}") as Partial<Picks> | null, all = p?.all;
    return { on: ids(p?.on), ...(all && typeof all.view === "string" && typeof all.total === "number" && { all: { view: all.view, total: all.total, except: ids(all.except) } }) };
  } catch {
    return { on: [] };
  }
}
export const picksText = (p: Picks): string => (p.on.length || p.all ? JSON.stringify(p) : "");
/** What stands ticked in this view: with `all` on, everything but `picked`. More cards than when "Select all" was tapped: nobody has seen those, so it is off. */
export function picksIn(p: Picks, view: string, total: number, shown: readonly number[]): { all: boolean; picked: Set<number> } {
  if (p.all?.view === view && p.all.total === total) return { all: true, picked: new Set(p.all.except) };
  const here = new Set(shown);
  return { all: false, picked: new Set(p.on.filter((id) => here.has(id))) };
}
/** They were added: those ticks are over, and the ones made in another search stay. */
export const without = (p: Picks, sent: readonly number[] | "all"): Picks => (sent === "all" ? { on: p.on } : { on: p.on.filter((id) => !sent.includes(id)) });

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
/** The view of the whole collection. */
const WHOLE = "||false";
/** What stands ticked in this view: with `all` on, everything but `picked`. `others`: ticked in another search, and added with them; in a view that shows every card there is, a tick without its card is over. More cards than when "Select all" was tapped: nobody has seen those, so it is off. */
export function picksIn(p: Picks, view: string, total: number, shown: readonly number[]): { all: boolean; picked: Set<number>; others: number[] } {
  const here = new Set(shown), all = p.all?.view === view && p.all.total === total;
  const others = view === WHOLE && (all || shown.length === total) ? [] : p.on.filter((id) => !here.has(id));
  return { all, picked: new Set(all ? p.all!.except : p.on.filter((id) => here.has(id))), others };
}
/** "Select all", on or off: with every card of the view on the page they are ticked one by one, so that they are still ticked in the next search. Ticks from other searches stay. */
export function tickAll(p: Picks, on: boolean, view: string, total: number, shown: readonly number[]): Picks {
  const all = { view, total, except: [] }, long = on && shown.length < total;
  const { others } = picksIn({ on: p.on, ...(long && { all }) }, view, total, shown);
  return !on ? { on: others } : long ? { on: others, all } : { on: [...others, ...shown] };
}
/** They were added: those ticks are over. */
export const without = (p: Picks, sent: readonly number[] | "all"): Picks => (sent === "all" ? { on: [] } : { on: p.on.filter((id) => !sent.includes(id)) });

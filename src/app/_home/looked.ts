// The cards somebody looked for in the hall at the top of the page, for the want list further down. Only in this tab, never sent.
let looked: readonly string[] = [];
const heard = new Set<() => void>();
const NONE: readonly string[] = [];
const MOST = 4;

export function lookedFor(name: string): void {
  if (looked[0] === name) return;
  looked = [name, ...looked.filter((n) => n !== name)].slice(0, MOST);
  heard.forEach((f) => f());
}
export const onLooked = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
export const readLooked = () => looked;
export const readNone = () => NONE;

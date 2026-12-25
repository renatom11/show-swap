// A shop with several tables types them all in the one booth field: "E01, E02, E03". Then each of its cards can say which table it is on
// (show_cards.at_table, src/lib/data/which-table.ts). For everybody else nothing here says anything: a booth stays what was typed.
// Pure functions, safe to import in the browser.
import { boothKey, isNoBooth } from "@/lib/floormap";
import { dayText, showPhase } from "@/lib/format";

/** Of a card in SQL: its own table when that was said, otherwise the whole booth field. Aliases as in CASE_SELECT. */
export const CARD_BOOTH = "iif(sc.at_table = '', sv.booth, sc.at_table)";

const MOST = 12;
/** "E01", "12", "B-14", "12A": what one table is called. */
const ONE = /^\p{L}{0,3}[ -]?\d{1,4}\p{L}?$/u;
const NAMED = /^(?:BOOTHS?|TABLES?|TBLS?|STANDS?|SPACES?|SPOTS?|NO\.?|NUMBER|#)[ .#]*/;

const known = new Map<string, readonly string[]>();
/** The tables that a booth field names, when it names two or more. [] for one table, for none, and for anything that is not surely a list of them. */
export function tablesOf(booth: string): readonly string[] {
  let had = known.get(booth);
  if (!had) {
    if (known.size > 2000) known.clear();
    known.set(booth, (had = read(booth)));
  }
  return had;
}
function read(booth: string): string[] {
  const out = new Map<string, string>(), text = booth.normalize("NFKC").toUpperCase().replace(/\(.*?\)/g, " ");
  // "3/14" is one booth in many halls, "12/13" are two.
  const pair = /^\s*(\d+)\/(\d+)\s*$/.exec(text);
  if (pair && Math.abs(Number(pair[1]) - Number(pair[2])) > 5) return [];
  let prefix = "";
  const add = (t: string) => { const key = boothKey(t); if (!out.has(key)) out.set(key, t); };
  for (const part of text.split(/[,;&+/]|\bAND\b|\bOR\b/)) {
    let one = part.trim().replace(NAMED, "").trim();
    // "B14-B16"
    const run = /^(\p{L}{1,3})(\d{1,4}) ?[-–] ?\1(\d{1,4})$/u.exec(one);
    if (run && Number(run[3]) > Number(run[2]) && Number(run[3]) - Number(run[2]) < MOST) {
      for (let n = Number(run[2]); n <= Number(run[3]); n++) add(run[1] + String(n).padStart(run[2].length, "0"));
      prefix = run[1];
      continue;
    }
    if (!ONE.test(one)) continue;
    // "B14 & 15"
    if (/^\d/.test(one)) one = prefix + one;
    prefix = /^\p{L}+/u.exec(one)?.[0] ?? prefix;
    add(one);
  }
  return out.size > 1 && out.size <= MOST ? [...out.values()] : [];
}

/** The table of this shop that somebody named, as its booth field writes it. "" for none of them, or when it has only one. */
export function tableIn(booth: string, said: string): string {
  const key = boothKey(said);
  return (key && tablesOf(booth).find((t) => boothKey(t) === key)) || "";
}

const either = (tables: readonly string[]) => `${tables.slice(0, -1).join(", ")} or ${tables[tables.length - 1]}`;
/** For a vendor only, about a card of their own: which of a dozen lines of it this is, and where to reach for it. "SKU-10027 · Table E02 · Binder 2". Their file's own place ("Binder 2") is said when they have several tables. */
export function whichOfMine(booth: string, table: string, mark?: { sku?: string; place?: string }): string {
  const several = Boolean(table) || tablesOf(booth).length > 0;
  return [mark?.sku, table ? `Table ${table}` : several && "Table not said", several && mark?.place].filter(Boolean).join(" · ");
}
/** Where a card is, as it is written beside it: "E02", or "E01, E02 or E03, ask there" as long as its shop has not said which. */
export function cardTable(booth: string): string {
  const all = tablesOf(booth);
  return all.length ? `${either(all)}, ask there` : booth;
}

// A walk stops at a table. A shop is one stop under its own number (show_vendors.id) until its cards say which table they are on: then each
// table is a stop, and the number of that stop has the shop's in it.
const SHOP = 2 ** 32;
export function stopAt(showVendorId: number, table: string): number {
  if (!table) return showVendorId;
  let h = 0;
  for (const c of boothKey(table)) h = (h * 31 + c.charCodeAt(0)) % 65_521;
  return showVendorId + (h + 1) * SHOP;
}
/** The shop of a stop. */
export const shopOf = (stop: number): number => stop % SHOP;
/** Where to ask, inside a sentence: "booth B18", or "the table" when that is not one number. */
export const askAt = (booth: string): string => (isNoBooth(booth) || tablesOf(booth).length ? "the table" : `booth ${booth}`);
/** "Great Lakes Expo, Jan 18, booth A04". The day is left out while the show is on: "Great Lakes Expo, booth A04". */
export function whereWhen(show: string, at: { starts_on: string; ends_on: string; timezone?: string | null; booth: string }): string {
  return [show, showPhase(at) === "live" ? "" : dayText(at.starts_on), isNoBooth(at.booth) ? "" : `booth ${cardTable(at.booth)}`].filter(Boolean).join(", ");
}

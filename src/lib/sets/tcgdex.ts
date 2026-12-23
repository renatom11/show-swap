// Card names of an English Pokemon set from TCGdex (free, no key). Only ever called after a page has gone out.
// Docs: https://tcgdex.dev/reference/set
import { memo, requestJson } from "@/lib/pricing/http";
import { GALLERIES, parseNumber, pokemonSetKey, splitKey } from "./identify";

const API = "https://api.tcgdex.net/v2/en";

interface SetBrief { id: string; name: string; cardCount?: { official?: number } }
interface FullSet extends SetBrief { cards?: { localId: string; name: string }[] }
export interface SetList { name: string; official: number | null; cards: Record<string, string> }

const sets = memo<SetBrief[]>(24 * 3600_000, 1);
export const clearSetListCache = () => sets.clear();

/** Only these can be looked up: the service is asked in English. */
export const canLookUp = (key: string) => key.startsWith("pokemon:");

/** Null when TCGdex does not know the set, or knows several by that name and `total` does not settle it. Throws when it is down. */
export async function fetchSetList(key: string, total: number | null): Promise<SetList | null> {
  if (!canLookUp(key)) return null;
  const [base, gallery] = splitKey(key);
  const wanted = base.slice("pokemon:".length);
  const all = await sets.get("sets", async () => (await requestJson<SetBrief[]>(`${API}/sets`)) ?? []);
  const named = (name: string) => all.filter((s) => pokemonSetKey(s.name) === name);
  // Some galleries are a set of their own there, others sit inside the main set.
  const own = GALLERIES[gallery] ? named(`${wanted} ${GALLERIES[gallery].toLowerCase()}`) : [];
  let found = own.length ? own : named(wanted);
  if (found.length > 1 && total) found = found.filter((s) => s.cardCount?.official === total);
  if (found.length !== 1) return null;
  const full = await requestJson<FullSet>(`${API}/sets/${encodeURIComponent(found[0].id)}`);
  if (!full?.cards?.length) return null;
  const cards: Record<string, string> = {};
  for (const c of full.cards) {
    const n = parseNumber(String(c.localId));
    if (!n || (gallery ? n.prefix !== gallery : Object.hasOwn(GALLERIES, n.prefix))) continue;
    cards[n.slot] ??= String(c.name).slice(0, 80);
  }
  const count = Object.keys(cards).length;
  if (!count) return null;
  return { name: full.name, official: gallery ? count : full.cardCount?.official || null, cards };
}

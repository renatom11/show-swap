// TCGplayer's own catalogue and market prices for every game, as republished once a day by tcgcsv.com.
// Docs and usage rules: https://tcgcsv.com/docs (cache, identify yourself, pause between requests).
import {
  baseName, choosePrinting, finishOf, languageOf, norm, numberKey, printingKey, sameName, sameNumber, setKey, specialsDiffer, tokens,
} from "../cardtext";
import { memo, requestJson } from "../http";
import type { PriceableCard } from "../types";
import type { TcgPrice } from "./tcgplayer";

const API = "https://tcgcsv.com/tcgplayer";
// The files change once a day; a set is downloaded at most that often and shared by every card in it.
const TTL = 23 * 3600_000;

interface Envelope<T> { success: boolean; results: T[] }
interface Group { groupId: number; name: string; abbreviation?: string | null }
interface RawProduct { productId: number; name: string; url: string; extendedData?: { name: string; value: string }[] }
interface RawPrice { productId: number; marketPrice: number | null; subTypeName: string }
interface Product { name: string; number: string; url: string; market: Map<string, number> }

const groups = memo<Group[]>(TTL, 20);
const products = memo<Product[]>(TTL, 80);
export const clearTcgcsvCache = () => { groups.clear(); products.clear(); };

async function results<T>(path: string): Promise<T[]> {
  const body = await requestJson<Envelope<T>>(`${API}/${path}`);
  if (body && !Array.isArray(body.results)) throw new Error("tcgcsv.com sent an unexpected answer");
  return body?.results ?? [];
}

function loadProducts(categoryId: number, groupId: number): Promise<Product[]> {
  return products.get(`${categoryId}/${groupId}`, async () => {
    const [list, prices] = await Promise.all([
      results<RawProduct>(`${categoryId}/${groupId}/products`), results<RawPrice>(`${categoryId}/${groupId}/prices`),
    ]);
    const byId = new Map<number, Map<string, number>>();
    for (const p of prices) {
      if (typeof p.marketPrice !== "number" || p.marketPrice <= 0) continue;
      if (!byId.has(p.productId)) byId.set(p.productId, new Map());
      byId.get(p.productId)!.set(printingKey(p.subTypeName), p.marketPrice);
    }
    // Cards have a number or at least a rarity; sealed boxes and packs have neither.
    return list.flatMap((p) => {
      const field = (name: string) => p.extendedData?.find((d) => d.name === name)?.value ?? "";
      const number = field("Number");
      return number || field("Rarity") ? [{ name: p.name, number, url: p.url, market: byId.get(p.productId) ?? new Map() }] : [];
    });
  });
}

const ART = /\b(alternate art|alt art|alternative art|parallel)\b/g;
const words = (s: string) => norm(s).replace(ART, "altart");
/** The bracketed parts of a listing name: "Umbreon VMAX (Alternate Art Secret)" -> ["altart secret"]. */
const notesOf = (name: string) => [...name.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => words(m[1]));

export async function tcgcsvPrice(card: PriceableCard, categoryId: number): Promise<TcgPrice | null> {
  if (languageOf(card) === "other") return null;
  const all = await groups.get(String(categoryId), () => results<Group>(`${categoryId}/groups`));
  const finish = finishOf(card);
  const text = words(`${card.name} ${card.set_name} ${card.variant}`);
  const wanted = setKey(card.set_name);
  // Base Set is split in two on TCGplayer: 1st Edition and Shadowless share a group of their own.
  const shadowless = wanted.startsWith("base set") && !/^base set 2/.test(wanted) && (finish.first || /\bshadowless\b/.test(text));
  let group = shadowless
    ? all.filter((g) => setKey(g.name) === "base set shadowless")
    : all.filter((g) => wanted && setKey(g.name) === wanted);
  if (!group.length && !wanted) {
    // No set given, but numbers like "OP01-024" and "LOB-EN001" carry the set code.
    const code = numberKey(card.card_number).split("-").slice(0, -1).join("");
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/([a-z])0+(?=\d)/, "$1");
    if (code) group = all.filter((g) => plain(g.abbreviation ?? "") === plain(code));
  }
  if (group.length !== 1) return null;

  const list = await loadProducts(categoryId, group[0].groupId);
  const candidates = list
    .map((p) => ({ ...p, notes: notesOf(p.name), listed: words(`${p.name} ${shadowless ? "shadowless" : ""}`) }))
    // Old Magic cards have no number: then the full name has to be the same.
    .filter((p) => (card.card_number.trim() && p.number
      ? sameNumber(card.card_number, p.number) && sameName(baseName(card.name), baseName(p.name))
      : sameName(baseName(card.name), baseName(p.name), true)))
    // Only the card's 1st edition implies shadowless, so that word is checked by the group choice above.
    .filter((p) => !specialsDiffer(shadowless ? `${text} shadowless` : text, p.listed));
  let match = candidates[0];
  if (candidates.length > 1) {
    // Same number twice: a plain card and its alternate versions. Take the one whose notes the card repeats.
    const scored = candidates.map((p) => {
      const notes = p.notes.filter((n) => !/^[a-z]*\d+$/.test(n));
      return { p, covered: notes.every((n) => tokens(n).every((t) => tokens(text).includes(t))), said: notes.length };
    }).filter((x) => x.covered);
    const most = Math.max(...scored.map((x) => x.said));
    const best = scored.filter((x) => x.said === most);
    // The card says it is an alternate version but no listing does: do not fall back to the plain one.
    if (best.length !== 1 || (most === 0 && /\baltart\b|\bfull art\b/.test(text))) return null;
    match = best[0].p;
  }
  const printing = match && choosePrinting(finish, [...match.market.keys()]);
  if (!printing) return null;
  return {
    dollars: match.market.get(printing)!,
    printing: shadowless && !finish.first ? printing.replace(/^unlimited/, "shadowless") : printing,
    url: match.url,
  };
}

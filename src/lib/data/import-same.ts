// The same collection from two apps, or from an app and a sheet: the import knows a card again by its key, and every app has keys of its
// own. Here the cards of a file that are not known yet are compared with everything the person has, by what is printed on the card.
import { getDb } from "@/lib/db";
import { baseName, finishOf, languageOf, numberKey, sameName, setKey, specialsDiffer, cardText } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import { gradeFromTitle, splitTitle } from "@/lib/importers/normalize";
import { sameCondition } from "@/lib/shape";
import { readWhole } from "@/lib/tables/card";
import { sportIn } from "@/lib/tables/line";
import { normCert } from "@/lib/scan/cert";
import type { ImportedCard } from "@/lib/importers/types";
import type { Card, CardSource } from "@/lib/types";
import { updateCard } from "./cards";
import { HANDED } from "./handed";
import { lentLocked } from "./lent-settle";
import { markKeeper } from "./shop-marks";
import { assertActive } from "./standing";
import { tx } from "./util";
import { followPlaces } from "./which-table";
import { goneCards, type OwnedRow } from "./import-match";

interface Look { card: PriceableCard; name: string; number: string; set: string; cert: string; condition: string }
type Text = Pick<ImportedCard, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "cert_number">;

function look(c: Text): Look {
  // A whole title in the name, as eBay has it: the number is in there.
  const title = c.card_number || c.set_name ? null : splitTitle(c.name);
  // A line from a list that was read before the set and the maker came out of the name.
  const line = c.set_name ? null : readWhole(title?.name ?? c.name, 200);
  const said = c.grader || c.grade ? {} : gradeFromTitle(c.name);
  const card: PriceableCard = { ...c, ...said, id: 0, source: "generic", market_cents: null };
  return { card, name: baseName(line?.set_name ? line.name : (c.set_name && sportIn(c.name)?.name) || (title?.name ?? c.name)), number: numberKey(c.card_number || title?.number || ""), set: setKey(c.set_name || line?.set_name || ""), cert: c.cert_number && normCert(c.cert_number), condition: c.condition };
}

const either = (a: string, b: string) => !a || !b || a === b;
function same(a: Look, b: Look): boolean {
  if (a.cert && b.cert) return a.cert === b.cert && either(a.card.grader, b.card.grader);
  if (a.card.grade !== b.card.grade || !either(a.card.grader, b.card.grader) || !(!a.condition || !b.condition || sameCondition(a.condition, b.condition))) return false;
  if (!sameName(a.name, b.name)) return false;
  const code = (s: string) => /^[a-z0-9]{1,4}$/.test(s); // "cmr" is short for a set and cannot be compared
  if (a.number && b.number) { if (a.number !== b.number || (a.set && b.set && !code(a.set) && !code(b.set) && !sameName(a.set, b.set))) return false; }
  else if (!a.set || a.set !== b.set || !sameName(a.name, b.name, true)) return false;
  const [f, g] = [finishOf(a.card), finishOf(b.card)];
  return f.first === g.first && f.reverse === g.reverse && languageOf(a.card) === languageOf(b.card) && !specialsDiffer(cardText(a.card), cardText(b.card));
}

/**
 * The keys of the cards in a file that the person has already, from somewhere else. `cards` as matchImport returned them, `owned` as
 * rowsByKey did. A card here stands for one entry of the file. What was sold or handed over does not count: this one is another copy.
 */
export function sameCards(userId: number, source: CardSource, owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[]): { keys: Set<string>; from: CardSource | null; /** Key -> cards.id of the one that is here. */ rows: Map<string, number> } {
  const keys = new Set<string>(), here = new Map<string, number>();
  const inFile = new Set(cards.map((c) => c.dedupe_key));
  const fresh = cards.filter((c) => !owned.has(c.dedupe_key));
  if (!fresh.length) return { keys, from: null, rows: here };
  const rows = (getDb().prepare(
    `SELECT c.id, c.source, c.dedupe_key, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.cert_number
     FROM cards c WHERE c.owner_id = ? AND c.quantity > 0 AND NOT ${HANDED("c")} AND (c.source <> ? OR c.source = 'generic') ORDER BY c.id`,
  ).all(userId, source) as (Text & { id: number; source: CardSource; dedupe_key: string })[]).filter((r) => r.source !== source || !inFile.has(r.dedupe_key));
  if (!rows.length) return { keys, from: null, rows: here };
  const gone = goneCards(userId);
  // By a word of the name and by the cert, so that not every card is compared with every other.
  const at = new Map<string, { look: Look; row: (typeof rows)[number] }[]>();
  const places = (l: Look) => [...new Set([l.cert && `#${l.cert}`, ...l.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => (l.number ? `${w} ${l.number}` : w))])].filter(Boolean);
  for (const row of rows) {
    if (gone.has(row.id)) continue;
    const l = look(row);
    for (const p of [...places(l), ...(l.number ? places({ ...l, number: "" }) : [])]) { const have = at.get(p); if (have) have.push({ look: l, row }); else at.set(p, [{ look: l, row }]); }
  }
  const used = new Set<number>();
  const from = new Map<CardSource, number>();
  for (const c of fresh) {
    const l = look(c);
    const find = (of: Look) => places(of).flatMap((p) => (at.get(p) ?? []).slice(0, 200)).find((o) => !used.has(o.row.id) && same(l, o.look));
    const hit = find(l) ?? (l.number ? find({ ...l, number: "" }) : undefined);
    if (!hit) continue;
    used.add(hit.row.id);
    keys.add(c.dedupe_key);
    here.set(c.dedupe_key, hit.row.id);
    from.set(hit.row.source, (from.get(hit.row.source) ?? 0) + 1);
  }
  return { keys, from: [...from].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, rows: here };
}

const EMPTY_ONLY = ["category", "set_name", "card_number", "year", "variant", "condition", "grader", "cert_number"] as const;
/** "Yes, the same cards": what the file knows and the card here does not say yet is written in. Nothing that is filled in changes, its name neither. */
export function fillSame(userId: number, cards: readonly ImportedCard[], rows: ReadonlyMap<string, number>): number {
  assertActive(userId);
  if (!rows.size) return 0;
  const db = getDb(), own = db.prepare("SELECT * FROM cards WHERE id = ? AND owner_id = ?"), lent = lentLocked(userId);
  return tx(() => {
    const keepMark = markKeeper(userId), moved: number[] = [];
    let n = 0;
    for (const c of cards) {
      const id = rows.get(c.dedupe_key), had = id !== undefined && !lent.has(id) ? (own.get(id, userId) as Card | undefined) : undefined;
      if (!had) continue;
      if ((c.sku || c.place) && keepMark(had.id, { sku: c.sku ?? "", place: c.place ?? "" })) moved.push(had.id);
      const add = EMPTY_ONLY.filter((f) => !had[f] && c[f] && !(f === "condition" && (had.grader || had.grade)));
      if (!add.length) continue;
      updateCard(userId, had.id, Object.fromEntries(add.map((f) => [f, c[f]])));
      n++;
    }
    followPlaces(userId, moved);
    return n;
  });
}

/**
 * The cards of the last import from this app that the new file does not have. `cards` as matchImport returned them, `here`: the rows that
 * sameCards found for others of them. Nothing is said when the two files have little in common.
 */
export function notInFile(owned: ReadonlyMap<string, OwnedRow>, cards: readonly ImportedCard[], here: Iterable<number> = []): { rows: OwnedRow[]; /** More than one in five: the file may be only a part of what they have. */ part: boolean } {
  const inFile = new Set(cards.map((c) => c.dedupe_key)), known = new Set(here);
  const rows = [...owned.values()].filter((r) => !r.handed && !r.gone && r.quantity !== 0);
  const out = rows.filter((r) => !inFile.has(r.dedupe_key) && !known.has(r.id));
  return { rows: out.length * 2 > rows.length ? [] : out, part: out.length * 5 > rows.length };
}

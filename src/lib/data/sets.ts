// "Finish my set": the sets a person is building and what is still missing, worked out from the collection they already
// have here. A card says which pocket it fills by itself ("4/102" = pocket 4 of 102), so the only things stored are which
// sets they chase, numbers they typed for sets whose cards do not say a count, and pockets ticked by hand.
import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import type { Card } from "@/lib/types";
import { MAX_CHECKLIST, compareSlots, parseChecklist, plainNumber, range, shortList } from "@/lib/sets/checklist";
import { baseName } from "@/lib/pricing/cardtext";
import { kindLabel, thingOfLine } from "@/lib/sell/kinds";
import { placeOfSet } from "@/lib/boxes/sets";
import { PRINTINGS, fitsPrinting, identify, printingOf, setLabel, splitKey, type Printing } from "@/lib/sets/identify";
import { saidSet } from "@/lib/sets/said";
import { canLookUp, fetchSetList, type SetList } from "@/lib/sets/tcgdex";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { MARKED_GONE } from "./handed";
import { MAX_NOTE, cleanNote } from "./note";
import { slotRows } from "./sheets";
import { assertOneOf, nowIso, tx } from "./util";

export const MAX_CHASES = 50;

export interface SetChase {
  id: number; user_id: number; set_key: string; name: string; total: number | null; checklist: string;
  printing: Printing; secrets: number; status: "on" | "off"; note: string; created_at: string;
}
export interface SlotCard extends Card { set_key: string; slot: string; total: number | null }

/** One set with everything known about it worked out. */
export interface BuiltSet {
  id: number; user_id: number; key: string; name: string; category: string;
  /** The count printed on its cards. Null when they do not say. */
  total: number | null;
  /** Every pocket, in binder order. Null: they still have to say which numbers are in it. */
  slots: string[] | null;
  /** Filled pockets. Null = ticked by hand, with no card in the collection. */
  have: Map<string, SlotCard | null>;
  missing: string[];
  /** Cards of theirs from this set that are in no pocket: secret rares, or numbers they left out. */
  extras: SlotCard[];
  /** Pockets that are empty only because their copy is another printing: slot -> its variant. */
  otherPrinting: Map<string, string>;
  printing: Printing;
  checklist: string;
  secrets: boolean;
  /** How many cards above the count are known. 0 hides that choice. */
  secretCount: number;
  /** Only where its owner asks for their own sets: builtSetsOf() leaves it out, since friends and vendors get what comes of those. */
  note?: string;
}
const withNotes = (chases: readonly SetChase[], sets: readonly BuiltSet[]): BuiltSet[] => sets.map((s, i) => (chases[i].note ? { ...s, note: chases[i].note } : s));

/** A card of somebody's that is still theirs. */
export const STILL_OWNED = `c.quantity > 0 AND NOT (c.quantity <= 1 AND ${MARKED_GONE("c")})`;

function ownedCards(userId: number): SlotCard[] {
  return getDb()
    .prepare(
      `SELECT c.*, k.set_key AS set_key, k.slot AS slot, k.total AS total FROM cards c JOIN card_slots k ON k.card_id = c.id
       WHERE c.owner_id = ? AND k.set_key <> '' AND ${STILL_OWNED} ORDER BY c.id`,
    )
    .all(userId) as SlotCard[];
}
/** The same for many people, only from these sets. */
export function ownedInSets(userIds: readonly number[], keys: readonly string[]): SlotCard[] {
  return slotRows<SlotCard>("owned in sets",
    `SELECT c.*, k.set_key AS set_key, k.slot AS slot, k.total AS total FROM card_slots k JOIN cards c ON c.id = k.card_id
     WHERE k.set_key IN (SELECT value FROM json_each(?)) AND c.owner_id IN (SELECT value FROM json_each(?)) AND ${STILL_OWNED}`,
    JSON.stringify(keys), JSON.stringify(userIds),
  ).map((c) => ({ ...c }));
}

function groupBy<T, K>(items: readonly T[], key: (t: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const i of items) {
    const at = out.get(key(i));
    if (at) at.push(i);
    else out.set(key(i), [i]);
  }
  return out;
}
function mostCommon<T>(items: readonly T[]): T | null {
  let best: T | null = null, n = 0;
  for (const [k, v] of groupBy(items, (i) => i)) if (v.length > n) [best, n] = [k, v.length];
  return best;
}
/** A mislabelled card or two does not change the size of a set: the count most of its cards carry wins. */
const totalOf = (cards: readonly SlotCard[]) => mostCommon(cards.flatMap((c) => (c.total === null ? [] : [c.total])));

type Lists = Map<string, SetList>;
function storedLists(keys: readonly string[]): Lists {
  const rows = getDb()
    .prepare("SELECT set_key, name, official, cards FROM set_lists WHERE cards <> '{}' AND set_key IN (SELECT value FROM json_each(?))")
    .all(JSON.stringify(keys)) as { set_key: string; name: string; official: number | null; cards: string }[];
  const out: Lists = new Map();
  for (const r of rows) {
    try {
      out.set(r.set_key, { name: r.name, official: r.official, cards: JSON.parse(r.cards) });
    } catch { /* an unreadable list is no list */ }
  }
  return out;
}
/** A list that counts the set differently from the cards themselves is about another set. */
const agreeing = (list: SetList | undefined, total: number | null) => (list && (total === null || list.official === null || list.official === total) ? list : undefined);

function build(chase: SetChase, owned: readonly SlotCard[], anyList: SetList | undefined, ticks: readonly string[]): BuiltSet {
  const known = chase.total ?? totalOf(owned);
  const list = agreeing(anyList, known);
  const [, gallery] = splitKey(chase.set_key);
  const listed = Object.keys(list?.cards ?? {});
  // Promos are numbered with letters all through, so their count says nothing about plain numbers.
  const total = known ?? (gallery || listed.some((s) => plainNumber(s) !== null) ? list?.official ?? null : null);
  const typed = chase.checklist ? parseChecklist(chase.checklist).slots : undefined;
  const main = typed ?? (total !== null ? range(gallery, 1, Math.min(total, MAX_CHECKLIST)) : listed.length ? [...listed].sort(compareSlots) : null);
  const above = total === null || typed || gallery ? [] : listed.filter((s) => (plainNumber(s) ?? 0) > total);
  const slots = main && chase.secrets ? [...main, ...above.sort(compareSlots)] : main;

  const cards = owned.filter((c) => c.total === null || total === null || c.total === total);
  const have = new Map<string, SlotCard | null>();
  const otherPrinting = new Map<string, string>();
  const extras: SlotCard[] = [];
  const pockets = new Set(slots ?? cards.map((c) => c.slot));
  for (const c of cards) {
    if (!pockets.has(c.slot)) extras.push(c);
    else if (!fitsPrinting(c.variant, chase.printing)) otherPrinting.set(c.slot, c.variant || "another printing");
    else if (!have.has(c.slot)) have.set(c.slot, c);
  }
  for (const s of ticks) if (pockets.has(s) && !have.has(s)) have.set(s, null);
  for (const s of have.keys()) otherPrinting.delete(s);
  return {
    id: chase.id, user_id: chase.user_id, key: chase.set_key, name: chase.name, category: cards[0]?.category ?? (chase.set_key.startsWith("pokemon") ? "Pokemon" : ""),
    total, slots, have, missing: (slots ?? []).filter((s) => !have.has(s)),
    extras: extras.sort((a, b) => compareSlots(a.slot, b.slot)), otherPrinting,
    printing: chase.printing, checklist: chase.checklist, secrets: chase.secrets === 1, secretCount: above.length,
  };
}

function buildAll(chases: readonly SetChase[], owned: readonly SlotCard[]): BuiltSet[] {
  if (!chases.length) return [];
  const lists = storedLists(chases.map((c) => c.set_key));
  const ticks = groupBy(
    getDb().prepare("SELECT chase_id, slot FROM set_ticks WHERE chase_id IN (SELECT value FROM json_each(?))").all(JSON.stringify(chases.map((c) => c.id))) as { chase_id: number; slot: string }[],
    (t) => t.chase_id,
  );
  const cards = groupBy(owned, (c) => `${c.owner_id}|${c.set_key}`);
  return chases.map((c) => build(c, cards.get(`${c.user_id}|${c.set_key}`) ?? [], lists.get(c.set_key), (ticks.get(c.id) ?? []).map((t) => t.slot)));
}

/** The sets these people are building, for the data layer only: nothing here may be shown to anybody but their owner. */
export function builtSetsOf(chases: readonly SetChase[]): BuiltSet[] {
  if (!chases.length) return [];
  return buildAll(chases, ownedInSets([...new Set(chases.map((c) => c.user_id))], [...new Set(chases.map((c) => c.set_key))]));
}
/** The same sets as they would be with these cards instead of the ones they have now (./day: before and after a show). */
export function builtSetsWith(chases: readonly SetChase[], owned: readonly SlotCard[]): BuiltSet[] {
  return buildAll(chases, owned);
}
export function myBuiltSets(userId: number): BuiltSet[] {
  const chases = getDb().prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' ORDER BY id").all(userId) as SetChase[];
  return withNotes(chases, builtSetsOf(chases));
}

export interface FoundSet { key: string; name: string; total: number | null; have: number; category: string }
export interface MySets {
  chasing: BuiltSet[];
  /** They look like they are working on these. */
  suggested: FoundSet[];
  /** Every other set they own a card from, sets they waved away included. */
  others: FoundSet[];
}

/** Enough of a set to be more than a stray card or two. */
const working = (s: FoundSet) => s.have >= 3 && (s.total ? s.have / s.total >= 0.08 : s.have >= 5);

export function listMySets(userId: number): MySets {
  const owned = ownedCards(userId);
  const chases = putRight(userId);
  const status = new Map(chases.map((c) => [c.set_key, c.status]));
  const groups = groupBy(owned.filter((c) => status.get(c.set_key) !== "on"), (c) => c.set_key);
  const lists = storedLists([...groups.keys()]);
  const found = [...groups].map(([key, cards]): FoundSet => {
    const total = totalOf(cards) ?? lists.get(key)?.official ?? null;
    const slots = new Set(cards.filter((c) => total === null || c.total === null || c.total === total).map((c) => c.slot));
    const have = total === null || splitKey(key)[1] ? slots.size : [...slots].filter((s) => (plainNumber(s) ?? total + 1) <= total).length;
    return { key, total, have, name: nameFrom(key, cards), category: cards[0].category };
  });
  found.sort((a, b) => (b.total ? b.have / b.total : 0) - (a.total ? a.have / a.total : 0) || b.have - a.have || a.name.localeCompare(b.name));
  const suggested = found.filter((s) => working(s) && status.get(s.key) !== "off").slice(0, 6);
  const on = chases.filter((c) => c.status === "on");
  return { chasing: withNotes(on, buildAll(on, owned)), suggested, others: found.filter((s) => !suggested.includes(s)) };
}
/** Their sets, with those that were saved as "65 Topps FB" before such a name was understood and found nothing: they are the right set now, or join it. */
function putRight(userId: number): SetChase[] {
  const db = getDb(), all = () => db.prepare("SELECT * FROM set_chases WHERE user_id = ? ORDER BY id").all(userId) as SetChase[], had = all();
  let changed = false;
  for (const c of had) {
    if (!/^(?:other:|[a-z ]+::)/.test(c.set_key) || !saidSet(c.name).sport) continue;
    const { key, name } = readSet(userId, c.name);
    if (!key || key === c.set_key) continue;
    const there = db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND set_key = ?").get(userId, key) as SetChase | undefined;
    if (there && c.status !== "on") continue;
    changed = true;
    if (there) joinSets(there, c);
    else db.prepare("UPDATE set_chases SET set_key = ?, name = ? WHERE id = ?").run(key, name, c.id);
  }
  return changed ? all() : had;
}
/** Two lists of missing numbers for one set. "" is the whole set, and stays that. */
const bothLists = (a: string, b: string): string => (a && b ? listOf([...new Set([a, b].flatMap((l) => parseChecklist(l).slots ?? []))]) : "");
/** "45" alone would be read as 1 to 45. */
const listOf = (slots: string[]): string => (slots.length === 1 && plainNumber(slots[0]) !== null ? `${slots[0]}-${slots[0]}` : shortList(slots));
const bothNotes = (a: string, b: string): string => { const both = a && b && a.toLowerCase() !== b.toLowerCase() ? `${a}; ${b}` : a || b; return both.length > MAX_NOTE ? a : both; };
/** `c` is the same set as `into` under an older name: one list with the numbers of both, and what was ticked in either. */
function joinSets(into: SetChase, c: SetChase): void {
  const db = getDb();
  tx(() => {
    if (into.status === "on") db.prepare("UPDATE set_chases SET checklist = ?, note = ? WHERE id = ?").run(!c.checklist ? into.checklist : bothLists(into.checklist, c.checklist), bothNotes(into.note, c.note), into.id);
    else {
      // They had stopped that one: what they build is this list.
      db.prepare("DELETE FROM set_ticks WHERE chase_id = ?").run(into.id);
      db.prepare("UPDATE set_chases SET status = 'on', checklist = ?, note = ? WHERE id = ?").run(c.checklist, c.note, into.id);
    }
    db.prepare("INSERT OR IGNORE INTO set_ticks (chase_id, slot, at) SELECT ?, slot, at FROM set_ticks WHERE chase_id = ?").run(into.id, c.id);
    notShown(c.user_id, c.id);
    db.prepare("DELETE FROM set_chases WHERE id = ?").run(c.id);
  });
}
/** Friends they walk a show with (./hunt) stop seeing its numbers, also if it is built again one day. */
const notShown = (userId: number, chaseId: number) =>
  void getDb().prepare("UPDATE hunt_people SET sets = json_remove(sets, ?) WHERE user_id = ? AND sets <> '{}'").run(`$."${chaseId}"`, userId);
const nameFrom = (key: string, cards: readonly Pick<Card, "set_name" | "year">[]) =>
  (mostCommon(cards.map((c) => setLabel(key, c.set_name, c.year))) ?? key).slice(0, 80);

function myChase(userId: number, chaseId: number): SetChase {
  const c = getDb().prepare("SELECT * FROM set_chases WHERE id = ?").get(chaseId) as SetChase | undefined;
  if (!c) throw new NotFoundError("That set is not on your list");
  if (c.user_id !== userId) throw new NotAllowedError("That set belongs to someone else");
  return c;
}

/** Cards of this set anybody can see: the ones in a show case. */
const publicCards = (key: string) =>
  slotRows<Pick<SlotCard, "id" | "set_name" | "year" | "category" | "total" | "slot" | "name" | "variant">>("set in cases",
    `SELECT c.id AS id, c.set_name AS set_name, c.year AS year, c.category AS category, k.total AS total, k.slot AS slot, c.name AS name, c.variant AS variant
     FROM card_slots k JOIN cards c ON c.id = k.card_id WHERE k.set_key = ? AND EXISTS (SELECT 1 FROM show_cards sc WHERE sc.card_id = c.id)`, key,
  );

/** "I'm building this." Any set they own a card from, or one that is in a case somewhere. */
export function startSet(userId: number, key: string): SetChase {
  const db = getDb();
  const mine = db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND set_key = ?").get(userId, key) as SetChase | undefined;
  if (mine?.status === "on") return mine;
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM set_chases WHERE user_id = ? AND status = 'on'").get(userId) as { n: number };
  if (n >= MAX_CHASES) throw new ValidationError(`You can build ${MAX_CHASES} sets at a time. Stop one to make room`);
  if (mine) db.prepare("UPDATE set_chases SET status = 'on' WHERE id = ?").run(mine.id);
  else {
    const own = ownedInSets([userId], [key]);
    const cards = own.length ? own : (publicCards(key) as SlotCard[]);
    if (!key || !cards.length) throw new NotFoundError("Nobody has a card from that set here yet");
    db.prepare("INSERT INTO set_chases (id, user_id, set_key, name, total, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(nextNumber("set_chases"), userId, key, nameFrom(key, cards), totalOf(cards), nowIso());
  }
  return db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND set_key = ?").get(userId, key) as SetChase;
}

/** "Not this one", for a suggestion. */
export function waveAwaySet(userId: number, key: string): void {
  const own = ownedInSets([userId], [key]);
  if (!own.length) throw new NotFoundError("You have no card from that set");
  getDb()
    .prepare("INSERT INTO set_chases (id, user_id, set_key, name, total, status, created_at) VALUES (?, ?, ?, ?, ?, 'off', ?) ON CONFLICT (user_id, set_key) DO UPDATE SET status = 'off'")
    .run(nextNumber("set_chases"), userId, key, nameFrom(key, own), totalOf(own), nowIso());
}
/** Stop building it. What was ticked is kept, in case they pick it up again. */
export function stopSet(userId: number, chaseId: number): void {
  const { id } = myChase(userId, chaseId);
  getDb().prepare("UPDATE set_chases SET status = 'off' WHERE id = ?").run(id);
  notShown(userId, id);
}

export interface ReadSet { /** "" when the name says nothing. */ key: string; name: string; /** Some card of it is theirs or in a case, or its list is known. */ known: boolean; /** Said before it is saved. "" when we know which set that is. */ ask: string }
const SPORT_KEYS = ["football", "baseball", "basketball", "hockey"];
const keyOfSet = (category: string, set_name: string, year: number | null, slot: string) => identify({ name: "", category, set_name, card_number: slot, year, variant: "", condition: "", grader: "", grade: "", cert_number: "" })?.set_key ?? "";
/** Some card of it is theirs or in a case, or its list is known. */
const isKnown = (userId: number, key: string) => key !== "" && (publicCards(key).length > 0 || ownedInSets([userId], [key]).length > 0 || storedLists([key]).size > 0);
/** The sports this set ("1971 Topps") is known in here. */
export const sportsKnown = (userId: number, bare: string, year: number | null, slot = "1"): string[] => SPORT_KEYS.filter((sport) => isKnown(userId, keyOfSet(sport, bare, year, slot)));
/** Which set somebody means who writes "65 Topps FB". */
export function readSet(userId: number, typed: string, slot = "1"): ReadSet {
  const said = saidSet(typed), name = said.name.slice(0, 80);
  const thing = thingOfLine("", name), listed = !said.sports && placeOfSet({ category: "Pokemon", set_name: name, year: null }).at > 0;
  const keyIn = (category: string, set_name: string) => keyOfSet(category, set_name, said.year, slot);
  if (said.sports && !said.sport) {
    // "71 Topps": the one sport there are cards of.
    const bare = name.replace(/\bbb\b/i, "").replace(/\s+/g, " ").trim(), are = sportsKnown(userId, bare, said.year, slot);
    if (are.length === 1) return { key: keyIn(are[0], bare), name: `${bare} ${are[0]}`, known: true, ask: "" };
    return { key: keyIn(kindLabel(thing.kinds.find((k) => !k.includes(":")) ?? ""), name), name, known: false, ask: `Write the sport too, like “${bare} baseball”: without it we can’t find the cards.` };
  }
  const key = keyIn(listed || thing.kinds.some((k) => k.startsWith("pokemon")) ? "Pokemon" : kindLabel(said.sport || (thing.kinds.find((k) => !k.includes(":")) ?? "")), name), known = listed || isKnown(userId, key);
  return { key, name, known, ask: known || (said.sports && said.only) ? "" : `We know no set or card called “${name}”: look at how a card spells it, or save it as it is.` };
}

/**
 * A list of missing numbers for a set they may own nothing of: the numbers are the whole set as far as ShowSwap knows, and nothing is said
 * about the others. `text` may be what "Copy my missing list" gives: then its line of numbers is taken. For a set they build already the numbers join
 * its list, and `added` says how many of them were new there.
 */
export function addMissingList(userId: number, input: { name: string; numbers: string; note?: string }): SetChase & { added?: number } {
  const note = cleanNote(input.note ?? "");
  const typed = saidSet(input.name).name.slice(0, 80);
  if (!typed) throw new ValidationError("Which set is it? Write its name, like Evolving Skies");
  let slots: string[] | undefined, error = "";
  for (const line of [input.numbers, justNumbers(input.numbers), ...input.numbers.split("\n")].map(oneNumber)) {
    const read = parseChecklist(line);
    if (read.slots) { slots = read.slots; break; }
    error ||= read.error;
  }
  if (!slots) throw new ValidationError(input.numbers.trim() ? error : "Which numbers are you missing? Write them like 4, 17, 23-30");
  const { key, name } = readSet(userId, typed, slots[0]), db = getDb();
  if (!key) throw new ValidationError("Write the name of the set as it stands on its cards");
  const checklist = listOf(slots);
  putRight(userId);
  const had = db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND set_key = ?").get(userId, key) as SetChase | undefined;
  if (had?.status === "on") return tx(() => {
    const set = builtSetsOf([had])[0], before = new Set(set.missing);
    db.prepare("UPDATE set_chases SET checklist = ?, note = ? WHERE id = ?").run(set.slots ? bothLists(had.checklist, checklist) : checklist, bothNotes(had.note, note), had.id);
    // They say that it is missing, whatever was ticked before.
    for (const slot of slots) db.prepare("DELETE FROM set_ticks WHERE chase_id = ? AND slot = ?").run(had.id, slot);
    const now = myChase(userId, had.id);
    return { ...now, added: builtSetsOf([now])[0].missing.filter((s) => !before.has(s)).length };
  });
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM set_chases WHERE user_id = ? AND status = 'on'").get(userId) as { n: number };
  if (n >= MAX_CHASES) throw new ValidationError(`You can build ${MAX_CHASES} sets at a time. Stop one to make room`);
  tx(() => {
    // Ticks from the last time would leave holes in a list that says what is missing.
    if (had) db.prepare("DELETE FROM set_ticks WHERE chase_id = ?").run(had.id);
    db.prepare("INSERT INTO set_chases (id, user_id, set_key, name, total, checklist, note, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?) ON CONFLICT (user_id, set_key) DO UPDATE SET status = 'on', checklist = excluded.checklist, note = excluded.note")
      .run(nextNumber("set_chases"), userId, key, setLabel(key, name, null), checklist, note, nowIso());
  });
  return db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND set_key = ?").get(userId, key) as SetChase;
}
/** "122 Namath, 69 Jim Brown": the numbers. Only where every piece has one, and not in what "Copy my missing list" gives. */
function justNumbers(text: string): string {
  const pieces = text.split(/[,;\n]/).filter((p) => p.trim());
  if (text.includes(":") || !pieces.every((p) => /\d/.test(p))) return "";
  return pieces.map((p) => p.replace(/(?<![\p{L}\d])(?!(?:to|through|thru|and|not|except|excluding|without|minus|no|nos|missing|plus|also|or|for)\b)\p{L}[\p{L}.'’-]*(?![\p{L}\d])/giu, " ").trim()).join("\n");
}
const oneNumber = (text: string) => text.trim().replace(/^#?(\d+)$/, "$1-$1");

export interface SetOptions { checklist?: string; printing?: Printing; secrets?: boolean; note?: string }
export function updateSet(userId: number, chaseId: number, o: SetOptions): void {
  const c = myChase(userId, chaseId);
  let checklist = c.checklist;
  if (o.checklist !== undefined) {
    checklist = "";
    if (o.checklist.trim()) {
      const read = parseChecklist(o.checklist);
      if (!read.slots) throw new ValidationError(read.error);
      checklist = shortList(read.slots);
    }
  }
  getDb().prepare("UPDATE set_chases SET checklist = ?, printing = ?, secrets = ?, note = ? WHERE id = ?").run(
    checklist, o.printing === undefined ? c.printing : assertOneOf(o.printing, PRINTINGS, "printing"), o.secrets === undefined ? c.secrets : Number(o.secrets), o.note === undefined ? c.note : cleanNote(o.note), c.id,
  );
}

/** "I have it": fill a pocket by hand, or empty it again. */
export function tickSlot(userId: number, chaseId: number, slot: string, on: boolean): void {
  const chase = myChase(userId, chaseId);
  if (!on) {
    getDb().prepare("DELETE FROM set_ticks WHERE chase_id = ? AND slot = ?").run(chase.id, slot);
    return;
  }
  if (!builtSetsOf([chase])[0].slots?.includes(slot)) throw new ValidationError("That number is not in this set");
  getDb().prepare("INSERT OR IGNORE INTO set_ticks (chase_id, slot, at) VALUES (?, ?, ?)").run(chase.id, slot, nowIso());
}

/** They have this card now, though not in My cards: "I have it" in every set they build that misses it. Which ones, as [set, number]. For ./bought. */
export function tickOwned(userId: number, cardId: number): [number, string][] {
  const db = getDb(), k = db.prepare("SELECT k.set_key, k.slot, k.total, c.variant FROM card_slots k JOIN cards c ON c.id = k.card_id WHERE k.card_id = ? AND k.set_key <> ''").get(cardId) as { set_key: string; slot: string; total: number | null; variant: string } | undefined;
  if (!k) return [];
  const sets = builtSetsOf(db.prepare("SELECT * FROM set_chases WHERE user_id = ? AND status = 'on' AND set_key = ? ORDER BY id").all(userId, k.set_key) as SetChase[]);
  return sets.filter((s) => s.missing.includes(k.slot) && fitsPrinting(k.variant, s.printing) && (s.total === null || k.total === null || s.total === k.total))
    .map((s): [number, string] => { tickSlot(userId, s.id, k.slot, true); return [s.id, k.slot]; });
}

export interface Binder { set: BuiltSet; names: Record<string, string>; /** Printings worth choosing between: some card here is one. */ printings: Printing[] }
/** One set, ready for its page. */
export function getBinder(userId: number, chaseId: number): Binder {
  const chase = myChase(userId, chaseId);
  if (chase.status !== "on") throw new NotFoundError("That set is not on your list");
  const [set] = withNotes([chase], builtSetsOf([chase]));
  const seen = [...publicCards(set.key), ...[...set.have.values()].flatMap((c) => c ?? []), ...set.extras, ...[...set.otherPrinting.values()].map((variant) => ({ variant }))];
  const kinds = seen.map((c) => printingOf(c.variant));
  const first = kinds.some((k) => k.first), reverse = kinds.some((k) => k.reverse);
  return {
    set, names: setNames([set])[set.id],
    printings: PRINTINGS.filter((p) => p === "any" || p === set.printing || (p === "reverse" ? reverse : first)),
  };
}

/** Chase id -> slot -> card name: from the set's list, else the name most vendors use in their cases, else their own card. */
export function setNames(sets: readonly BuiltSet[]): Record<number, Record<string, string>> {
  const lists = storedLists(sets.map((s) => s.key));
  return Object.fromEntries(sets.map((s) => {
    const names: Record<string, string> = {};
    for (const [slot, c] of s.have) if (c) names[slot] = baseName(c.name);
    const shown = publicCards(s.key).filter((c) => s.total === null || c.total === null || c.total === s.total);
    for (const [slot, cards] of groupBy(shown, (c) => c.slot)) names[slot] = mostCommon(cards.map((c) => baseName(c.name)))!;
    return [s.id, { ...names, ...agreeing(lists.get(s.key), s.total)?.cards }];
  }));
}

// ---- Set lists from TCGdex ----

const HOUR_MS = 3600_000;
const KEEP_HOURS = { hit: 30 * 24, miss: 7 * 24, error: 0.25 };
const inFlight = new Set<string>();

export function storeSetList(key: string, list: SetList | null, outcome: "hit" | "miss" | "error" = list ? "hit" : "miss"): void {
  // A failure keeps the list there was.
  getDb()
    .prepare(
      `INSERT INTO set_lists (set_key, outcome, name, official, cards, checked_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (set_key) DO UPDATE SET outcome = excluded.outcome, checked_at = excluded.checked_at,
         name = CASE excluded.outcome WHEN 'hit' THEN excluded.name ELSE name END, official = CASE excluded.outcome WHEN 'hit' THEN excluded.official ELSE official END,
         cards = CASE excluded.outcome WHEN 'hit' THEN excluded.cards ELSE cards END`,
    )
    .run(key, outcome, list?.name ?? "", list?.official ?? null, JSON.stringify(list?.cards ?? {}), nowIso());
}

/** Fetch the lists of these sets that are missing or old. For after a response: it never throws, and a page never waits for it. */
export async function refreshSetLists(wanted: readonly { key: string; total: number | null }[], max = 6): Promise<number> {
  let got = 0;
  try {
    const last = getDb().prepare("SELECT outcome, checked_at FROM set_lists WHERE set_key = ?");
    const due = wanted.filter(({ key }) => {
      if (!canLookUp(key) || inFlight.has(key)) return false;
      const row = last.get(key) as { outcome: keyof typeof KEEP_HOURS; checked_at: string } | undefined;
      return !row || Date.now() - Date.parse(row.checked_at) > KEEP_HOURS[row.outcome] * HOUR_MS;
    });
    for (const { key, total } of due.slice(0, max)) {
      inFlight.add(key);
      try {
        const list = await fetchSetList(key, total);
        tx(() => storeSetList(key, list));
        if (list) got++;
      } catch (err) {
        console.warn(`set list ${key}: ${err instanceof Error ? err.message : err}`);
        storeSetList(key, null, "error");
      } finally {
        inFlight.delete(key);
      }
    }
  } catch (err) {
    console.error("set lists failed", err);
  }
  return got;
}

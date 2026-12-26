// The compact copy of a show that a phone keeps. Pure functions, used by the server (src/lib/data/pocket.ts) and the browser.
//
// A copy is a fixed set of parts, each a small JSON value:
//   hall        the show, its vendors with their booths, and the floor map
//   live        one character per card: status, place and intent. The part that changes all day, about 1 KB compressed
//   c0 to c15   what is printed on the cards, column by column. A vendor's whole case is in part (registration id % 16)
//   v0 to v15   market values of the same cards in the same order, with source and day
// The token is the format version and a short hash of every part. A phone sends the token it has and gets only the parts whose
// hash is different, so a sold card costs one `live` part and an unchanged show an empty answer. The server keeps nothing
// per phone. Raise POCKET_VERSION when the shape of any part changes: older copies are then sent whole again.
import type { Carried } from "@/lib/along/words";
import type { DigTable, WalkDig } from "@/lib/dig/boxes";
import { isNotToday } from "@/lib/away";
import { notFor, type PriceSource, type Apart } from "@/lib/pricing/types";
import type { FloorMap, LandmarkKind } from "@/lib/floormap";
import { NO_CARDS, noCards } from "@/lib/tables/none";
import type { Card, CardLocation, Intent, Show, ShowCardStatus } from "@/lib/types";
import type { Word } from "@/lib/word";

export const POCKET_VERSION = 1;
const BUCKETS = 16;
const HASH_LENGTH = 6;

export const CARD_PARTS = Array.from({ length: BUCKETS }, (_, i) => `c${i}`);
export const VALUE_PARTS = Array.from({ length: BUCKETS }, (_, i) => `v${i}`);
export const PARTS: readonly string[] = ["hall", "live", ...CARD_PARTS, ...VALUE_PARTS];
export const bucketOf = (showVendorId: number) => showVendorId % BUCKETS;

/** Part name -> its value. The server handles them as JSON text, see joinUpdate. */
export type Parts = Record<string, unknown>;
export interface PocketUpdate { token: string; parts: Parts }

export type PocketShowInfo = Pick<Show, "slug" | "name" | "venue" | "city" | "region" | "starts_on" | "ends_on" | "timezone">;
export interface PocketVendor { id: number; name: string; booth: string; /** 1: there is more at the table than the case lists. 2: the table sells no cards (lib/tables/none.ts), and `blurb` is its line. */ partial?: number; blurb?: string; /** Nobody was at the table when the copy was made: until when, in ms, and as lib/away says it. */ away?: { about: string; until: number }; /** What they say to kids. */ kids?: string; /** Boxes whose cards are not listed: what stands on the dividers. */ boxes?: PocketBox[] }
export interface PocketBox { kind: "box" | "binder"; says: string[] }
/** `day` is when the source gave the figure, YYYY-MM-DD. */
export interface PocketValue { cents: number; source: PriceSource; day: string; not_for?: string; from?: string; apart?: Apart }

/** The card fields that are public at a show and that a search or a result needs. */
export type PocketCardText = Pick<
  Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "cert_number"
>;
export type PocketRow = PocketCardText & {
  show_card_id: number; show_vendor_id: number; location: CardLocation; status: ShowCardStatus; intent: Intent;
};
export type PocketCard = PocketRow & { value: PocketValue | null; vendor_name: string; booth: string; /** How many cards it goes together with, itself included. 0: it stands alone. */ lot: number; /** Nobody is at the table today: until then, in ms. */ absent?: number; /** With it, in the words of lib/away. */ absent_says?: string; };

export interface PocketShow {
  show: PocketShowInfo;
  vendors: PocketVendor[];
  map: FloorMap | null;
  cards: PocketCard[];
  /** In the hall, as the organizer said. */
  tables?: number;
  /** The organizer's word to everybody, with its time and its end (@/lib/word). */
  word?: Word;
}

// ---- Tokens ----

export function makeToken(hashes: Record<string, string>): string {
  return `${POCKET_VERSION}.${PARTS.map((p) => hashes[p].slice(0, HASH_LENGTH)).join("")}`;
}
/** Part name -> the hash the phone has. Null: nothing, or a copy in another format. */
export function readToken(token: string | null | undefined): Record<string, string> | null {
  const head = `${POCKET_VERSION}.`;
  if (!token?.startsWith(head) || token.length !== head.length + PARTS.length * HASH_LENGTH) return null;
  return Object.fromEntries(PARTS.map((p, i) => [p, token.slice(head.length + i * HASH_LENGTH, head.length + (i + 1) * HASH_LENGTH)]));
}
/** The parts to send to somebody who has `have`. */
export function partsToSend(token: string, have: string | null | undefined): string[] {
  const now = readToken(token)!;
  const theirs = readToken(have);
  return theirs ? PARTS.filter((p) => theirs[p] !== now[p]) : [...PARTS];
}
/** An update as text, from parts that are already JSON. */
export function joinUpdate(token: string, names: readonly string[], json: Record<string, string>): string {
  return `{"token":"${token}","parts":{${names.map((n) => `"${n}":${json[n]}`).join(",")}}}`;
}
/** The copy after an update. Null when parts are missing: the phone has to ask for the whole show. */
export function applyUpdate(old: Parts | null, update: PocketUpdate): Parts | null {
  const parts = { ...old, ...update.parts };
  return PARTS.every((p) => p in parts) ? parts : null;
}

// ---- Columns ----

/** A column whose values repeat (sets, categories): the different values, then which one each card has. */
type Repeated = [values: string[], which: number[]];
function squeeze(column: string[]): Repeated {
  const seen = new Map<string, number>();
  const which = column.map((v) => {
    let i = seen.get(v);
    if (i === undefined) seen.set(v, (i = seen.size));
    return i;
  });
  return [[...seen.keys()], which];
}

interface CardColumns {
  /** [registration id, how many of the cards are theirs], in the order of the cards. */
  who: [number, number][];
  /** Ids as the step from the one before. */
  id: number[];
  name: string[]; num: string[]; cert: string[]; year: number[];
  set: Repeated; cat: Repeated; var: Repeated; cond: Repeated; by: Repeated; gr: Repeated;
}

/** `rows` of one bucket, grouped by vendor. */
export function packCards(rows: readonly (PocketCardText & { show_card_id: number; show_vendor_id: number })[]): CardColumns {
  const who: [number, number][] = [];
  let last = 0;
  const id = rows.map((r) => {
    const group = who[who.length - 1];
    if (group?.[0] === r.show_vendor_id) group[1]++;
    else who.push([r.show_vendor_id, 1]);
    const step = r.show_card_id - last;
    last = r.show_card_id;
    return step;
  });
  const repeated = (key: "set_name" | "category" | "variant" | "condition" | "grader" | "grade") => squeeze(rows.map((r) => r[key]));
  return {
    who, id,
    name: rows.map((r) => r.name), num: rows.map((r) => r.card_number), cert: rows.map((r) => r.cert_number), year: rows.map((r) => r.year ?? 0),
    set: repeated("set_name"), cat: repeated("category"), var: repeated("variant"), cond: repeated("condition"), by: repeated("grader"), gr: repeated("grade"),
  };
}

const SOURCE: readonly PriceSource[] = ["tcgplayer", "ebay", "alt", "import"];
const DAY_MS = 86_400_000;
/** [cents or 0, one digit per card for the source, day number], in the order of the cards. */
/** The last one only where a figure is from an app's file: each file once, and per card which (1 is the first, 0 none). After it, only where another source says more than double or less than half: which card, and what. */
type ValueColumns = [number[], string, number[], Repeated?, [card: number, cents: number, source: number, from: string][]?];
export function packValues(values: readonly (PocketValue | null)[]): ValueColumns {
  const files = [...new Set(values.flatMap((v) => v?.from ?? []))];
  const columns: ValueColumns = [
    values.map((v) => v?.cents ?? 0),
    values.map((v) => (v ? SOURCE.indexOf(v.source) : 0)).join(""),
    values.map((v) => (v ? Math.floor(Date.parse(v.day) / DAY_MS) : 0)),
  ];
  if (files.length) columns.push([files, values.map((v) => files.indexOf(v?.from ?? "") + 1)]);
  const apart = values.flatMap((v, i): [number, number, number, string][] => (v?.apart ? [[i, v.apart.cents, SOURCE.indexOf(v.apart.source), v.apart.from ?? ""]] : []));
  // A phone with an older version reads the column before it, so that one is there too.
  if (apart.length) columns.splice(3, 2, columns[3] ?? [[], []], apart);
  return columns;
}

const STATUS: readonly ShowCardStatus[] = ["available", "reserved", "sold", "traded"];
const PLACE: readonly CardLocation[] = ["on_floor", "behind_case", "off_site"];
const INTENT: readonly Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
/** "A" onwards: 48 characters, none of which JSON has to escape. */
const FIRST = 65;
const SKIP = 92; // the backslash
export function packLive(rows: readonly Pick<PocketRow, "status" | "location" | "intent">[]): string {
  return rows.map((r) => {
    const code = FIRST + STATUS.indexOf(r.status) * 12 + PLACE.indexOf(r.location) * 4 + INTENT.indexOf(r.intent);
    return String.fromCharCode(code >= SKIP ? code + 1 : code);
  }).join("");
}
function readLive(char: string): Pick<PocketRow, "status" | "location" | "intent"> {
  const c = char.charCodeAt(0);
  const n = (c > SKIP ? c - 1 : c) - FIRST;
  return { status: STATUS[Math.floor(n / 12)], location: PLACE[Math.floor((n % 12) / 4)], intent: INTENT[n % 4] };
}

type Hall = {
  show: PocketShowInfo;
  vendors: [id: number, name: string, booth: string][];
  map: { cols: number; rows: number; booths: [string, number, number][]; marks: [LandmarkKind, number, number, number, number][] } | null;
  /** Cards that go together. Missing in copies saved before there were lots. */
  lots?: number[][];
  /** Tables in the hall, and the vendors who list only part of what they have. Both missing when there is nothing to say, and in older copies. */
  tables?: number;
  word?: Word;
  part?: number[];
  /** Tables that sell no cards, each with its line. */
  none?: [id: number, line: string][];
  /** The same: who is away, who is glad to see kids, and who says what is in a box. */
  away?: [id: number, about: string, until: number][];
  kids?: [id: number, line: string][];
  /** Which cards are on which table of a vendor who has several. */
  at?: Record<string, number[]>;
  boxes?: [id: number, kind: PocketBox["kind"], says: string[]][];
};
export function packHall(show: PocketShowInfo, vendors: readonly PocketVendor[], map: FloorMap | null, lots: readonly (readonly number[])[] = [], tables = 0, at: Readonly<Record<string, readonly number[]>> = {}, word: Word | null = null): Hall {
  const part = vendors.filter((v) => v.partial && !noCards(v)).map((v) => v.id), none = vendors.filter(noCards).map((v): [number, string] => [v.id, v.blurb ?? ""]);
  const away = vendors.flatMap((v): [number, string, number][] => (v.away ? [[v.id, v.away.about, v.away.until]] : [])), kids = vendors.flatMap((v): [number, string][] => (v.kids ? [[v.id, v.kids]] : []));
  const boxes = vendors.flatMap((v) => (v.boxes ?? []).map((b): [number, PocketBox["kind"], string[]] => [v.id, b.kind, b.says]));
  const { slug, name, venue, city, region, starts_on, ends_on, timezone } = show;
  return {
    show: { slug, name, venue, city, region, starts_on, ends_on, timezone },
    vendors: vendors.map((v) => [v.id, v.name, v.booth]),
    map: map && {
      cols: map.cols, rows: map.rows,
      booths: map.booths.map((b) => [b.label, b.x, b.y]),
      marks: map.landmarks.map((m) => [m.kind, m.x, m.y, m.w, m.h]),
    },
    ...(lots.length && { lots: lots.map((l) => [...l]) }), ...(tables && { tables }), ...(word && { word }), ...(part.length && { part }), ...(none.length && { none }), ...(away.length && { away }), ...(kids.length && { kids }), ...(boxes.length && { boxes }), ...(Object.keys(at).length && { at: at as Record<string, number[]> }),
  };
}

/** Read a whole copy back. Throws on a copy that is damaged; the caller then throws it away. */
export function unpack(parts: Parts): PocketShow {
  const hall = parts.hall as Hall;
  const live = parts.live as string[];
  const vendors = hall.vendors.map(([id, name, booth]): PocketVendor => ({ id, name, booth, ...(hall.part?.includes(id) && { partial: 1 }) }));
  for (const [id, about, until] of hall.away ?? []) { const v = vendors.find((x) => x.id === id); if (v) v.away = { about, until }; }
  for (const [id, line] of hall.none ?? []) { const v = vendors.find((x) => x.id === id); if (v) { v.partial = NO_CARDS; v.blurb = line; } }
  for (const [id, line] of hall.kids ?? []) { const v = vendors.find((x) => x.id === id); if (v) v.kids = line; }
  for (const [id, kind, says] of hall.boxes ?? []) { const v = vendors.find((x) => x.id === id); if (v) (v.boxes ??= []).push({ kind, says }); }
  const byId = new Map(vendors.map((v) => [v.id, v]));
  const lotOf = new Map((hall.lots ?? []).flatMap((ids) => ids.map((id) => [id, ids.length] as const)));
  const tableOf = new Map(Object.entries(hall.at ?? {}).flatMap(([table, ids]) => ids.map((id) => [id, table] as const)));
  const cards: PocketCard[] = [];
  for (let b = 0; b < BUCKETS; b++) {
    const c = parts[`c${b}`] as CardColumns;
    const [cents, source, day, files, others] = parts[`v${b}`] as ValueColumns;
    if (c.id.length !== live[b].length || c.id.length !== cents.length) throw new Error("the parts of this copy do not fit together");
    const text = ([values, which]: Repeated, i: number) => values[which[i]];
    const far = new Map(others?.map(([at, c, from, file]) => [at, { cents: c, source: SOURCE[from], ...(file && { from: file }) }]));
    let id = 0;
    let i = 0;
    for (const [vendorId, count] of c.who) {
      const vendor = byId.get(vendorId);
      for (const end = i + count; i < end; i++) {
        id += c.id[i];
        cards.push({
          show_card_id: id, show_vendor_id: vendorId, vendor_name: vendor?.name ?? "", booth: tableOf.get(id) ?? vendor?.booth ?? "", lot: lotOf.get(id) ?? 0, ...(isNotToday(vendor?.away) && { absent: vendor!.away!.until, absent_says: vendor!.away!.about }),
          name: c.name[i], card_number: c.num[i], cert_number: c.cert[i], year: c.year[i] || null,
          set_name: text(c.set, i), category: text(c.cat, i), variant: text(c.var, i), condition: text(c.cond, i), grader: text(c.by, i), grade: text(c.gr, i),
          ...readLive(live[b][i]),
          value: cents[i] ? { cents: cents[i], source: SOURCE[Number(source[i])], day: new Date(day[i] * DAY_MS).toISOString().slice(0, 10), not_for: notFor(SOURCE[Number(source[i])], { condition: text(c.cond, i), grader: text(c.by, i), grade: text(c.gr, i) }), ...(files?.[1][i] && { from: files[0][files[1][i] - 1] }), ...(far.has(i) && { apart: far.get(i) }) } : null,
        });
      }
    }
  }
  const map = hall.map && {
    cols: hall.map.cols, rows: hall.map.rows,
    booths: hall.map.booths.map(([label, x, y]) => ({ label, x, y })),
    landmarks: hall.map.marks.map(([kind, x, y, w, h]) => ({ kind, x, y, w, h })),
  };
  return { show: hall.show, vendors, map, cards, ...(hall.tables && { tables: hall.tables }), ...(hall.word && { word: hall.word }) };
}

// ---- One person's own part ----

export const MINE_VERSION = 1;
export interface MineItem { show_card_id: number | null; title: string; ask: string; eta: string; /** Friends at home it is for ("Send your list along"). */ for?: Carried[]; /** The wants it is one of, by their id, and whether it is here for nothing else. */ wants?: number[]; just?: true }
export interface MineStop { /** "B10": where it was earlier today. */ was?: string; number: number; show_vendor_id: number; /** One of the vendor's several tables, for what is done here (finishStop). Missing: the vendor. */ stop?: number; vendor_name: string; booth: string; items: MineItem[]; directions: string[]; path: [number, number][]; /** Why they go back to a booth they have been at. */ back?: string; /** Boxes to dig through there. */ digs?: WalkDig[] }
export interface MineDone { show_vendor_id: number; /** As `stop` of a MineStop. */ id?: number; vendor_name: string; booth: string; number: number; /** Ticked on this phone, and nobody has heard of it yet. */ unsent?: true; /** The stop as it was, to put it back. */ stop?: MineStop }
/** What a tick names: the vendor, or one of their several tables. */
export const stopNumber = (s: MineStop | MineDone): number => ("items" in s ? s.stop : s.id) ?? s.show_vendor_id;
/** A person's walk, holds and want list at one show. Private: it has its own address, its own cache and never goes near the public copy. */
/** `with`: the request it came with, where several cards were asked for together. Missing in copies from before. */
export interface MineHold { show_card_id: number; confirmed: boolean; eta: string; with?: number; /** Several were asked for: how many, and how many are kept. Never how many there are. */ asks?: number; copies?: number }
/** Cards asked for together stand together, where the first of them does, as on the page Holds. */
export function heldTogether(holds: readonly MineHold[]): MineHold[][] {
  return [...Map.groupBy(holds, (h) => h.with || `card ${h.show_card_id}`).values()];
}
/** What the live page of the walk shows, as the copy keeps it. */
export type WalkCopy = Pick<PocketMine, "start" | "more" | "stops" | "done" | "bring">;
export interface PocketMine {
  v: typeof MINE_VERSION;
  /** When the server said all this, on this phone's clock. The phone writes it down. */
  savedAt?: number;
  /** The same for the holds and the wants alone, where the walk was seen without them, or they without the walk. */
  at?: { holds?: number; wants?: number };
  /** Seen to. Missing in copies from before. */
  done?: MineDone[];
  /** What they look for, in their own words. */
  wants?: { query: string; detail: string; /** Missing in copies from before. */ id?: number; copies?: number; note?: string; /** Counts at this show: not paused, and not for another one. */ on?: true }[];
  /** Whose it is. A phone only keeps it for the person who is signed in. */
  owner: number;
  start: { kind: "entrance" | "booth"; label: string; at: { x: number; y: number } } | null;
  stops: MineStop[];
  /** Booths left out because the walk is full. */
  more: number;
  bring: { name: string; vendor_name: string; booth: string }[];
  /** In the order of the page Holds. */
  holds: MineHold[];
  /** The friends they walk with, where they meet, and who had answered that when this was saved ("Hunt together"). */
  hunt?: { others: string[]; meeting: string | null; answers?: string[] };
  /** What they are missing from the boxes here ("Dig here"): a box is dug through where there is no signal. */
  digs?: DigTable[];
  /** The tables they stand behind, their own or as a helper: there they are no visitor. */
  behind?: number[];
}

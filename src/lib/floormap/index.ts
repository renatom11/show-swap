// The show floor map: a grid with booths and a few landmarks on it. Pure functions, safe to import in the browser.
// The database side is in src/lib/data/maps.ts.
import { ValidationError } from "@/lib/data/errors";

export type LandmarkKind = "entrance" | "food" | "grading" | "restrooms" | "stage" | "help";
/** One table or booth: always one cell. `label` is unique on the map (see boothKey). */
export interface Booth { label: string; x: number; y: number }
export interface Landmark { kind: LandmarkKind; x: number; y: number; w: number; h: number }
export interface FloorMap { cols: number; rows: number; booths: Booth[]; landmarks: Landmark[] }

export const MAP_LIMITS = {
  minCols: 6, maxCols: 60, minRows: 4, maxRows: 60, maxBooths: 600, maxLandmarks: 30, maxLabel: 8,
} as const;

export const LANDMARKS: readonly { kind: LandmarkKind; label: string; w: number; h: number }[] = [
  { kind: "entrance", label: "Entrance", w: 4, h: 1 },
  { kind: "food", label: "Food", w: 3, h: 2 },
  { kind: "grading", label: "Grading", w: 3, h: 2 },
  { kind: "restrooms", label: "Restrooms", w: 4, h: 1 },
  { kind: "stage", label: "Stage", w: 5, h: 2 },
  { kind: "help", label: "Help desk", w: 4, h: 1 },
];
export const LANDMARK_LABEL = Object.fromEntries(LANDMARKS.map((l) => [l.kind, l.label])) as Record<LandmarkKind, string>;

export const EMPTY_MAP: FloorMap = { cols: 20, rows: 12, booths: [], landmarks: [] };

// ---- Booth labels ----

const FILLER = /\b(?:BOOTHS?|TABLES?|TBLS?|STANDS?|SPACES?|SPOTS?|ROW|NUMBER|NUM|NO)\b|\b(?:BOOTH|TABLE|TBL)(?=\p{L}{0,2}\d)|\(.*?\)/gu;

function plain(text: string): string {
  return text.normalize("NFKC").toUpperCase().replace(FILLER, " ");
}
function keyOf(plainText: string): string {
  let out = "";
  let lastDigits = false;
  for (const t of plainText.match(/\p{L}+|\d+/gu) ?? []) {
    const digits = /^\d/.test(t);
    // "1-14" (aisle 1, booth 14) must not read as 114, so a break between two numbers is kept.
    out += (digits && lastDigits ? "-" : "") + (digits ? t.replace(/^0+(?=\d)/, "") : t);
    lastDigits = digits;
  }
  return out;
}

/**
 * The form booth labels are compared in. "B14", "b-14", "Booth B14", "B 14", "#B014" are all "B14".
 * "" when there is nothing in the text that names a booth.
 */
export function boothKey(text: string): string {
  return keyOf(plain(text));
}

/** True for text that does not claim a booth at all: empty, "TBA", "N/A". Nothing to warn about. */
export function isNoBooth(text: string): boolean {
  return ["", "TBA", "TBD", "NA", "NONE", "PENDING", "UNKNOWN"].includes(boothKey(text));
}

export type BoothIndex = ReadonlyMap<string, string>;
/** Booth key -> the label as the organizer wrote it. */
export function boothIndex(labels: readonly string[]): BoothIndex {
  return new Map(labels.map((l) => [boothKey(l), l]));
}

/** Longest run written as a range ("B14-B16") that is read as separate booths. */
const MAX_RANGE = 12;

/**
 * The map's booth labels a vendor's free text refers to, usually one. Vendors with several tables write
 * "B14 / B15", "B14 & 15" or "B14-B16"; each booth that is on the map is returned.
 */
export function matchBooths(text: string, index: BoothIndex): string[] {
  const whole = index.get(boothKey(text));
  if (whole !== undefined) return [whole];
  const found = new Set<string>();
  let prefix = "";
  for (const part of plain(text).split(/[,;&+/]|\bAND\b|\bOR\b/)) {
    let key = keyOf(part);
    if (!key) continue;
    if (/^\d/.test(key)) key = prefix + key;
    prefix = /^(\p{L}+)\d/u.exec(key)?.[1] ?? prefix;
    const one = index.get(key);
    if (one !== undefined) { found.add(one); continue; }
    const range = /^(\p{L}*)(\d{1,4})(?:-|(?<=\p{L}\d+)\1)(\d{1,4})$/u.exec(key);
    if (!range) continue;
    const [from, to] = [Number(range[2]), Number(range[3])];
    if (to <= from || to - from >= MAX_RANGE) continue;
    for (let n = from; n <= to; n++) {
      const label = index.get(`${range[1]}${n}`);
      if (label !== undefined) found.add(label);
    }
  }
  return [...found];
}

/** Vendors by the map booth they are at (one with two booths is listed at both), and those whose booth is not on the map. */
export function placeVendors<T extends { booth: string }>(map: FloorMap, vendors: readonly T[]): { at: Record<string, T[]>; offMap: T[] } {
  const index = boothIndex(map.booths.map((b) => b.label));
  const at: Record<string, T[]> = {};
  const offMap: T[] = [];
  for (const v of vendors) {
    const labels = matchBooths(v.booth, index);
    if (!labels.length) offMap.push(v);
    for (const l of labels) (at[l] ??= []).push(v);
  }
  return { at, offMap };
}

/** Tidy a label the organizer typed, or throw ValidationError. */
export function cleanLabel(value: unknown): string {
  const label = typeof value === "string" ? value.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase() : "";
  if (!label) throw new ValidationError("Give the booth a label, like A1");
  if (label.length > MAP_LIMITS.maxLabel) throw new ValidationError(`Keep booth labels to ${MAP_LIMITS.maxLabel} characters`);
  if (!/^[\p{L}\d][\p{L}\d .-]*$/u.test(label) || !boothKey(label)) {
    throw new ValidationError(`“${label}” will not work as a booth label. Use letters and numbers, like A1`);
  }
  return label;
}

/** "A09" -> "A10". "" when the label does not end in a number. */
export function nextLabel(label: string): string {
  const m = /^(.*?)(\d+)$/.exec(label);
  if (!m) return "";
  const next = m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0");
  return next.length <= MAP_LIMITS.maxLabel ? next : "";
}

/** The part before the number: booths in one row share it. "A12" -> "A", "214" -> "2". */
export function rowOf(label: string): string {
  const letters = /^[^\d]+(?=\d)/.exec(label)?.[0];
  if (letters) return letters;
  return /^\d{3,}$/.test(label) ? label.slice(0, -2) : "";
}

// ---- Validation ----

interface Box { x: number; y: number; w: number; h: number }
const boxOf = (b: { x: number; y: number; w?: number; h?: number }): Box => ({ x: b.x, y: b.y, w: b.w ?? 1, h: b.h ?? 1 });

function int(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new ValidationError(message);
  return value;
}
function list(value: unknown, max: number, message: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new ValidationError("That is not a floor map");
  if (value.length > max) throw new ValidationError(message);
  return value.map((v) => {
    if (typeof v !== "object" || v === null) throw new ValidationError("That is not a floor map");
    return v as Record<string, unknown>;
  });
}

/**
 * Check a layout from anywhere (the editor, a stored row) and return a clean copy with only the known fields.
 * Throws ValidationError with a message for the organizer.
 */
export function parseFloorMap(input: unknown): FloorMap {
  if (typeof input !== "object" || input === null) throw new ValidationError("That is not a floor map");
  const raw = input as Record<string, unknown>;
  const L = MAP_LIMITS;
  const cols = int(raw.cols, L.minCols, L.maxCols, `The hall can be ${L.minCols} to ${L.maxCols} squares wide`);
  const rows = int(raw.rows, L.minRows, L.maxRows, `The hall can be ${L.minRows} to ${L.maxRows} squares deep`);
  const taken = new Map<number, string>();
  const claim = (box: Box, name: string) => {
    if (box.x + box.w > cols || box.y + box.h > rows) throw new ValidationError(`${name} is outside the hall`);
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        const other = taken.get(y * cols + x);
        if (other) throw new ValidationError(`${name} is on top of ${other.charAt(0).toLowerCase()}${other.slice(1)}`);
        taken.set(y * cols + x, name);
      }
    }
  };
  const keys = new Map<string, string>();
  const booths = list(raw.booths, L.maxBooths, `A map can have up to ${L.maxBooths} booths`).map((b): Booth => {
    const label = cleanLabel(b.label);
    const key = boothKey(label);
    const twin = keys.get(key);
    if (twin !== undefined) {
      throw new ValidationError(twin === label ? `There are two booths called ${label}` : `${twin} and ${label} read as the same booth`);
    }
    keys.set(key, label);
    const booth = { label, x: int(b.x, 0, cols - 1, `Booth ${label} is outside the hall`), y: int(b.y, 0, rows - 1, `Booth ${label} is outside the hall`) };
    claim(boxOf(booth), `Booth ${label}`);
    return booth;
  });
  const landmarks = list(raw.landmarks, L.maxLandmarks, `A map can have up to ${L.maxLandmarks} landmarks`).map((m): Landmark => {
    const name = LANDMARK_LABEL[m.kind as LandmarkKind];
    if (typeof m.kind !== "string" || !Object.hasOwn(LANDMARK_LABEL, m.kind)) throw new ValidationError("Unknown landmark");
    const where = `${name} is outside the hall`;
    const mark = {
      kind: m.kind as LandmarkKind,
      x: int(m.x, 0, cols - 1, where), y: int(m.y, 0, rows - 1, where), w: int(m.w, 1, cols, where), h: int(m.h, 1, rows, where),
    };
    claim(mark, name);
    return mark;
  });
  const order = (a: Box | Booth, b: Box | Booth) => a.y - b.y || a.x - b.x;
  return { cols, rows, booths: booths.sort(order), landmarks: landmarks.sort(order) };
}

// ---- Laying out rows ----

export interface RowsInput {
  /** "A" to "H", or "1" to "5" for hundreds-style labels (101, 102, ... 501). */
  from: string;
  to: string;
  perRow: number;
  /** An empty line after this many rows. 0: none. */
  aisleEvery: number;
  /** A gap in every row after this many booths, for a cross aisle. 0: none. */
  gapEvery: number;
  /** A01 instead of A1. */
  twoDigits: boolean;
  /** Rows run left to right, or top to bottom. */
  direction: "across" | "down";
}

function rowNames(from: string, to: string): { names: string[]; numeric: boolean } {
  const a = from.trim().toUpperCase();
  const b = to.trim().toUpperCase() || a;
  const numeric = /^\d{1,2}$/.test(a) && /^\d{1,2}$/.test(b) && a !== "0";
  if (!numeric && !(/^[A-Z]$/.test(a) && /^[A-Z]$/.test(b))) throw new ValidationError("Name rows with one letter (A to H), or numbers (1 to 5)");
  const [first, last] = numeric ? [Number(a), Number(b)] : [a.charCodeAt(0), b.charCodeAt(0)];
  if (last < first) throw new ValidationError("The first row has to come before the last one");
  const names = Array.from({ length: last - first + 1 }, (_, i) => (numeric ? String(first + i) : String.fromCharCode(first + i)));
  return { names, numeric };
}

/** Adds whole rows of booths under (or, for rows running down, beside) what is on the map, growing the hall if needed. */
export function addRows(map: FloorMap, input: RowsInput): FloorMap {
  const { names, numeric } = rowNames(input.from, input.to);
  const perRow = int(input.perRow, 1, MAP_LIMITS.maxCols, `Put 1 to ${MAP_LIMITS.maxCols} booths in a row`);
  return addLines(map, names.length * perRow, input, () => names.map((name) => Array.from({ length: perRow }, (_, i) => {
    const n = String(i + 1);
    return name + (numeric || input.twoDigits ? n.padStart(2, "0") : n);
  })));
}

export interface NumbersInput extends Pick<RowsInput, "aisleEvery" | "gapEvery" | "direction"> { first: number; last: number; rows: number }
/** Tables numbered straight through, 1 to 35 in 4 rows: 9, 9, 9 and 8. The same in every other way. */
export function addNumbers(map: FloorMap, input: NumbersInput): FloorMap {
  const first = int(input.first, 1, 9999, "Start with a number from 1 to 9999"), last = int(input.last, 1, 9999, "End with a number from 1 to 9999");
  if (last < first) throw new ValidationError("The first number has to come before the last one");
  const total = last - first + 1, rows = int(input.rows, 1, MAP_LIMITS.maxRows, `Use 1 to ${MAP_LIMITS.maxRows} rows`);
  if (rows > total) throw new ValidationError(`${total === 1 ? "One table fits" : `${total} tables fit`} in ${total} ${total === 1 ? "row" : "rows"} at most`);
  const each = Math.ceil(total / rows);
  if (each > MAP_LIMITS.maxCols) throw new ValidationError(`That is ${each} tables in a row, and ${MAP_LIMITS.maxCols} fit. Use more rows`);
  // The rows that are one shorter come last.
  const short = each * rows - total;
  let n = first;
  return addLines(map, total, input, () => Array.from({ length: rows }, (_, r) => Array.from({ length: each - (r >= rows - short ? 1 : 0) }, () => String(n++))));
}

/** `lines`: the labels of each new row, in order. */
function addLines(map: FloorMap, count: number, input: Pick<RowsInput, "aisleEvery" | "gapEvery" | "direction">, lines: () => string[][]): FloorMap {
  const L = MAP_LIMITS;
  const aisleEvery = int(input.aisleEvery, 0, 99, "Aisle: use a whole number, or 0 for none");
  const gapEvery = int(input.gapEvery, 0, 99, "Gap: use a whole number, or 0 for none");
  if (map.booths.length + count > L.maxBooths) {
    throw new ValidationError(`That would make ${(map.booths.length + count).toLocaleString("en-US")} booths. A map can have up to ${L.maxBooths}`);
  }
  const down = input.direction === "down";
  const things = [...map.booths.map(boxOf), ...map.landmarks];
  // One square of floor along the wall, and an aisle between the new rows and anything already there.
  const used = Math.max(-1, ...things.map((t) => (down ? t.x + t.w - 1 : t.y + t.h - 1)));
  const across0 = used < 0 ? 1 : used + 2;
  const booths: Booth[] = [];
  lines().forEach((labels, r) => {
    const line = across0 + r + (aisleEvery ? Math.floor(r / aisleEvery) : 0);
    labels.forEach((label, i) => {
      const along = 1 + i + (gapEvery ? Math.floor(i / gapEvery) : 0);
      booths.push({ label, x: down ? line : along, y: down ? along : line });
    });
  });
  const cols = Math.max(map.cols, ...booths.map((b) => b.x + 2));
  const rows = Math.max(map.rows, ...booths.map((b) => b.y + 2));
  if (cols > L.maxCols || rows > L.maxRows) {
    throw new ValidationError(`Those rows do not fit: the hall can be up to ${L.maxCols} by ${L.maxRows} squares`);
  }
  const have = new Map(map.booths.map((b) => [boothKey(b.label), b.label]));
  const clash = booths.find((b) => have.has(boothKey(b.label)));
  if (clash) throw new ValidationError(`Booth ${clash.label} is already on the map. Delete the old row first, or use other row names`);
  return parseFloorMap({ cols, rows, booths: [...map.booths, ...booths], landmarks: map.landmarks });
}

// ---- Words for a place on the map ----

/** "Between B06 and B08. Closest landmark: Food." Directions for people who cannot use the picture. */
export function describeBooth(map: FloorMap, label: string): string {
  const booth = map.booths.find((b) => b.label === label);
  if (!booth) return "";
  const row = rowOf(label);
  const at = (dx: number, dy: number) =>
    map.booths.find((b) => b.x === booth.x + dx && b.y === booth.y + dy && rowOf(b.label) === row)?.label;
  const beside = [at(-1, 0), at(1, 0)].filter(Boolean);
  const next = beside.length ? beside : [at(0, -1), at(0, 1)].filter(Boolean);
  const gap = (m: Landmark) => {
    const dx = Math.max(m.x - booth.x, 0, booth.x - (m.x + m.w - 1));
    const dy = Math.max(m.y - booth.y, 0, booth.y - (m.y + m.h - 1));
    return dx + dy;
  };
  const near = [...map.landmarks].sort((a, b) => gap(a) - gap(b))[0];
  return [
    next.length === 2 ? `Between ${next[0]} and ${next[1]}.` : next.length === 1 ? `Next to ${next[0]}.` : "",
    near ? `Closest landmark: ${LANDMARK_LABEL[near.kind].toLowerCase()}.` : "",
  ].filter(Boolean).join(" ");
}

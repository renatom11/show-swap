// A pasted list of the vendor's own cards, on the page where it is looked over before it is saved. What a line can mean twice is asked here, what
// is no card is told apart, and what they put right is written into the same CSV. In the browser, like ./plain-list.ts; want lists do not use it.
import { MAX_DIG_NAME, saysPrice, withoutPrice } from "@/lib/dig/boxes";
import { MAKERS, howMany } from "@/lib/tables/line";
import { isGame, readSaid, type SaidYear } from "@/lib/tables/year";
import { asCsv, type ListLine, type PlainList } from "./plain-list";

const NAME = 0, KIND = 1, SET = 2, NUMBER = 3, YEAR = 4, VARIANT = 5, SHAPE = 6, GRADE = 7;
/** pack: packs, team bags and lots. They are listed, and nobody calls them cards. */
export interface OwnLine extends ListLine { /** Without how many: the same next week. */ words: string; kind: "card" | "box" | "pack"; /** A number that may be the year. */ ask?: SaidYear }
export interface OwnList { lines: OwnLine[]; length: number; /** Who made most of the cards that say it. */ maker: string }
export interface LineEdit { name: string; year: string; set: string; condition: string; category?: string }
/** What they said, by the words of the line, so that it still holds when they go back and change another one. */
export interface Fixes {
  /** Is it the year? */ years: Record<string, boolean>;
  /** false: it is a card after all. */ boxes: Record<string, boolean>;
  /** What is in the box. */ says: Record<string, string>;
  /** These are from that maker. */ brand: { name: string; lines: string[] } | null;
  edits: Record<string, LineEdit>;
  /** Baseball, by line. */ sports: Record<string, string>;
  /** By the number of the line. It was gone, and is here again. */ again: Record<string, boolean>;
  /** The list is right about how many, and not what is here. */ counts: Record<string, boolean>;
}
export interface FixedLine { at: number; said: string; name: string; year: string; set: string; condition: string; pack: boolean; /** No year and no set: only its name finds it. */ hard: boolean }

/** Sealed ones are no box to dig through, and "Black Lotus Box Topper" is a card. */
const SEALED = /\b(?:(?:wax|cello|rack|hobby|booster|blister|blaster|mega|jumbo|fat|sealed|unopened|retail|foil)\s+(?:packs?|box(?:es)?|cases?)|packs|team (?:bag|set)s?|(?:complete|factory) sets?|elite trainer box(?:es)?|etbs?)\b|\b(?:pack|lot)$/i;
const BOX = /\b(?:monster|shoe|dollar|quarter|dime|nickel|penny|bargain|bulk|cheap|row|long|white|cards?|commons?)\s+(?:(?:white|card)\s+)?(?:box(?:es)?|bins?|binders?)\b(?!\s+topper)|\b(?:box(?:es)?|bins?|binders?)\s*(?:$|:|(?:of|full of|with)\b)/i;
const EACH = /[\s,]*(?:\b(?:for|at)\s+)?\b(?:(?:an?|one|two|five|\d+)\s+)?(?:dollars?|bucks?|quarters?|dimes?|nickels?|cents?)\s+(?:each|apiece|a (?:card|piece)|per card)\b/gi;

export function ownList(list: PlainList): OwnList {
  const makers = new Map<string, number>();
  for (const { row } of list.lines) { const m = MAKERS.exec(row[SET])?.[0].trim(); if (m) makers.set(m, (makers.get(m) ?? 0) + 1); }
  // A list with more old cards than game cards on it is about sports, and then "Yaz 67" is no Pokemon number.
  const has = (is: (row: string[]) => boolean) => list.lines.filter((l) => is(l.row)).length;
  const games = has((r) => isGame(r[KIND])), sports = has((r) => MAKERS.test(r[SET]) || (Number(r[YEAR]) > 1900 && Number(r[YEAR]) < 1996));
  const lines = list.lines.map((line): OwnLine => {
    const l = { ...line, words: howMany(line.bare, true)[1] };
    const slab = l.row[GRADE] !== "" || l.row[NUMBER] !== "", sealed = SEALED.test(l.bare);
    if (!slab && !sealed && BOX.test(l.bare)) return { ...l, kind: "box" };
    const row = [...l.row];
    // "Rose, 73, VG".
    if (!row[YEAR] && /^['’]?\d\d(?:-\d\d)?$/.test(row[SET])) [row[NAME], row[SET]] = [`${row[NAME]} ${row[SET]}`, ""];
    const pack = !slab && sealed;
    const said = readSaid({ name: row[NAME], category: row[KIND], set_name: row[SET], year: Number(row[YEAR]) || null, condition: row[SHAPE], grade: row[GRADE] }, sports > games || (!games && /rookie/i.test(row[VARIANT])));
    let ask = said?.ask;
    if (said) {
      // "Mantle Topps 75" can be the number on its back.
      const word = /(\S+)\s+(\d\d)$/.exec(l.bare);
      if (said.year && !row[YEAR] && word && MAKERS.test(word[1]) && said.year % 100 === Number(word[2])) ask = { year: said.year, name: said.name, ask: true };
      else [row[NAME], row[YEAR]] = [said.name, String(said.year ?? "")];
      row[SHAPE] = said.condition;
    }
    if (pack) row[NAME] = row[NAME][0].toUpperCase() + row[NAME].slice(1);
    return { ...l, row, kind: pack ? "pack" : "card", ...(ask && !pack ? { ask } : {}) };
  });
  return { lines, length: list.length, maker: [...makers].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Topps" };
}

const isBox = (l: OwnLine, fixes: Fixes) => l.kind === "box" && fixes.boxes[l.said] !== false;
/** The list as it is saved, with everything they said. `bare`: the lines with a year and no maker, whom one question covers. */
export function withFixes(own: OwnList, fixes: Fixes): { text: string; lines: FixedLine[]; bare: FixedLine[] } {
  const rows = Array.from({ length: own.length }, () => [""]), out: FixedLine[] = [], bare: FixedLine[] = [];
  for (const l of own.lines) {
    if (isBox(l, fixes)) continue;
    const row = [...l.row], edit = fixes.edits[l.said];
    if (l.ask && fixes.years[l.said]) [row[NAME], row[YEAR]] = [l.ask.name, String(l.ask.year)];
    if (edit) [row[NAME], row[YEAR], row[SET], row[SHAPE]] = [edit.name, edit.year, edit.set, edit.condition];
    if (edit?.category !== undefined) row[KIND] = edit.category;
    const line = (): FixedLine => ({ at: l.at, said: l.said, name: row[NAME], year: row[YEAR], set: row[SET], condition: row[SHAPE], pack: l.kind === "pack", hard: l.kind !== "pack" && !row[YEAR] && !row[SET] && !row[NUMBER] });
    if (l.kind === "card" && !edit && !row[SET] && row[YEAR] && !isGame(row[KIND]) && row[KIND] !== "Non-sport" && !(own.maker === "Topps" && Number(row[YEAR]) < 1951)) bare.push(line());
    if (!edit && fixes.brand?.lines.includes(l.said) && !row[SET]) row[SET] = fixes.brand.name;
    rows[l.at] = row;
    out.push(line());
  }
  return { text: asCsv(rows), lines: out, bare };
}

export interface SaidBox { said: string; name: string; kind: "box" | "binder"; /** "": they have not said what is in it. */ says: string }
/** The lines that are boxes, without what they cost. */
export function boxesOf(own: OwnList, fixes: Fixes): SaidBox[] {
  return own.lines.filter((l) => isBox(l, fixes)).map((l) => {
    const words = l.bare.replace(EACH, " ").replace(/\s+/g, " ").trim(), m = /^(.*?\b(box(?:es)?|bins?|binders?))\b\s*(?:(?::|\bfull of\b|\bof\b|\bwith\b)\s*(.+))?$/i.exec(words.replace(/\s+cards?$/i, ""));
    const name = (m?.[1] ?? words).replace(/\b(?:dollar|quarter|dime|nickel|penny|cheap|bargain)\s+/gi, "").trim();
    return { said: l.said, kind: /binder/i.test(m?.[2] ?? "") ? "binder" : "box", name: saysPrice(name) || /^(?:box(?:es)?|bins?|binders?)$/i.test(name) ? "" : name.slice(0, MAX_DIG_NAME).trim(), says: withoutPrice(fixes.says[l.said] ?? m?.[3] ?? "") };
  });
}

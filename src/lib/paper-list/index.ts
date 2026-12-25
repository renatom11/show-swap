// The organizer's paper list, one table on a line: "17 Dot's Cards", "Dot's Cards, 17", or two columns out of a spreadsheet. What it says and
// which of its lines a vendor on ShowSwap stands for. Only words here: who may read it is asked in src/lib/data/paper-list.ts.
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";

export interface PaperLine { booth: string; name: string }
export interface OnSite { id: number; name: string; booth: string; cards: number }
/** One line, and the vendor it stands for, if one has signed up. `by`: what told so. A booth alone can be another vendor's mistake. */
export interface Compared extends PaperLine { on: OnSite | null; by: "name" | "booth" | ""; sameBooth: boolean }

const NUMBER = "(?:[a-z]{1,3}-?)?\\d{1,4}[a-z]?";
const BOOTH = `${NUMBER}(?:(?:[-/+&]|\\s&\\s)${NUMBER})*`;
const WORD = "(?:(?:table|booth|no\\.?|nr\\.?|#)\\s*)*";
const FIRST = new RegExp(`^${WORD}(${BOOTH})(?![\\p{L}\\d'’-]|\\.\\d)[\\s,:.)–-]*`, "iu");
const LAST = new RegExp(`(?:[,:]\\s*${WORD}|\\s[–-]\\s+${WORD}|\\s(?:table|booth|no\\.?|#)\\s*)(${BOOTH})[\\s,]*$`, "iu");
const HEADING = /^[^\d]*\b(?:booth|table|number|no|nr)\b[^\d]*\b(?:names?|vendors?|dealers?)\b[^\d]*$|^[^\d]*\b(?:names?|vendors?|dealers?)\b[^\d]*\b(?:booth|table|number|no|nr)\b[^\d]*$/i;
/** Nobody on the list was asked, so what reaches them at home is not kept, also when it is pasted along. */
const REACH = /[^\s,<>()]+@[^\s,<>()]+|\+?\(?\d(?:[\s().-]*\d){6,}/g;

export function readPaper(text: string): PaperLine[] {
  const lines: PaperLine[] = [];
  text.split(/\r\n?|\n/).forEach((raw, i) => {
    let line = raw.replace(/"/g, "").replace(/[\t;]/g, ", ").replace(/\s+/g, " ").trim().replace(/^[,•*\s-]+/, "");
    if (!line || (!lines.length && i < 3 && HEADING.test(line))) return;
    let booth = "";
    // Seven digits are a phone number and not a booth.
    const booths = (m: RegExpExecArray | null) => (m && m[1].replace(/\D/g, "").length < 7 ? m : null);
    const first = booths(FIRST.exec(line)), last = first ? null : booths(LAST.exec(line));
    if (first) { booth = first[1]; line = line.slice(first[0].length); }
    else if (last) { booth = last[1]; line = line.slice(0, last.index); }
    const name = line.replace(REACH, "").replace(/[<(]\s*[)>]/g, "").replace(/\s+/g, " ").replace(/(?:\s*,)+/g, ",").replace(/^[\s,:.–-]+|[\s,:–-]+$/g, "");
    if (booth || name) lines.push({ booth: booth.replace(/\s+/g, "").toUpperCase(), name });
  });
  return lines;
}
/** As it stands in the field when it is opened again. readPaper reads it back as the same lines. */
export const writePaper = (lines: readonly PaperLine[]): string => lines.map((l) => [l.booth, l.name].filter(Boolean).join(", ")).join("\n");

/** Words that half the hall has in its name. */
const COMMON = new Set("the and of a an card cards sportscards trading collectibles collectables collectible sports shop store llc inc co".split(" "));
const wordsOf = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A line may hold the shop and the person: "Dot's Cards, Dot Kowalski". */
const namesOf = (l: PaperLine) => [l.name, ...l.name.split(/[,/()]/)].map((n) => wordsOf(n)).filter((w) => w.length);
const telling = (words: readonly string[]) => words.filter((w) => !COMMON.has(w));
const within = (small: readonly string[], big: readonly string[]) => small.join("").length >= 3 && small.every((w) => big.includes(w));

export function sameBooth(a: string, b: string): boolean {
  if (isNoBooth(a) || isNoBooth(b)) return false;
  return matchBooths(a, boothIndex([b])).length > 0 || matchBooths(b, boothIndex([a])).length > 0;
}

/**
 * By the whole name first, then by a name that is part of the other when only one vendor fits ("Dot" and "Dot Kowalski"), and last by the booth.
 * A vendor whose own line was found by name is not taken for whoever stands on the list at the number they typed wrong.
 */
export function comparePaper(lines: readonly PaperLine[], vendors: readonly OnSite[]): { lines: Compared[]; extra: OnSite[] } {
  const known = vendors.map((v) => ({ v, words: wordsOf(v.name) })), found = new Map<number, OnSite>(), named = new Set<number>();
  const pick = (i: number, fit: readonly { v: OnSite }[]) => {
    const at = fit.find((k) => sameBooth(lines[i].booth, k.v.booth)) ?? (fit.length === 1 ? fit[0] : undefined);
    if (at) { found.set(i, at.v); named.add(at.v.id); }
  };
  lines.forEach((l, i) => { const names = namesOf(l).map((w) => w.join("")); pick(i, known.filter((k) => names.includes(k.words.join("")))); });
  lines.forEach((l, i) => {
    if (found.has(i)) return;
    const names = namesOf(l).map(telling).filter((w) => w.length);
    pick(i, known.filter((k) => !named.has(k.v.id) && names.some((w) => within(w, telling(k.words)) || (telling(k.words).length > 0 && within(telling(k.words), w)))));
  });
  const out = lines.map((l, i): Compared => {
    const by = found.get(i), at = by ?? vendors.find((v) => !named.has(v.id) && sameBooth(l.booth, v.booth)) ?? null;
    return { ...l, on: at, by: by ? "name" : at ? "booth" : "", sameBooth: at !== null && sameBooth(l.booth, at.booth) };
  });
  const taken = new Set(out.map((l) => l.on?.id));
  return { lines: out, extra: vendors.filter((v) => !taken.has(v.id)) };
}
export const sameName = (a: string, b: string): boolean => wordsOf(a).join("") === wordsOf(b).join("");

// Lists of card numbers: typed by a person, sorted for a binder, and written back short. Pure; safe in client components.
import { parseNumber } from "./identify";

export const MAX_CHECKLIST = 1500;

const parts = (slot: string): [string, number, string] => {
  const m = /^([a-z]*)(\d+)([a-z]*)$/.exec(slot);
  return m ? [m[1], Number(m[2]), m[3]] : ["~", 0, slot];
};
/** Binder order: plain numbers first, then each run of lettered ones. */
export function compareSlots(a: string, b: string): number {
  const [p, n, s] = parts(a), [q, m, t] = parts(b);
  return (p < q ? -1 : p > q ? 1 : 0) || n - m || (s < t ? -1 : s > t ? 1 : 0);
}
/** "tg12" -> "TG12". */
export const slotLabel = (slot: string) => slot.toUpperCase();
/** The number alone when the slot is a plain one, else null. */
export const plainNumber = (slot: string) => (/^\d+$/.test(slot) ? Number(slot) : null);

export const range = (prefix: string, from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => `${prefix}${from + i}`);

export type Checklist = { slots: string[]; error?: undefined } | { slots?: undefined; error: string };

const SPAN = /^([a-z]{0,6}-?)0*(\d{1,4})-([a-z]{0,6}-?)0*(\d{1,4})$/;

/**
 * "1-132, not 45", "1 to 100, 103, 107", "US1-US330", "RC1-RC25", or one number per line. A lone "132" means 1 to 132.
 * "not" (or "except", "without", "no") takes out what follows it, up to the end of the line, a semicolon or "plus".
 */
export function parseChecklist(text: string): Checklist {
  const fail = (error: string): Checklist => ({ error });
  const clean = text.normalize("NFKC").toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\bnos?\.\s*(?=\d)/g, " ").replace(/\b(cards?|numbers?|all|the)\b/g, " ")
    .replace(/(\d)\s*(?:\bto\b|\bthrough\b|\bthru\b|-)\s*(?=[a-z]{0,6}-?\d)/g, "$1-")
    .replace(/#/g, "");
  const on = new Set<string>();
  const off = new Set<string>();
  const lone: string[] = [];
  for (const line of clean.split(/[\n;]|\bplus\b|\balso\b/)) {
    let out = false;
    for (const word of line.split(/[\s,]+/).filter(Boolean)) {
      if (/^(not|except|excluding|without|minus|no|missing)$/.test(word)) { out = true; continue; }
      if (/^(and|&|\+|or|for|-)$/.test(word)) continue;
      const target = out ? off : on;
      const span = SPAN.exec(word);
      if (span) {
        const [, p, a, q, b] = span;
        const from = Number(a), to = Number(b);
        if ((q && q !== p) || to < from) return fail(`“${word}” is not a range. Write it like 1-132`);
        if (to - from >= MAX_CHECKLIST) return fail(`That is more than ${MAX_CHECKLIST} cards. Check “${word}”`);
        for (const s of range(p.replace("-", ""), Math.max(1, from), to)) target.add(s);
        continue;
      }
      // "4/102" pasted from a list is card 4.
      const one = parseNumber(word);
      if (!one) return fail(`Could not read “${word.slice(0, 30)}”. Write numbers like 1-132, not 45`);
      if (!out) lone.push(one.slot);
      target.add(one.slot);
    }
  }
  if (on.size === 1 && lone.length === 1 && Number(lone[0]) >= 10) {
    if (Number(lone[0]) > MAX_CHECKLIST) return fail(`A set here holds up to ${MAX_CHECKLIST} cards`);
    for (const s of range("", 1, Number(lone[0]))) on.add(s);
  }
  for (const s of off) on.delete(s);
  if (!on.size) return fail("Say which numbers are in the set, like 1-132");
  if (on.size > MAX_CHECKLIST) return fail(`A set here holds up to ${MAX_CHECKLIST} cards`);
  return { slots: [...on].sort(compareSlots) };
}

/** ["1","2","3","7","tg1"] -> "1-3, 7, TG1". */
export function shortList(slots: readonly string[]): string {
  const out: string[] = [];
  const sorted = [...slots].sort(compareSlots);
  for (let i = 0; i < sorted.length; ) {
    const [p, n, s] = parts(sorted[i]);
    let j = i;
    if (p !== "~" && !s) while (j + 1 < sorted.length && sorted[j + 1] === `${p}${n + j + 1 - i}`) j++;
    // Two in a row read better apart.
    if (j - i >= 2) out.push(`${slotLabel(sorted[i])}-${slotLabel(sorted[j])}`);
    else for (let k = i; k <= j; k++) out.push(slotLabel(sorted[k]));
    i = j + 1;
  }
  return out.join(", ");
}

export interface MissingText { name: string; have: number; size: number; missing: { slot: string; name: string }[]; printing?: string }
/** What "Copy my missing list" puts on the clipboard: the numbers on one line, then one line per card. */
export function missingText(s: MissingText): string {
  const head = `${s.name}${s.printing ? ` (${s.printing})` : ""}: ${s.have} of ${s.size}, missing ${s.missing.length}`;
  if (!s.missing.length) return `${s.name}: complete, all ${s.size}`;
  const named = s.missing.filter((m) => m.name);
  return [head, shortList(s.missing.map((m) => m.slot)), ...(named.length ? ["", ...s.missing.map((m) => `${slotLabel(m.slot)} ${m.name}`.trim())] : [])].join("\n");
}

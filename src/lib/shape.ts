// What shape an ungraded card is in, in the words people use for it. Card games say NM, LP, MP; vintage says EX, VG-EX, VG. Two scales that
// mean different things, so neither is ever turned into the other. The same words stand on the label of a slab with a number behind them
// ("PSA VG-EX 4"): there they are the grade, and no raw condition. Pure.

export const VINTAGE_CONDITIONS = ["NM", "EX-MT", "EX", "VG-EX", "VG", "GD", "FR", "PR"] as const;
const WORDS: Record<string, string> = {
  m: "M", mint: "M", nm: "NM", "near mint": "NM", "near mint mint": "NM", "nm mt": "NM", "nm m": "NM", lp: "LP", "lightly played": "LP", "light played": "LP", mp: "MP", "moderately played": "MP", hp: "HP", "heavily played": "HP", dmg: "DMG", damaged: "DMG",
  "ex mt": "EX-MT", exmt: "EX-MT", "ex mint": "EX-MT", "excellent mint": "EX-MT", ex: "EX", excellent: "EX", "vg ex": "VG-EX", vgex: "VG-EX", "very good excellent": "VG-EX", vg: "VG", "very good": "VG", gd: "GD", good: "GD", fr: "FR", fair: "FR", pr: "PR", poor: "PR",
};
/** "very good" and "vg" are "VG", "Near mint" is "NM". "" for words that are no condition we know. */
export function conditionCode(said: string): string {
  const key = said.trim().toLowerCase().replace(/[\s/-]+/g, " ").replace(/\+$/, "");
  return Object.hasOwn(WORDS, key) ? WORDS[key] : "";
}
/** The same condition, however it is written? What is not known is compared as text. */
export const sameCondition = (a: string, b: string) => (conditionCode(a) || a.trim().toLowerCase()) === (conditionCode(b) || b.trim().toLowerCase());
/** Below Near Mint, on either scale. A plus makes it no better than that. */
export const isWorn = (condition: string) => /^played$/i.test(condition.trim()) || !["", "M", "NM"].includes(conditionCode(condition));

/** What a grading company prints before its number, longest first, and the numbers that go with it. */
const LABELS: [RegExp, readonly string[]][] = [
  [/^(?:gem|pristine)[- ]?(?:mint|mt)$/i, ["10", "9.5"]], [/^(?:nm|near mint)[-/ ]?(?:mt|mint)$/i, ["8", "8.5"]], [/^(?:mint|mt)$/i, ["9", "9.5"]], [/^(?:nm|near mint)$/i, ["7", "7.5"]], [/^(?:ex|excellent)[-/ ]?(?:mt|mint|nm)$/i, ["6", "6.5"]], [/^(?:ex|excellent)$/i, ["5", "5.5"]],
  [/^(?:vg|very good)[-/ ]?(?:ex|excellent)$/i, ["4", "4.5"]], [/^(?:vg|very good)$/i, ["3", "3.5"]], [/^(?:gd|good)$/i, ["2", "2.5"]], [/^(?:fr|fair)$/i, ["1.5"]], [/^(?:pr|poor)$/i, ["1"]],
];
export const LABEL = "(?:(?:gem|pristine)[- ]?(?:mint|mt)|(?:nm|near mint)[-/ ]?(?:mt|mint)|(?:ex|excellent)[-/ ]?(?:mt|mint|nm)|(?:vg|very good)[-/ ]?(?:ex|excellent)|near mint|very good|excellent|mint|mt|nm|ex|vg|good|gd|fair|fr|poor|pr)";
/** "EX" and "5" are one label. "EX" and "57" are a condition and something else. */
export const isLabel = (words: string, grade: string) => LABELS.find(([re]) => re.test(words.trim().replace(/\+$/, "")))?.[1].includes(grade) ?? false;

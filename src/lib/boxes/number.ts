// A card number as fingers sort it: "4/102" before "12/102" before "TG12/TG30". Never throws, whatever somebody typed.
// (parseNumber in src/lib/sets/identify.ts asks another question, which pocket of a set this is, and says null when it cannot tell.)

/** Compared from left to right. Cards without a number come last: [no number, kind, letters in front, number, letters behind]. */
export type NumberKey = readonly [missing: number, kind: number, letters: string, number: number, tail: string];
export const NO_NUMBER: NumberKey = [1, 0, "", 0, ""];

/** Letters that only repeat which promo set it is: "SWSH062" is the 62nd of its set, with or without them. */
const PROMO = /^(swsh|sm|xy|bw|dp|hgss|svp|sv|mep|me|np|wp)$/;

/** `promo`: the card is from a promo set, and is looked for inside that set. */
export function numberKey(raw: string, promo = false): NumberKey {
  const words = raw.normalize("NFKC").toLowerCase().replace(/^\s*(no\.?\s*(?=\d)|number\b|#)\s*/, "").replace(/\s*\/\s*/g, "/").trim().split(/\s+/);
  // "SV2a 205/165", "S8b 271/184": Japanese lists put the code of the set in front.
  const last = words[words.length - 1].replace(/^#/, "");
  const own = (words.length > 1 && /^\d/.test(last) ? last : words.join("")).split("/")[0].replace(/[^\p{L}\p{N}!?.-]/gu, "");
  if (!own) return NO_NUMBER;
  // Codes in front of the number: "OP05-119", "LOB-EN001", "RC-5", "ST01-012". English and Japanese printings lie together.
  const coded = /^([a-z]{1,6}\d{0,3})-(?:en|jp|e|ae)?0*(\d{1,7})([a-z]{0,3})$/.exec(own);
  if (coded) return [0, 1, coded[1], Number(coded[2]), coded[3]];
  const plain = /^([a-z]{0,6})-?0*(\d{1,7})([a-z]{0,3})$/.exec(own);
  if (plain) {
    const letters = promo && PROMO.test(plain[1]) ? "" : plain[1];
    return [0, letters ? 1 : 0, letters, Number(plain[2]), plain[3]];
  }
  // "!/28", "CPA-RG", "A/28": nothing to count by, so by its letters, after everything that has a number. (Unown ! and ? follow Z.)
  return [0, 2, own.replace("!", "zy").replace("?", "zz"), 0, ""];
}

/** What is printed large enough to look for: "4", "TG12", "OP05-119", "094". */
export const shortNumber = (raw: string) => raw.normalize("NFKC").replace(/^\s*(no\.?\s*(?=\d)|number\b|#)\s*/i, "").split("/")[0].trim().slice(0, 14);

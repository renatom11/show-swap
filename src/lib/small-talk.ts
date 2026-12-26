// "Thanks, see you!" is no answer that anybody looks for again ("Use an earlier answer" in the inbox).
const POLITE = new Set(`thanks thank thx ty you u so very much many lots a the too and all have had good great nice lovely fun day evening night morning afternoon weekend one time hi hello hey bye goodbye cheers welcome youre your are
 see ya later soon then there tomorrow again take care enjoy show no problem worries anytime my pleasure ok okay cool perfect awesome sounds to meet meeting talking for coming by stopping be safe same it was with pleased glad`.split(/\s+/));
/** One of these has to be in it, so that "Tomorrow." or "Your show" stays an answer. */
const MARK = /\b(thanks|thank|thx|ty|hi|hello|hey|bye|goodbye|cheers|welcome|see (you|ya|u)|take care|enjoy|no problem|no worries|anytime|my pleasure|have (a|fun)|good (day|evening|night|morning|afternoon)|nice (to meet|meeting|talking)|ok|okay|cool|perfect|awesome|great)\b/;
const MOST_WORDS = 10;

/** Nothing in it but thanks and greetings. A number, a price, a name or any other word makes it an answer. */
export function isSmallTalk(text: string): boolean {
  const plain = text.toLowerCase().replace(/['’]/g, ""), words = plain.match(/[\p{L}\p{N}]+/gu) ?? [];
  // Only a smile.
  if (!words.length) return !/[$€£?]/.test(plain);
  return words.length <= MOST_WORDS && !plain.includes("?") && MARK.test(words.join(" ")) && words.every((w) => POLITE.has(w));
}

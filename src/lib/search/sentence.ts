// Whole sentences about the hall, as they are said at a help desk, and the one word that says the same: "where do beginners go to trade" is
// "beginners". Looked at only when the words as typed are on no card and name no place.
const SAID: readonly (readonly [RegExp, string])[] = [
  // A slab is something to look for, and having a card graded is a table: "graded" comes after the card, or somebody grades.
  [/\b(?:(?:can|could|do|should) (?:i|we) (?:get|have)|(?:to|where|how) get|getting|having) (?:\S+ )*?(?!(?:is|are|already|psa|bgs|beckett|cgc|sgc|not|or|and) )\S+ (?:graded|slabbed)(?: (?:here|today|now|at (?:the|this) show))?$/, "grading"],
  [/\bcan (?:my|our|a|this|these) .*\bbe (?:graded|slabbed)\b/, "grading"],
  [/\b(?:grades?|grading|slab) (?:my|our|a|the|this|these|some|your|his|her) (?:[a-z]+ )?cards?\b/, "grading"],
  [/^(?:who|does|do|can|is|will)\b.*(?<!\b(?:high|low|mid|top|better) )\b(?:grades?|grading) (?:[a-z]+ )?cards?\b/, "grading"],
  [/\b(?:submit|send|drop off|hand in)\b.*\b(?:psa|bgs|beckett|cgc|sgc|grading|grader)\b/, "grading"],
  [/\b(?:i|we)(?: am|m| was|re| are| were| feel| got| have| been)*(?: (?:so|very|really|just))* (?:not (?:so |very |at all |really )?happy|unhappy|ripped off|cheated|scammed)\b/, "not happy"],
  [/\b(?:my money back|a refund|(?:is|was|its|looks) (?:a )?(?:fake|counterfeit))\b/, "not happy"],
  [/\b(?:grand(?:father|mother|pa|ma|dad|parents)|granddad)s?\b.*\b(?:box|boxes|collection|binders?|cards)\b.*\b(?:who|where|what|sell|buys?|worth)\b/, "grandfather box"],
  [/\b(?:box|boxes|collection|binders?|cards) (?:from|of|that belonged to) (?:my|our) (?:late |old )?(?:grand(?:father|mother|pa|ma|dad|parents)|granddad|father|mother|dad|mom|uncle|aunt)\b/, "grandfather box"],
];
const GO = /^(?:so |and )?where (?:do|does|can|could|should|would|will) (?:the |all the )?(.+?) (?:go|start|trade|play|sit|meet|begin)(?: to (?:trade|play|start|meet|learn|buy)\b.*)?(?: here| today| at (?:the|this) show)?$/;
const PERSON = /\b(?:vendors?|sellers?|dealers?|man|woman|guy|lady|person|nobody|no one|somebody|someone|anybody|anyone|table|booth|stand|they|he|she)\b/, GONE = /\b(?:not (?:there|here|back|at)|isnt|arent|wasnt|nobody|no one|gone|away|back|empty|closed|left|missing|return(?:s|ing)?)\b/;
const BOOTH = /\b(?:at|in|to|from|booth|table|stand) (?:(?:booth|table|stand) )?([a-z]{1,2}[ -]?\d{1,3})\b|\b(?:booth|table|stand) (\d{1,3})\b/;

/** The short way to say it, or "" when it is none of these. */
export function plainly(typed: string): string {
  const q = typed.toLowerCase().replace(/[\u2019\u2018']/g, "").replace(/[^\p{L}\p{N}\s-]+/gu, " ").replace(/\s+/g, " ").trim(), n = q.split(" ").length;
  if (n < 3) return "";
  const go = GO.exec(q)?.[1];
  if (go && !/^(?:i|we|you)\b/.test(go)) return go;
  const booth = PERSON.test(q) && GONE.test(q) ? BOOTH.exec(q) : null;
  if (booth) return (booth[1] ?? booth[2]).toUpperCase();
  return SAID.find(([re]) => re.test(q))?.[1] ?? "";
}

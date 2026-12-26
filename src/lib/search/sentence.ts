// Whole sentences about the hall, as they are said at a help desk, and the one word that says the same: "where do beginners go to trade" is
// "beginners". Looked at only when the words as typed are on no card and name no place.
const SAID: readonly (readonly [RegExp, string])[] = [
  // A slab is something to look for, and having a card graded is a table: "graded" comes after the card, or somebody grades.
  [/\b(?:(?:can|could|do|should) (?:i|we) (?:get|have)|(?:to|where|how) get|getting|having) (?:\S+ )*?(?!(?:is|are|already|psa|bgs|beckett|cgc|sgc|not|or|and) )\S+ (?:graded|slabbed)(?: (?:here|today|now|at (?:the|this) show))?$/, "grading"],
  [/\b(?:get|have) (?:(?:my|our|a|this|these|some) )?(?:\S+ )?(?:cards?|slabs?|this|these|it|them|one) (?:graded|slabbed)\b/, "grading"],
  [/\b(?:wants?|needs?|like|got) (?:(?:to|have|get) )*(?:my|our|this|these|his|her|their) (?:\S+ ){0,3}?(?:graded|slabbed)(?: (?:here|today|now|please|at (?:the|this) show))*$/, "grading"],
  [/\bcan (?:my|our|a|this|these) .*\bbe (?:graded|slabbed)\b/, "grading"],
  [/\b(?:grades?|grading|slab) (?:my|our|a|the|this|these|some|your|his|her) (?:[a-z]+ )?cards?\b/, "grading"],
  [/^(?:who|does|do|can|is|will)\b.*(?<!\b(?:high|low|mid|top|better) )\b(?:grades?|grading) (?:[a-z]+ )?cards?\b/, "grading"],
  [/\b(?:to|can i|can we|you|somebody|someone|they|anybody|anyone|please) grade (?:my|our|this|these|his|her|their) \S+/, "grading"],
  [/^(?:is|are|will) (?:psa|bgs|beckett|cgc|sgc|(?:the |any )?grad(?:ers?|ing company)) (?:be )?(?:here|there|at|coming)\b/, "grading"],
  [/\b(?:submit|send|drop off|hand in)\b.*\b(?:psa|bgs|beckett|cgc|sgc|grading|grader)\b/, "grading"],
  [/\b(?:i|we)(?: am|m| was|re| are| were| feel| got| have| been)*(?: (?:so|very|really|just))* (?:not (?:so |very |at all |really )?happy|unhappy|ripped off|cheated|scammed)\b/, "not happy"],
  // Taken, gone, broken: what to do stands on the help page.
  [/\b(?:stole|stolen|robbed|pickpocket(?:ed)?|theft)\b/, "lost slab"],
  [/\b(?:wallet|phone|binder|bag|purse|backpack|keys?|slabs?|cards?|box|jacket|glasses) (?:(?:is|are|was|were|has|have|been|got|just|all) )*(?:gone|missing|lost|disappeared)\b/, "lost slab"],
  [/\b(?:i|we) (?:have |just )*(?:lost|left|dropped|forgot|misplaced) (?:my|our|a|the)\b/, "lost slab"],
  [/\bgave (?:me|us) (?:the |a )?wrong\b/, "not happy"],
  // Lost in the hall, and the places of a hall in any sentence that asks the way.
  [/\b(?:to|is|find|for|at) (?:the )?(?:nearest )?entrance\b/, "entrance"],
  [/\b(?:to|is|are|find|for) (?:the |a )?(?:nearest )?(?:restroom|bathroom|toilet|washroom)s?\b/, "restrooms"],
  [/^(?:help )?(?:i am|im|we are|were) (?:(?:totally|completely|so) )?lost(?: (?:here|in (?:here|the hall|this hall)|help|please))*$/, "help desk"],
  [/\b(?:bought|sold (?:me|us)|got|paid)\b.*\b(?:damaged|broken|fake|bent|cracked|trimmed|ruined|(?:the )?wrong (?:card|one))\b/, "not happy"],
  [/\b(?:my money back|a refund|(?:is|was|its|looks) (?:a )?(?:fake|counterfeit))\b/, "not happy"],
  [/\b(?:grand(?:father|mother|pa|ma|dad|parents)|granddad)s?\b.*\b(?:box|boxes|collection|binders?|cards)\b.*\b(?:who|where|what|sell|buys?|worth)\b/, "grandfather box"],
  // One word that says it, whatever stands around it.
  [/\b(?:eat|hungry|thirsty|snacks?|lunch|breakfast|coffee|something to drink)\b/, "food"],
  // Before "way out": "where is the nearest emergency exit".
  [/\b(?:fire|emergency) (?:exits?|alarms?)\b|\balarm(?: is| s)? (?:ringing|sounding|going off)\b|\bevacuat(?:e|ed|ing|ion)\b/, "evacuation"],
  [/\bway out\b|\b(?:get|go|walk) (?:out|outside)\b(?! of (?:the )?(?:case|binder|box))|\bleave the (?:hall|building|show)\b/, "exit"],
  [/^(?:so |and |hi |hello )*(?:what time|when|until when|till when|how long|how late)\b.*\b(?:clos(?:e|es|ing)|open|opens|over|ends?|finish(?:es)?)\b/, "door times"],
  [/\b(?:i|we|he|she|they)(?: am| are| is|m|re)? (?:(?:want|wants|would like|like|need|needs|have|has|trying|try|here|came|come|going|hoping|looking|id|wed|can|could|do|should|also|just|really) )*(?:to )?sell(?:ing)?\b/, "sell my cards"],
  [/\bwho (?:(?:here|would|will|wants? to|is|else|all|might|can|could|at this show) )*(?:buys?|buying)\b|\b(?:does|do|would|will|is) (?:anyone|anybody|someone|somebody) (?:here )?(?:want to )?(?:buy|buying)\b/, "sell my cards"],
  [/\b(?:i am|im|we are|were|she is|he is|shes|hes|(?:my|our) \S+ is) (?:(?:all|both|very|really|totally|completely|quite|pretty|brand|so) )*(?:new(?! \S*(?:cards?|packs?|binder|slabs?)\b)|beginners?)\b|\bfirst (?:time|card show|show)\b/, "beginners"],
  [/\b(?:box|boxes|collection|binders?|cards) (?:from|of|that belonged to) (?:my|our) (?:late |old )?(?:grand(?:father|mother|pa|ma|dad|parents)|granddad|father|mother|dad|mom|uncle|aunt)\b/, "grandfather box"],
];
const GO = /^(?:so |and )?where (?:do|does|can|could|should|would|will) (?:the |all the )?(.+?) (?:go|start|trade|play|sit|meet|begin)(?: to (?:trade|play|start|meet|learn|buy)\b.*)?(?: here| today| at (?:the|this) show)?$/;
const PERSON = /\b(?:vendors?|sellers?|dealers?|man|woman|guy|lady|person|nobody|no one|somebody|someone|anybody|anyone|table|booth|stand|they|he|she)\b/, GONE = /\b(?:not (?:there|here|back|at)|isnt|arent|wasnt|nobody|no one|gone|away|back|empty|closed|left|missing|return(?:s|ing)?)\b/;
const BOOTH = /\b(?:at|in|to|from|booth|table|stand) (?:(?:booth|table|stand) )?([a-z]{1,2}[ -]?\d{1,3})\b|\b(?:booth|table|stand) (\d{1,3})\b/;

const SOMEBODY = /\b(?:friends?|brother|sister|son|daughter|husband|wife|dad|mom|somebody|someone|anybody|anyone|me|us|waiting|meet|meeting)\b/;
const AROUND = new Set("how do does can could i we you get go to the a an at in is are was where who what which way from here there please find me show tell take walk on right now booth table stand vendor vendors seller sellers dealer dealers man woman guy lady person people with their his her sits s need want looking for hello hi excuse and know".split(" "));

/** The short way to say it, or "" when it is none of these. */
export function plainly(typed: string): string {
  const q = typed.toLowerCase().replace(/[\u2019\u2018']/g, "").replace(/[^\p{L}\p{N}\s-]+/gu, " ").replace(/\s+/g, " ").trim(), n = q.split(" ").length;
  if (n < 3) return "";
  const go = GO.exec(q)?.[1];
  if (go && !/^(?:i|we|you)\b/.test(go)) return go;
  const booth = PERSON.test(q) && GONE.test(q) ? BOOTH.exec(q) : null;
  if (booth) return (booth[1] ?? booth[2]).toUpperCase();
  const said = SAID.find(([re]) => re.test(q))?.[1];
  if (said) return said;
  // "How do I get to booth H13 from here", "where is the vendor at B07": one booth, and only words around it.
  // "From C12 to F09" is about F09. With somebody in the sentence it is about people, and not a card at that booth.
  const all = [...q.matchAll(new RegExp(BOOTH, "g"))], to = all.length > 1 ? all.filter((m) => /^to /.test(m[0])) : all, at = to.length === 1 ? (to[0][1] ?? to[0][2]) : "";
  return at && (SOMEBODY.test(q) || all.reduce((s, m) => s.replace(m[1] ?? m[2], " "), q).split(/\s+/).every((w) => !w || AROUND.has(w))) ? at.toUpperCase() : "";
}

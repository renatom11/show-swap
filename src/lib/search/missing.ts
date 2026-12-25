// "I can't find my daughter": a person is missing. This comes before everything else a search can mean, so it is read before a table that is glad to
// see kids, a card or a vendor. Better once too often than not at all; only a thing that somebody lost, or looks for on behalf of a child, is not it.
const WHO = String.raw`(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|grandsons?|granddaughters?|grandchild(?:ren)?|grandkids?|nephews?|nieces?|toddlers?|bab(?:y|ies)|brothers?|sisters?|mom|mum|mommy|mother|dad|daddy|father|parents|grandma|grandpa|grandmother|grandfather|husband|wife|friend|people|person|enfants?|fils|filles?|garcon|frere|soeur|mere|pere)`;
const WHOSE = String.raw`(?:my|our|a|an|the|his|her|their|mon|ma|mes|un|une|notre|nos)`, SMALL = String.raw`(?:(?:little|young|small|older?|younger|petite?|\d{1,2}|years?|yrs?|yo|other|two|three) )*`;
/** What comes after it is a thing: "my son's binder", "a card for my son". */
const THING = String.raw`(?! (?:s )?(?:an?|any|some|cards?|binders?|slabs?|phones?|wallets?|bags?|box(?:es)?|toys?|decks?|sleeves?|coat|jacket|keys?|backpack|charizard|pikachu)\b)`;
const LOSE = String.raw`(?:(?:can ?not|cant|can t|could ?not|couldnt|dont|do not|didnt|did not) (?:find|see|know where)|(?:have |has |just |ive |weve )*lost|lost sight of|(?:is |are )?missing|(?:im |i am |we are |were )?(?:looking|searching) (?:everywhere )?for|separated from|jai perdu|ai perdu|avons perdu|perdu|(?:ne )?(?:trouve|vois|trouvons) (?:pas|plus)|cherche)`;
const GONE = String.raw`(?:(?:is|are|has|have|was|got|went|just|gone|been|s|est|sont|a|ont) )*(?:lost|missing|gone|disappeared|vanished|wandered off|ran off|run away|ran away|separated|not here|nowhere|perdue?s?|disparue?s?)`;
const RULES = [
  new RegExp(String.raw`\b${LOSE} (?:${WHOSE} )${SMALL}${WHO}\b${THING}`),
  new RegExp(String.raw`^(?:(?:help|a) )*(?:lost|missing) ${SMALL}${WHO}(?: (?:here|help|please|at (?:the|this) show))?$`),
  new RegExp(String.raw`\b(?:${WHOSE} )?${SMALL}${WHO} ${GONE}(?! (?:his|her|their|my|the|a|some|in|to|for|at|by|on|home) )(?: |$)`),
  new RegExp(String.raw`^(?:do you know |(?:has|have) (?:anyone|anybody|somebody|you) seen |ou (?:est|sont) )?(?:where(?: is|s| are| did)? )?(?:my|our|mon|ma|notre) ${SMALL}${WHO}(?: (?:go|went|at|gone))?$`),
];
/** Asked for, not lost: "my son" alone and "for my son" are about what a child likes, and a "looking for" with cards in it is about cards. */
const NOT = /^(?:my|our|mon|ma|notre) \S+(?: \S+)?$|\bfor (?:my|our|a|the) (?:\S+ )*(?:cards?|gift|present)\b|\b(?:cards?|packs?|deck) for\b/;

export function someoneMissing(q: string): boolean {
  const said = (q.normalize("NFKD").replace(/[\p{M}'’‘]/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
  if (said.length < 6 || said.length > 200) return false;
  return RULES.some((r, i) => r.test(said) && !(i !== 2 && NOT.test(said)));
}

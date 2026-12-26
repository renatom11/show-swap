// "I can't find my daughter": a person is missing. This comes before everything else a search can mean, so it is read before a table that is glad to
// see kids, a card or a vendor. Better once too often than not at all; only a thing that somebody lost, or looks for on behalf of a child, is not it.
const WHO = String.raw`(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|grandsons?|granddaughters?|grandchild(?:ren)?|grandkids?|nephews?|nieces?|toddlers?|bab(?:y|ies)|brothers?|sisters?|mom|mum|mommy|mother|dad|daddy|father|parents|grandma|grandpa|grandmother|grandfather|husband|wife|friend|people|person|enfants?|fils|filles?|garcon|frere|soeur|mere|pere)`;
const WHOSE = String.raw`(?:my|our|a|an|the|his|her|their|mon|ma|mes|un|une|notre|nos)`, SMALL = String.raw`(?:(?:little|young|small|old(?:er)?|younger|petite?|\d{1,2}|years?|yrs?|yo|other|two|three) )*`;
/** What comes after it is a thing: "my son's binder", "a card for my son". */
const THING = String.raw`(?! (?:s )?(?:an?|any|some|cards?|binders?|slabs?|phones?|wallets?|bags?|box(?:es)?|toys?|decks?|sleeves?|coat|jacket|keys?|backpack|charizard|pikachu)\b)`;
const LOSE = String.raw`(?:(?:can ?not|cant|can t|could ?not|couldnt|dont|do not|didnt|did not) (?:find|see|know where)|(?:have |has |just |ive |weve )*lost|lost sight of|(?:is |are )?missing|(?:im |i am |we are |were )?(?:looking|searching) (?:everywhere )?for|separated from|jai perdu|ai perdu|avons perdu|perdu|(?:ne )?(?:trouve|vois|trouvons) (?:pas|plus)|cherche)`;
const GONE = String.raw`(?:(?:is|are|has|have|was|got|went|just|gone|been|s|est|sont|a|ont) )*(?:lost|missing|gone|disappeared|vanished|wandered off|ran off|run away|ran away|separated|not here|nowhere|perdue?s?|disparue?s?)`;
const RULES = [
  new RegExp(String.raw`\b${LOSE} (?:${WHOSE} )${SMALL}${WHO}\b${THING}`),
  new RegExp(String.raw`^(?:(?:help|a) )*(?:lost|missing) ${SMALL}${WHO}(?: (?:here|help|please|at (?:the|this) show))?$`),
  new RegExp(String.raw`\b(?:${WHOSE} )?${SMALL}${WHO} ${GONE}(?! (?:his|her|their|my|the|a|some|in|to|for|at|by|on|home) )(?: |$)`),
  // "My little girl was here and now she is gone."
  new RegExp(String.raw`\b${WHOSE} ${SMALL}${WHO} (?:was|were) (?:\S+ ){0,8}?(?:(?:he|she|they|hes|shes|theyre)(?: \S+)? ${GONE}|(?:cant|can not|cannot|dont|couldnt) (?:find|see))(?: |$)`),
  new RegExp(String.raw`\b(?:has|have|did) (?:anyone|anybody|somebody|you|u) (?:seen|see) ${WHOSE} ${SMALL}${WHO}\b${THING}(?:$| (?:with|in|wearing|who|here|about|he|she|around|anywhere|named|called)\b)`),
  new RegExp(String.raw`^(?:do you know |(?:has|have) (?:anyone|anybody|somebody|you) seen |ou (?:est|sont) )?(?:where(?: is|s| are| did)? )?(?:my|our|mon|ma|notre) ${SMALL}${WHO}(?: (?:go|went|at|gone))?$`),
];
/** A child that a stranger found, or that is alone. The words for a child only: "found a friend" is no child. */
const YOUNG = String.raw`(?:child(?:ren)?|kids?|boys?|girls?|toddlers?|bab(?:y|ies)|enfants?|garcon|fille)`;
const ALONE = String.raw`(?:alone|lost|crying|scared|by (?:him|her|it|them)sel(?:f|ves)|without (?:(?:his|her|their|its|a|any|an) )?(?:parents?|mom|mum|mother|dad|father|family|adults?|grown ?ups?|anyone|anybody)|(?:cant|can not|cannot|doesnt|does not|dont) (?:find|know where)|has no parents|nobody (?:is )?with|seule?s?|perdue?s?|pleure)`;
const FOUND = [
  new RegExp(String.raw`\b(?:found|trouve) (?:${WHOSE} |this |some |somebodys |someones )?(?:(?:lost|crying|missing|little|young|small) )*${YOUNG}(?:$| (?:here|alone|at|by|in|near|who|that|and|crying|without|with no|wandering|walking|standing|lost|is|what|please|seule?)\b)`),
  new RegExp(String.raw`\b(?:a|the|this|some|one|une?|theres a|somebodys|someones) ${SMALL}(?:(?:lost|little|young|small) )*${YOUNG}\b(?! (?:s )?(?:cards?|binders?)\b)(?: \S+){0,5}? ${ALONE}\b`),
  new RegExp(String.raw`^(?:(?:lost|crying|scared) )+(?:little )?${YOUNG} (?:here|at|alone|by)\b`),
];
/** Somebody is sick or hurt. "Nurse Joy" and "Doctor Doom" are cards. */
const HURT = [
  /^(?:(?:i|we) )?(?:(?:need|want|call|get|find|where is|is there|the|an?|any) )*(?:first aid(?: (?:kit|station|room|post))?|doctors?|medics?|nurse|paramedics?|ambulance|defibrillator|aed)(?: (?:here|please|now|at (?:the|this) show|in the (?:hall|house|building)))*$/,
  /\b(?:an?|any|call|need(?: the)?) (?:doctor|medic|nurse|paramedic|ambulance|first aid)\b(?! (?:card|joy|doom|strange|octopus|who)\b)/,
  /\b(?:i|we|he|she|they|somebody|someone|(?:my|our|a|the|this) \S+)(?: (?:am|m|is|are|s|was|just|has|have|got|feels?|feeling|very|so|really|a bit))* (?:sick|ill|unwell|dizzy|faint(?:ed|ing)?|hurt|injured|bleeding|collapsed|unconscious|passed out|not breathing|choking|having (?:an? )?(?:heart attack|seizure|stroke|allergic reaction)|chest pains?)(?! (?:cards?|pulls?|slabs?|of|by)\b)/,
  /\bim (?:(?:very|so|really|feeling|a bit) )*(?:sick|ill|unwell|dizzy|hurt|injured|bleeding)(?! (?:of|cards?)\b)/,
  /^(?:heart attack|seizure|emergency|medical emergency|allergic reaction|bleeding|chest pains?|cpr|not breathing)(?: (?:here|help))?$/,
  // A frightened person says what they see: "does not wake up", "pain in his chest". A display that fell over is nobody.
  /\bunconscious\b|\bpains? in (?:the|my|his|her|their) (?:chest|heart|arm)\b|\b(?:chest|heart) (?:hurts|is hurting)\b/,
  /\b(?:wont|will not|doesnt|does not|didnt|did not|cant|can not|cannot|not|isnt) (?:wak(?:e|ing) up|respond(?:ing)?|mov(?:e|ing) any ?more|breath(?:e|ing))\b|\b(?:trouble|problems?|hard|difficulty) (?:to )?breath(?:e|ing)\b/,
  new RegExp(String.raw`\b(?:i|he|she|somebody|someone|${WHOSE} ${SMALL}(?:${WHO}|m[ae]n|wom[ae]n|guy|lady|vendor|visitor|customer|seller)) (?:(?:just|has|have) )*(?:fell|fallen)(?: (?:down|over|hard|and|at|here|from|off|on)\b|$)`),
  new RegExp(String.raw`\b(?:i|he|she|somebody|someone|${WHOSE} ${SMALL}(?:${WHO}|m[ae]n|wom[ae]n|guy|lady|vendor|visitor|customer|seller)) (?:(?:is|am|was|just) )*(?:lying|laying|lies) (?:(?:down|there|still) )*(?:on|in|at|here)\b`),
  /\ballergic\b|\b(?:ate|eaten) (?:a |some |the )?(?:pea)?nuts?\b|\bpregnant\b.*\b(?:bad|pains?|hurts?|sick|help|water|bab(?:y|ies)|well)\b/,
  /\b(?:feels?|feeling) (?:(?:very|so|really) )*(?:bad|awful|terrible|not (?:so |very )?(?:good|well))\b(?! (?:about|for|that|trade|deal)\b)/,
  // Smoke is no person, but the way is the same: to the nearest staff, at once.
  /\b(?:smell|see|theres|there is) (?:(?:some|a|the|of) )?(?:smoke|gas|fire|something burning|burning)\b(?! (?:types?|energy|pokemon|cards?|red|stone)\b)|\b(?:something|table|booth|hall|building|bin) (?:is |s )?(?:burning|on fire)\b/,
];

/** Asked for, not lost: "my son" alone and "for my son" are about what a child likes, and a "looking for" with cards in it is about cards. */
const NOT = /^(?:my|our|mon|ma|notre) \S+(?: \S+)?$|\bfor (?:my|our|a|the) (?:\S+ )*(?:cards?|gift|present)\b|\b(?:cards?|packs?|deck) for\b/;

/** Somebody in the hall bothers them. "Creepy Crawlies", "Following" and "Stalker" are cards, and "follow me on Instagram" is on a sign. */
const ME = String.raw`(?:me|us|(?:my|our|a|this|the) (?:little |young |\d{1,2} year old )?(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|friends?|sister|brother|wife|husband|mom|grandson|granddaughter|helper))`;
const WHOEVER = String.raw`(?:guys?|m[ae]n|dudes?|persons?|people|wom[ae]n|vendors?|visitors?|customers?|sellers?|dealers?|kids?|boys?|teenagers?|somebody|someone)`, ODD = String.raw`(?:creepy|weird|drunk|aggressive|angry|violent|furious)`;
const BOTHERED = [
  new RegExp(String.raw`\b(?:bother(?:s|ed|ing)?|harass(?:es|ed|ing)?|follow(?:s|ed|ing)|stalk(?:s|ed|ing)?|threaten(?:s|ed|ing)?|bull(?:y|ies|ied|ying)|touch(?:es|ed|ing)|grab(?:s|bed|bing)|scar(?:es|ing)|grop(?:es|ed|ing)|hit(?:s|ting) on|star(?:es|ing) at|(?:yell|scream|shout)(?:s|ed|ing) at|film(?:s|ed|ing)|(?:takes|taking|took) (?:(?:a|some|many) )?(?:photos?|pictures?|pics?|videos?) of|(?:angry|mad|furious) (?:at|with)) ${ME}\b(?! on (?:instagram|insta|twitter|x|tiktok|facebook|youtube|whatnot)\b)`),
  /^(?:(?:being|getting|im|i am) )?(?:creepy|creeps?|harass(?:ing|ment|ed)|stalk(?:ing|ed)|unsafe|bother(?:ed|ing)|bull(?:ied|ying)|threatened)(?: (?:here|help|please|at (?:the|this|my) (?:show|table|booth)))*$/,
  new RegExp(String.raw`\b(?:wants?|wanted|going|gonna|tr(?:y|ies|ied|ying)|threatens|threatened) (?:to )?(?:hit|hurt|punch|beat|fight|kill|attack|rob|touch|grab) ${ME}\b`),
  // "Stranger Things" is on cards.
  new RegExp(String.raw`\bstrangers?(?: (?:is|are|was|keeps?|has|just|who))* (?:talk|speak|spoke|walk|came|come|ask|offer|g[ia]ve|tak|took|want)\S*(?: \S+){0,3}? ${ME}\b`),
  // "Fight" and "Security" are on cards: a fight that is going on, and somebody who is called.
  /\b(?:theres|there is|its|broke out|breaking out|big|started) (?:a |an )?(?:fist ?)?fight\b|\bfight (?:at (?:the |this |my )?(?:table|booth|entrance|door|show|\w\d+)|broke out|going on|here)\b|^(?:fist ?fight|people fighting)$/,
  /^(?:(?:please|can you|can somebody|somebody|i|we|need|want|call|get|find|where is|where are|is there|the|to|any) )*(?:security(?: guards?)?|police|cops?)(?: (?:here|please|now|help|at (?:the|this) show|desk|office))*$/,
  new RegExp(String.raw`\b${ODD} (?:old |young |drunk )?${WHOEVER}\b(?! (?:cards?|al)\b)`),
  new RegExp(String.raw`\b(?:${WHOEVER}|he|she|they|hes|shes|theyre)(?: (?:here|there|at \S+|is|are|was|were|being|acting|getting|so|very|really|a bit))* (?:creepy|weird|drunk|aggressive|angry|violent|furious|a (?:creep|stalker)|harassing|stalking|(?:fighting|yelling|shouting|screaming)(?! (?:types?|energy|pokemon)\b))\b(?! (?:cards?|pokemon|about|birds?)\b)`),
  /\b(?:feel|feels|feeling|am|im|are|getting|being) (?:(?:so|very|really|a bit|being|getting) )*(?:unsafe|not safe|threatened|harassed|bothered|followed|stalked|bullied|uncomfortable|(?:scared|afraid) of (?:him|her|them|a|this|that|the|some) \S)/,
  /\b(?:dont|do not|not|doesnt) feel(?:ing)? (?:(?:so|very|really|at all) )*safe\b/,
  /\b(?:wont|will not|doesnt|does not|not|dont) (?:leave|leaving) (?:me|us|my \S+) alone\b/,
  /\bask(?:s|ed|ing)?(?: (?:me|us|my \S+))?(?: (?:for|about))? (?:how old (?:i am|we are|she is|he is|are you)|(?:my|her|his) (?:age|phone number|address)|where (?:i|we) live|if (?:i am|im|we are) alone)\b/,
  /\b(?:quelquun|il|elle|homme|type|mec) (?:me|nous) (?:suit|harcele|derange|embete|touche)\b/,
];

/** Somebody who is no family wants to go somewhere with a child: three things in one sentence, in any order. "My wife took our son home" has no stranger. */
const STRANGER = /\b(?:he|she|hes|shes|they|somebody|someone|strangers?|(?:an?|some|this|that|the|one|old(?:er)?) (?:\S+ )?(?:m[ae]n|guys?|dudes?|wom[ae]n|lady|persons?|vendors?|dealers?|sellers?|adults?|teenagers?))\b/;
const CHILD = String.raw`(?:my|our|a|the|this) (?:(?:little|young|small|\d{1,2}|years?|old) )*(?:sons?|daughters?|kids?|child(?:ren)?|boys?|girls?|grandsons?|granddaughters?|grandkids?|nephews?|nieces?|brothers?|sisters?)`;
const A_CHILD = new RegExp(String.raw`\b${CHILD}\b`);
const AWAY = /\b(?:tak(?:es?|ing)|took|bring(?:s|ing)?|go(?:es|ing)?|went|come|walk(?:s|ed|ing)?|lead(?:s|ing)?|lur(?:es?|ed|ing)|invit(?:es?|ed|ing)|show(?:s|ed|ing)?|meet)(?: \S+){0,9}? (?:outside|(?:his|her|their|the|a) (?:car|van|truck)|house|home|hotel|parking|garage|away|somewhere)\b/;
const CANDY = new RegExp(String.raw`\b(?:g[ia]ves?|giving|offer(?:s|ed|ing)?)(?: ${CHILD})?(?: \S+){0,2} (?:candy|candies|sweets|beer|alcohol|drugs)\b`);
const luring = (said: string) => STRANGER.test(said) && A_CHILD.test(said) && !/^(?:(?:can|could|should|where|when|how|may) )*(?:i|we)\b(?! (?:dont|do not) know\b)/.test(said) && (AWAY.test(said) || CANDY.test(said));
const TAKEN = new RegExp(String.raw`${STRANGER.source} (?:(?:has|have|just) )*(?:took|taken|kidnapped|left with|(?:walked|ran|went) (?:away|off|out) with) ${CHILD}(?: (?:and .*|away|with (?:him|her|them)))?$`);

/** What comes before any card: a child that somebody found, a person that is missing, somebody sick or hurt, somebody who is bothered. "" for everything else. */
export function urgent(q: string): "" | "found" | "missing" | "hurt" | "bothered" {
  const said = (q.normalize("NFKD").replace(/[\p{M}'’‘]/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
  if (said.length < 3 || said.length > 200) return "";
  if (HURT.some((r) => r.test(said))) return "hurt";
  if (FOUND.some((r) => r.test(said))) return "found";
  if (TAKEN.test(said)) return "missing";
  if (luring(said)) return "bothered";
  return said.length > 5 && RULES.some((r, i) => r.test(said) && !(i !== 2 && NOT.test(said))) ? "missing" : BOTHERED.some((r) => r.test(said)) ? "bothered" : "";
}

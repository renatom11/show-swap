// What the words on one card mean, for somebody who does not collect, and where a grader lets anybody check a number. Only what is on that
// card: no page has a dictionary.
import { conditionCode } from "@/lib/shape";
import { INTENT_LABEL, LOCATION_LABEL, type Card, type CardLocation } from "@/lib/types";

type Worded = Pick<Card, "category" | "set_name" | "variant" | "condition" | "grader" | "grade" | "cert_number" | "intent">;
/** What the page says about it at this show. */
export interface AtShow { location: CardLocation; /** It can be asked for. */ hold: boolean; /** Its number comes from the vendor. */ own: boolean }
export interface Word { word: string; means: string }

const RAW = " It has no slab, so this is how the vendor sees it: look for yourself.";
const CONDITIONS: Record<string, string> = {
  "EX-MT": "Excellent to Mint: hardly any wear.", "VG-EX": "Very Good to Excellent: some wear, and still a nice card.", GD: "Good: a lot of wear, in spite of the name.", FR: "Fair: heavy wear, such as creases and rounded corners.", PR: "Poor: worn out, torn or written on.",
  M: "Mint: as if it had just come out of the pack.", NM: "Near Mint: looks almost new.", EX: "Excellent: a little wear if you look closely.", LP: "Lightly Played: small marks, such as light wear on the edges.",
  VG: "Very Good: wear you can see, in spite of the name.", MP: "Moderately Played: wear you can see at once.", HP: "Heavily Played: a lot of wear, such as creases or worn corners.", DMG: "Damaged: bent, torn, wet or written on.",
};
const GRADERS: Record<string, string> = { PSA: "PSA", BGS: "Beckett", SGC: "SGC", CGC: "CGC" };
const TONGUE = /\b(japan(?:ese)?|jpn?|korean?|chin(?:ese|a)|german|french|italian|spanish|portuguese|thai|indonesian)\b/i;
const NAMES: Record<string, string> = { jap: "Japanese", jp: "Japanese", jpn: "Japanese", kor: "Korean", chi: "Chinese" };
/** The first that fits: "Reverse Holo" is no Holo. */
const PRINTS: readonly (readonly [RegExp, string, string])[] = [
  [/\b(1st|first) ed(ition)?\b/i, "1st Edition", "From the first time these cards were printed. Later printings of the same card are more common."],
  [/\breverse (holo|foil)/i, "Reverse Holo", "The card shines around the picture, not in it."],
  [/\b(holo|foil|holofoil)\b/i, "Holo", "The picture shines when you tilt the card."],
  [/\b(alternate art|alt art|full art|illustration rare|art rare)\b/i, "Art cards", "The picture is a special one that covers most of the card."],
  [/\b(double|ultra|hyper|secret|super|shiny|rainbow|enchanted)\b.*\brare\b/i, "Rare", "How seldom it turns up in a pack. It says nothing about the shape it is in."],
  [/\b(rookie|rc)\b/i, "Rookie", "From the player’s first year on cards."],
  [/\b(refractor|prizm|silver)\b/i, "Shiny version", "The same card as the plain one, printed on shiny stock in smaller numbers."],
];

const outOfTen = (grade: string): string => {
  const n = Number(grade);
  if (!grade || Number.isNaN(n)) return /auth/i.test(grade) ? "“Authentic” means they say it is real and give it no number." : "";
  return `${grade} is out of 10: ${n >= 10 ? "as good as they come" : n >= 9 ? "almost perfect" : n >= 7 ? "small flaws only" : n >= 5 ? "wear you can see" : "a lot of wear"}.`;
};

/** The small words that stand beside every card, for somebody who has never been to a show. */
function wordsAt(c: Worded, { location, hold, own }: AtShow): Word[] {
  const out: Word[] = [];
  if (location === "on_floor") out.push({ word: LOCATION_LABEL.on_floor, means: "It lies there for you to see, in the glass case or in a box. Walk up and look." });
  if (location === "behind_case") out.push({ word: "Behind the case", means: "The vendor has it there, but not in sight. Ask to see it." });
  if (location === "off_site") out.push({ word: LOCATION_LABEL.off_site, means: "The vendor has it somewhere else. You can ask them to bring it." });
  if (own) out.push({ word: "Value in the vendor’s own file", means: "A number from the vendor’s own list. Nobody has checked it, and it is not what you pay." });
  if (c.intent === "sale_or_trade") out.push({ word: INTENT_LABEL.sale_or_trade, means: "You can pay for it, or give the vendor cards of yours for it." });
  if (hold) out.push({ word: "Hold", means: "The vendor puts the card aside for you until you come. It is free, and you don’t have to buy it." });
  return out;
}

export function wordsOn(c: Worded, at?: AtShow): Word[] {
  const out: Word[] = at ? wordsAt(c, at) : [], text = `${c.variant} ${c.set_name}`, condition = conditionCode(c.condition);
  if (c.grader) {
    out.push({ word: `${c.grader} ${c.grade}`.trim(), means: `${GRADERS[c.grader] ?? c.grader} is a company that looks at cards, gives them a grade and seals them in hard plastic, called a slab. ${outOfTen(c.grade)}`.trim() });
    if (c.cert_number) out.push({ word: "Cert number", means: "The number on the label of the slab. The company that graded it can tell which card belongs to it." });
  } else if (Object.hasOwn(CONDITIONS, condition)) out.push({ word: c.condition, means: CONDITIONS[condition] + RAW });
  if (c.intent === "pc") out.push({ word: "PC, personal collection", means: "Not for sale. The vendor keeps this one and only shows it." });
  if (c.intent === "for_trade") out.push({ word: INTENT_LABEL.for_trade, means: "The vendor wants other cards for it, not money." });
  const tongue = TONGUE.exec(`${text} ${c.category}`)?.[1].toLowerCase();
  if (tongue) {
    const name = NAMES[tongue] ?? NAMES[tongue.slice(0, 3)] ?? tongue[0].toUpperCase() + tongue.slice(1);
    out.push({ word: name, means: `The words on the card are in ${name}, not in English.` });
  }
  for (const [re, word, means] of PRINTS) {
    if (word === "Holo" && out.some((o) => o.word === "Reverse Holo")) continue;
    const said = re.exec(c.variant);
    if (said) out.push({ word: word === "Art cards" || word === "Rare" || word === "Shiny version" ? said[0] : word, means });
  }
  return out;
}

/** `exact`: the address opens this very number. Otherwise the page has a field to put it in. */
export interface CertCheck { href: string; exact: boolean }
/** PSA and CGC take the number in the address. SGC's page is a form only, and of Beckett's no such address is certain. Null: no page is known. */
export function certCheck(grader: string, cert: string): CertCheck | null {
  const n = cert.trim();
  if (!/^[A-Za-z0-9-]{4,20}$/.test(n)) return null;
  switch (grader.trim().toUpperCase()) {
    case "PSA": return /^\d+$/.test(n) ? { href: `https://www.psacard.com/cert/${n}`, exact: true } : { href: "https://www.psacard.com/cert", exact: false };
    case "CGC": return { href: `https://www.cgccards.com/certlookup/${n}/`, exact: true };
    case "SGC": return { href: "https://www.gosgc.com/cert-code-lookup", exact: false };
    case "BGS": case "BVG": case "BCCG": return { href: "https://www.beckett.com/grading/card-lookup", exact: false };
    default: return null;
  }
}

// Pure text helpers shared by the query side (tokenize) and the stored side (the card_search table).

/**
 * One normal form for search, applied to both the query and the card text:
 * NFKD with combining marks removed ("Dončić" -> "doncic", "ÉCLAIR" -> "eclair"), lowercased (Unicode aware,
 * unlike SQLite's lower()), apostrophes of every kind dropped ("Farfetch’d" and "Farfetch'd" -> "farfetchd"),
 * and all other punctuation turned into spaces. A dot survives only between digits so grades like 9.5 stay whole.
 */
export function normalizeText(input: unknown): string {
  if (input === null || input === undefined) return "";
  return String(input)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['\u2018\u2019\u201B\u02BC\u02B9\u0060\u00B4\u2032\uFF07]/g, "")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SearchableCard {
  name: string; set_name: string; card_number: string; variant: string; grader: string; grade: string;
  category: string; year: number | null; condition: string; cert_number: string;
}

/**
 * The first Yu-Gi-Oh! set is called after its best card, "Legend of Blue Eyes White Dragon", so everything in it answered to "bewd". The set is
 * written short, on a card and in a search alike: its whole name still finds the set, and the name of the card only the card.
 */
export const shortSet = (normal: string): string => normal.replace(/\blegend of blue eyes white dragon\b/g, "legend of blue eyes");

/** What somebody wrote about their own card, to go after its search text where they search themselves. "" for nothing. */
export function noteText(...notes: (string | null | undefined)[]): string {
  const text = normalizeText(notes.filter(Boolean).join(" "));
  return text && `${text} `;
}

/** "Near Mint", "NM-MT" and "vg/ex" as one word each. What is not here is found as it is written. */
const KEPT: readonly [RegExp, string][] = [
  [/^(?:m|mint)$/, "m"], [/^(?:nm|near mint)(?: |$)/, "nm"], [/^(?:lp|lightly played|light play(?:ed)?)$/, "lp"], [/^(?:mp|moderately played)$/, "mp"], [/^(?:hp|heavily played)$/, "hp"],
  [/(?:^| )(?:ex|excellent|exc)(?: |$)/, "ex"], [/^(?:vg|very good)(?: |$)/, "vg"], [/^(?:g|gd|good)(?: |$)/, "gd"], [/^(?:f|fr|fair)(?: |$)/, "fr"], [/(?:^| )(?:p|pr|poor)$/, "pr"], [/^(?:d|dmg|damaged)$/, "dmg"],
];
/** In a card's search text and nowhere else: nobody can type "=" (normalizeText). "=g" is a card in a slab, "=r" one without, "=nm" how that is kept. */
function markers(c: SearchableCard): string {
  if (normalizeText(c.grader) || /\d|auth/i.test(c.grade)) return "=g";
  const said = normalizeText(c.condition).replace(/^raw /, "");
  return ["=r", ...KEPT.flatMap(([r, mark]) => (r.test(said) ? [`=${mark}`] : []))].join(" ");
}

/**
 * The card_search text of a card: every searchable field in the same normal form as the query, space separated and
 * space padded so tokens can be matched on word boundaries. Includes grader+grade joined ("psa10") so both
 * "psa 10" and "psa10" match, and at the end the markers above.
 */
export function cardSearchText(c: SearchableCard): string {
  const raw = [
    c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, `${c.grader}${c.grade}`, c.category, c.year ?? "",
    c.condition, c.cert_number,
  ];
  return ` ${shortSet(normalizeText(raw.join(" ")))} ${markers(c)} `;
}

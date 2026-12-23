// Pure text helpers shared by the query side (tokenize) and the stored side (SQL function ss_norm).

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

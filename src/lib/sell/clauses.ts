// What a vendor's sentence asks for and what it turns down: "Pre-1980 baseball and football, raw or graded. No Pokemon". Pure words, no cards.

export interface Clauses {
  /** Each thing they name as wanted, in their words. */
  wants: string[];
  /** Each thing they turn down. */
  nots: string[];
  /** "Everything but Pokemon". */
  all: boolean;
}
const NOT = /(?:^|\s)(?:no|not|nothing|never|without|don['’]?t|do not|won['’]?t|zero)(?=\s)(?!\s+(?:only|just|matter|limits?|problem|too|bad|sure|minimum|rush)\b)/i;
const EXCEPT = /\b(?:except(?:ing)?(?: for)?|excluding|other than|apart from|besides)\b/gi;
const ALL_BUT = /\b(?:(?:every|any)thing(?: else)?|all(?: cards| kinds| sports)?)\s+(?:but|except(?: for)?|other than|apart from|besides)\b(?! not?\b)/gi;
const LEAD = /^(?:(?:i|we|am|are|i['’]?m|buy|buying|buys|buyer of|do|does|take|taking|want|wanting|need|interested in|into|looking (?:for|at)|longer|more|any|for|the|also|please|really|here)\s+)+/i;
/** A new thought: what comes after it is not turned down with the one before. */
const TURN = /^(?:only|mostly|mainly|yes|all|lots of|always|just|buying|i (?:buy|want|take)|we (?:buy|want|take))\b/i;
const tidy = (s: string) => s.replace(/^[\s,:–-]+|[\s,:–-]+$/g, "").replace(LEAD, "").replace(/^else$/i, "").trim();

export function clausesOf(line: string): Clauses {
  const out: Clauses = { wants: [], nots: [], all: false };
  const put = (to: string[], said: string) => { const s = tidy(said); if (s) to.push(s); };
  for (const sentence of line.split(/[.;!?](?=\s|$)|\s[–—-]\s/)) {
    const text = sentence.replace(ALL_BUT, (m) => `${/sports/i.test(m) ? "sports" : "everything"} | `).replace(EXCEPT, " | ");
    const [open, ...except] = text.split("|");
    for (const part of except) for (const p of part.split(/[,/&]|\b(?:and|or|nor|but)\b/i)) put(out.nots, p.replace(NOT, " "));
    // Odd places are what stands between two parts.
    const parts = open.split(/\s*([,/&]|\b(?:and|or|nor|but)\b)\s*/i);
    let no = false;
    for (let i = 0; i < parts.length; i += 2) {
      const between = (parts[i - 1] ?? "").toLowerCase(), m = NOT.exec(parts[i]);
      if (m) {
        put(out.wants, parts[i].slice(0, m.index));
        put(out.nots, parts[i].slice(m.index + m[0].length));
        no = true;
        continue;
      }
      // "No Pokemon, Magic or Yu-Gi-Oh" turns down three. "No Pokemon, Jordan" turns down one.
      const until = parts.findIndex((p, j) => j > i && j % 2 === 0 && (NOT.test(p) || TURN.test(p))), rest = parts.slice(i + 1, until < 0 ? undefined : until - 1).filter((_, j) => j % 2 === 0).map((s) => s.toLowerCase());
      no &&= between !== "but" && !TURN.test(parts[i]) && (between !== "," || (rest.includes("or") || rest.includes("nor")) && !rest.includes("but")) && parts[i].trim() !== "";
      if (/^(?:i (?:buy|take|want) )?(?:everything|anything)$/i.test(parts[i].trim())) out.all = true;
      else put(no ? out.nots : out.wants, parts[i]);
    }
  }
  return out;
}

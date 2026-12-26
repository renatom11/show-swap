// "75 Yount RC", "Yaz 67", "Ken Dryden 72-73": the year as people write it on a sheet of their own, with nobody named who made the card. Only
// in front or at the end, and only offered or asked about where it could be a number too: "99 Wayne Gretzky" is a jersey as well. Pure.
import { conditionCode } from "@/lib/shape";
import { MAKERS } from "./line";

export interface SaidYear { year: number; name: string; /** It can also be a number: somebody has to say. */ ask: boolean }
/** Two digits that people know a player by, and that could be a year. */
const JERSEYS: Record<string, string> = {
  48: "stephenson|hunter", 50: "robinson|betts|singletary", 51: "butkus|ichiro|suzuki|johnson", 52: "lewis|mack|sabathia|webster", 53: "drysdale", 54: "urlacher|white|gossage", 55: "brooks|matsui|seau|hershiser|mutombo", 56: "taylor|buehrle|zubov",
  57: "santana", 58: "lambert", 59: "ham|kuechly", 60: "bednarik", 63: "upshaw", 65: "karlsson", 66: "lemieux|nitschke|puig", 68: "jagr", 72: "fisk", 73: "hannah", 74: "olsen|merlin", 75: "greene|jones", 77: "bourque|coffey|esposito|doncic", 78: "smith",
  80: "rice|largent|winslow", 81: "owens|johnson", 84: "moss|sharpe|webber", 87: "crosby|kelce|gronkowski", 88: "lindros|irvin|kane|page|lamb|pastrnak", 89: "mogilny|ditka",
};
export const yearOf = (yy: number) => (yy > (new Date().getFullYear() + 1) % 100 ? 1900 + yy : 2000 + yy);
/** "72-73" is a season, "10-33" is not. */
const season = (a: string, b?: string) => b !== undefined && Number(b) === (Number(a) + 1) % 100;
const SAID = "(['’])?(\\d\\d)(?:[-/](\\d\\d))?", FRONT = new RegExp(`^${SAID}\\s+(?=\\p{L})(.+)$`, "u"), END = new RegExp(`^(.+?)[\\s,]+(?<!#\\s?|\\b(?:no|no\\.|number|psa|bgs|cgc|sgc|age|area|route|studio|android)\\s+)${SAID}(\\s*(?:[(–—]|-\\s).*)?$`, "iu");

/**
 * `sure`: the list around it, or the card itself, speaks of sports cards. Without that every number is asked about, "Lillie 66" too.
 * Null: no number there that could be a year.
 */
export function yearInName(name: string, sure: boolean): SaidYear | null {
  const f = FRONT.exec(name), e = f ? null : END.exec(name), m = f ? [f[1], f[2], f[3]] : e ? [e[2], e[3], e[4]] : null;
  if (!m || (m[2] && !season(m[1], m[2]))) return null;
  const rest = (f ? f[4] : `${e![1]}${e![5] ? ` ${e![5].trim()}` : ""}`).trim(), yy = Number(m[1]);
  if (!/\p{L}{2}/u.test(rest)) return null;
  const known = new RegExp(`\\b(?:${JERSEYS[yy] ?? "$^"})\\b`, "i").test(rest);
  // From the nineties on, and before the war, a number is as likely something else.
  return { year: yearOf(yy), name: rest, ask: !(m[0] || m[2]) && (!sure || yy < 48 || yy > 89 || known) };
}

const SHAPE = /^(.+?)[\s,]+\(?(g|f|p|gd|good|fr|fair|pr|poor|ex)\+?\)?$/iu, ONE: Record<string, string> = { g: "GD", f: "FR", p: "PR" };
/** "67 Topps Robinson G": G is for good. Only for a card with a year from before 2003 or a maker, which the caller knows. */
export function shapeAtEnd(name: string): { name: string; condition: string } | null {
  const m = SHAPE.exec(name);
  return m && { name: m[1], condition: ONE[m[2].toLowerCase()] ?? conditionCode(m[2]) };
}
const GAMES = /^(?:pok[eé]mon|magic|yu-?gi-?oh|lorcana|one piece|digimon)/i;
export const isGame = (category: string) => GAMES.test(category);

interface Said { name: string; category: string; set_name: string; year: number | null; condition: string; grade: string }
/** Year and condition out of a name that still has them. Null when there is neither. `ask`: the year was not taken, and this is what it would be. */
export function readSaid(c: Said, sure: boolean): { name: string; year: number | null; condition: string; ask?: SaidYear } | null {
  if (isGame(c.category)) return null;
  const maker = MAKERS.test(c.set_name), year = (name: string) => (c.year ? null : yearInName(name, sure || maker));
  let shape = c.condition || c.grade ? null : shapeAtEnd(c.name), y = year(shape?.name ?? c.name);
  if (shape && !maker && (c.year ?? y?.year ?? 9999) >= 2003) { shape = null; y = year(c.name); }
  if (!shape && !y) return null;
  return { name: y && !y.ask ? y.name : shape?.name ?? c.name, year: c.year ?? (y && !y.ask ? y.year : null), condition: shape?.condition ?? c.condition, ...(y?.ask ? { ask: y } : {}) };
}

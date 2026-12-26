// The text to paste with the picture. Every part of it can be checked in the case.
import { normalizeText } from "@/lib/db/text";
import { MANY_TABLES, standingWords } from "@/lib/tables/hall";
import type { CaseAbout, PostCard } from "./choose";

const NUMBERS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const count = (n: number, start = true) => { const w = NUMBERS[n] ?? n.toLocaleString("en-US"); return start ? w : w.toLowerCase(); };
const list = (parts: string[]) => (parts.length < 3 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "a Gengar", "an Umbreon", "Blaine's Charizard", "a PSA 9 Espeon". */
function a(c: Pick<PostCard, "name" | "grader" | "grade">, graded = false): string {
  const words = graded && c.grader ? `${c.grader} ${c.grade} ${c.name}`.replace(/\s+/g, " ") : c.name;
  if (/^\S+['’]s? /i.test(words) || /^the /i.test(words)) return words;
  return `${/^(?:[aeio]|u(?!ni|s\b)|\s*(?:8|11|18)\b)/i.test(words) ? "an" : "a"} ${words}`;
}

/** What is in the case, in one or two sentences. `cards`: what can be in the picture, all of it when there is little; `picks`: what is. */
export function caseLine({ size, own, theme }: CaseAbout, cards: readonly PostCard[], picks: readonly PostCard[]): string {
  if (!picks.length) return "";
  const ask = picks.some((c) => c.behind) ? "Ask." : "Come and look.";
  if (size <= 4) {
    const all = [...picks, ...cards.filter((c) => !picks.includes(c))];
    const names = list(all.map((c) => `${a(c, true)}${c.toSee ? " just to see" : c.behind ? " behind the case" : ""}`));
    return size === 1 ? `One card so far: ${names}. ${ask}` : `${count(size)} cards so far: ${names}. ${ask}`;
  }
  const parts: string[] = [];
  if (own >= 100 && theme && !theme.key.startsWith("cat:")) parts.push(`${own.toLocaleString("en-US")} cards`, `${count(theme.n, false)} of them ${theme.key.startsWith("ten:") ? theme.words : theme.name}`);
  else parts.push(theme ? `${count(theme.n)} ${theme.words}` : `${count(own)} cards`);
  // Named once each, and never what the sentence began with.
  const named = new Set<PostCard>();
  const said = theme?.key.startsWith("name:") ? theme.key.slice(5) : "";
  const fits = (c: PostCard) => !c.toSee && !named.has(c) && normalizeText(c.name) !== said && ![...named].some((n) => n.name === c.name);
  const lone = picks.find((c) => fits(c) && c.aloneByName);
  if (lone) { named.add(lone); parts.push(`the only ${lone.name} posted for this show so far`); }
  const behind = picks.find((c) => fits(c) && c.behind);
  if (behind) { named.add(behind); parts.push(`${a(behind)} behind the case`); }
  const show = picks.find((c) => c.toSee);
  if (show && parts.length < 4) parts.push(`${a(show)} just to see`);
  for (const c of picks) if (parts.length < 3 && fits(c)) { named.add(c); parts.push(a(c, true)); }
  return `${upper(list(parts))}. ${ask}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return Number.isNaN(d.getTime()) ? iso : `${DAYS[d.getUTCDay()]},\u00a0${MONTHS[d.getUTCMonth()]}\u00a0${d.getUTCDate()}`; };
/** "Sat, Jan 16 and Sun, Jan 17". The spaces inside a date do not break. */
export function daysText(from: string, to: string): string {
  if (from === to || !to) return day(from);
  const nights = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  return `${day(from)} ${nights === 1 ? "and" : "to"} ${day(to)}`;
}
/** "A12" from "Booth A12". */
export const boothOnly = (booth: string) => booth.replace(/^\s*(?:booth|table)s?\s*(?=\S)/i, "").trim();

export function postText(p: { line: string; booth: string; show: string; from: string; to: string; live: boolean; url: string }): string {
  const days = daysText(p.from, p.to).replace(/\u00a0/g, " ");
  const at = p.booth ? `Booth ${p.booth} at ${p.show}` : p.show;
  return `${p.line}\n${at}, ${p.live ? "on now" : days}.\nWhat’s still there: ${p.url}`;
}
/** "$5, children free under 12", "free", "". What the door costs, in the organizer's words. */
export function entryLine(entry = "", child = ""): string {
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  if (!child) return lower(entry);
  return `${entry ? `${lower(entry)}, ` : ""}children ${lower(child)}`;
}
/**
 * The organizer's text: when, where, the doors and the entry as far as they are given, and the link. Before anybody has listed a card it is
 * the announcement of the show. `sold`: cards that are gone by now; the picture and the text count what is left, and say so.
 */
export function hallText(p: { /** In the hall, as the organizer said. */ tables?: number; vendors: number; cards: number; sold?: number; show: string; venue?: string; address?: string; place: string; hours?: string; entry?: string; parking?: string; from: string; to: string; live: boolean; /** Its organizer called it off. */ off?: boolean; /** And it takes place after all. */ back?: boolean; url: string }): string {
  const days = daysText(p.from, p.to).replace(/\u00a0/g, " "), place = [p.venue, p.address, p.place].filter(Boolean).join(", ");
  if (p.off) return `Called off: ${p.show}, ${days}${place ? `, ${place}` : ""}.\nThe show does not take place, so please do not come. ${p.url}`;
  const about = [p.hours && `Doors: ${p.hours}.`, p.entry && `Entry: ${p.entry}.`, p.parking && `Parking: ${p.parking.replace(/[.\s]+$/, "")}.`].filter(Boolean).join(" ");
  const said = standingWords({ tables: p.tables ?? 0, vendors: p.vendors, cards: p.cards, phase: p.live ? "live" : "upcoming" }, p.sold ? " still there (sold ones left out)" : " you can look up");
  // How large it is comes first. A few vendors do not say that, so without the organizer's number they come after the day and the doors.
  const lead = said && p.vendors > 0 && (said.startsWith("About") || p.vendors >= MANY_TABLES) ? `${said}\n` : "", then = lead ? "" : said;
  if (p.back) return `It takes place after all: ${p.show}, ${days}${place ? `, ${place}` : ""}.\nIt was called off before. That does not hold any more, so please come.\n${about ? `${about}\n` : ""}Is your card coming? ${p.url}`;
  const ask = !p.vendors ? "See which cards are coming, as the vendors list them:" : p.live ? "Is your card in the room?" : "Is your card coming?";
  return `${lead}${p.show}, ${p.live ? "on now" : days}${place ? `, ${place}` : ""}.\n${p.vendors || !then ? "" : `${then}${about ? " " : "\n"}`}${about ? `${about}\n` : ""}${p.vendors && then ? `${then}\n` : ""}${ask} ${p.url}`;
}

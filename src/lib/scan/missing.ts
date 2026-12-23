// The words of a missing notice, and what makes two slabs the same one. Pure: the phone uses it too.
//
// The words never accuse. A slab that is not where its owner thought may have been lost, sold by a helper, or put in another box; who
// has it now may have paid for it. So a notice says what its owner says, and nothing about how, or about whoever is reading.
import { normCert, type HasCert } from "./cert";

const SAME: Record<string, string> = { BECKETT: "BGS", "PSA/DNA": "PSA" };
export const normGrader = (g: string) => { const u = g.trim().toUpperCase(); return SAME[u] ?? u; };
/** Grader and number. "" when one of them is not known: a number alone says nothing, two companies can have given it out. */
export function slabKey(c: HasCert): string {
  const grader = normGrader(c.grader), cert = normCert(c.cert);
  return grader && cert.length >= 5 ? `${grader} ${cert}` : "";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12-12" -> "12 December". */
export const dayWords = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ""}`.trim();

/** "in Novi on 12 December" */
export const whenWhere = (n: { place: string; last_on: string }) => `${n.place ? `in ${n.place} ` : ""}on ${dayWords(n.last_on)}`;
export const missingWords = (n: { place: string; last_on: string }) => `The owner of this slab says it went missing ${whenWhere(n)}.`;

/** What somebody with this slab in front of them gets to know. */
export interface MissingNotice { id: number; title: string; grader: string; cert: string; words: string }

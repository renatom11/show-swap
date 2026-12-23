// From what a slab's code says to a card. Pure.
//
// What is printed differs by company and by year, and none of them publishes a description of it. What can be confirmed: PSA's own pages
// live at psacard.com/cert/<number>, and CGC says that the QR code on the back of its label opens the card on its website. Striped codes
// carry digits. So nothing here depends on one layout: a code is searched for something that can be a cert number, what is found is
// compared with the numbers of cards that ShowSwap knows, and anything less than the same number is called unsure.

export type CodeFormat = "itf" | "code_128" | "qr_code";
export interface RawCode { text: string; format: CodeFormat }

/** Whose website a code points to. Only to fill in the grader and to notice a contradiction: nothing is ever fetched from there. */
const HOSTS: [domain: string, grader: string][] = [
  ["psacard.com", "PSA"], ["cgccards.com", "CGC"], ["cgccards.uk", "CGC"], ["gosgc.com", "SGC"], ["beckett.com", "BGS"], ["taggrading.com", "TAG"],
];

/** The graders a new card can be given from its code. */
export const GRADERS = [...new Set(HOSTS.map(([, g]) => g))];

/** The same number however it was written: "PSA 0012-3456", "123456.0" and "123456" are one. "" when there is none. */
export function normCert(text: string): string {
  return text.toUpperCase().trim()
    .replace(/^(PSA(\/DNA)?|BGS|BVG|BCCG|CGC|SGC|TAG|CSG)(?![A-Z])/, "").replace(/^\W*(CERT(IFICATION|IFICATE)?|SERIAL)?\W*(NO|NUMBER|NUM)?\W*/, "")
    .replace(/\.0+$/, "").replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
}

/** Digits, possibly with a letter or two in front as some companies have. */
const CERT = /^[A-Z]{0,3}\d{5,12}$/;
const digits = (s: string) => s.replace(/\D/g, "").length;

export interface CodeReading {
  /** What may be the cert number, most likely first, as printed but without spaces and dashes. */
  certs: string[];
  /** From the website in the code. "" when it does not say. */
  grader: string;
  /** The code says nothing but a number, or is a grading company's own address. */
  plain: boolean;
  /** More digits than any cert number: it may hold one among other things. */
  long: string;
}

export function readCode(text: string): CodeReading {
  const t = text.trim();
  const none: CodeReading = { certs: [], grader: "", plain: false, long: "" };
  if (/^(https?:\/\/|www\.)/i.test(t) || /^[a-z0-9.-]+\.[a-z]{2,}\/\S/i.test(t)) {
    let url: URL;
    try { url = new URL(/^https?:/i.test(t) ? t : `https://${t}`); } catch { return none; }
    const host = url.hostname.toLowerCase();
    const grader = HOSTS.find(([d]) => host === d || host.endsWith(`.${d}`))?.[1] ?? "";
    const parts = [...url.pathname.split("/"), ...[...url.searchParams].map(([, v]) => v), url.hash.slice(1)];
    const found = parts.flatMap((p) => {
      let s = p;
      try { s = decodeURIComponent(p); } catch {}
      return s.split(/[^A-Za-z0-9 -]+/).map((x) => x.toUpperCase().replace(/[ -]/g, "")).filter((x) => CERT.test(x));
    });
    // The longest number in an address is the cert more often than a page or a grade is.
    return { ...none, certs: [...new Set(found)].sort((a, b) => digits(b) - digits(a)), grader, plain: grader !== "" };
  }
  const bare = t.toUpperCase().replace(/[\s-]/g, "");
  if (CERT.test(bare)) return { ...none, certs: [bare], plain: true };
  if (/^\d{13,40}$/.test(bare)) return { ...none, long: bare };
  const inside = t.toUpperCase().split(/[^A-Z0-9-]+/).map((x) => x.replace(/-/g, "")).filter((x) => CERT.test(x));
  return { ...none, certs: [...new Set(inside)].sort((a, b) => digits(b) - digits(a)) };
}

export interface HasCert { cert: string; grader: string }
export interface Matched<T> {
  cards: T[];
  /** One card with this very number. Anything else is shown to the person to check. */
  sure: boolean;
}

/** A shorter number turns up inside a longer one by chance. */
const INSIDE = 7;

export function matchCode<T extends HasCert>(cards: readonly T[], code: CodeReading): Matched<T> {
  for (const c of code.certs) {
    const n = normCert(c);
    const same = cards.filter((x) => normCert(x.cert) === n);
    if (!same.length) continue;
    // Two companies can have given out the same number.
    const theirs = code.grader ? same.filter((x) => x.grader.toUpperCase() === code.grader) : same;
    return { cards: theirs.length ? theirs : same, sure: theirs.length === 1 && code.plain };
  }
  if (code.long) {
    const inside = cards.filter((x) => { const n = normCert(x.cert); return n.length >= INSIDE && code.long.includes(n); });
    return { cards: inside, sure: false };
  }
  return { cards: [], sure: false };
}

export const LEAST_TYPED = 3;
/** What somebody types: the last digits, or all of them. */
export function matchTyped<T extends HasCert>(cards: readonly T[], typed: string): T[] {
  const n = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (n.length < LEAST_TYPED) return [];
  const whole = normCert(n);
  return cards.filter((x) => {
    const c = x.cert.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return c.endsWith(n) || (whole.length > 4 && normCert(x.cert) === whole);
  });
}

// ---- From pictures, several a second, to one event per slab ----

/** The same slab counts again only after it has been out of sight this long. */
export const AWAY_MS = 2000;
/** A number nobody knows has to be read this often, over this long, before it is worth a question. */
const DOUBT = { reads: 4, ms: 700 };
/** A reflection across an Interleaved 2 of 5 code can make its first half look like a whole one. A hand moves, and the reflection with it. */
const DOUBT_ITF = { reads: 8, ms: 1500 };
/** Interleaved 2 of 5 has no check digit: two pictures have to agree. */
const NEEDS: Record<CodeFormat, number> = { itf: 2, code_128: 1, qr_code: 1 };

export interface Seen<T> { code: RawCode; reading: CodeReading; match: Matched<T> }

export class Steady<T extends HasCert> {
  private seen = new Map<string, { n: number; first: number; last: number; told: boolean }>();

  /** The codes of one picture. Returns what is new and certain enough to act on. */
  next(codes: readonly RawCode[], cards: readonly T[], now: number): Seen<T> | null {
    for (const [k, s] of this.seen) if (now - s.last > AWAY_MS) this.seen.delete(k);
    let out: Seen<T> | null = null;
    for (const code of codes) {
      const reading = readCode(code.text);
      if (!reading.certs.length && !reading.long) continue;
      const match = matchCode(cards, reading);
      // Part of a number they have, in a code without a check digit: most likely half a reading.
      if (code.format === "itf" && !match.cards.length && cards.some((c) => normCert(c.cert).includes(normCert(reading.certs[0] ?? "-")))) continue;
      // One slab may carry two codes, and the reader may see it as a number now and as an address a moment later.
      const key = match.cards.length === 1 ? `=${normCert(match.cards[0].cert)}` : normCert(reading.certs[0] ?? reading.long);
      const s = this.seen.get(key) ?? { n: 0, first: now, last: now, told: false };
      this.seen.set(key, { ...s, n: s.n + 1, last: now });
      const doubt = code.format === "itf" ? DOUBT_ITF : DOUBT;
      const ready = match.sure ? s.n + 1 >= NEEDS[code.format] : s.n + 1 >= doubt.reads && now - s.first >= doubt.ms;
      // A longer number with this one in it was read a moment ago: this is a part of that.
      if (!match.sure && [...this.seen.keys()].some((k) => k.length > key.length && k.includes(key))) continue;
      if (s.told || !ready || out) continue;
      this.seen.get(key)!.told = true;
      out = { code, reading, match };
    }
    return out;
  }
  /** Take the slab in view as new, for "scan it again". */
  reset(): void { this.seen.clear(); }
}

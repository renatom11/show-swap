// Slows down guessing at sign-in and mass sign-ups. Only wrong answers count, so any number of people can be signing in to one
// account, or from one address, at once.
//
// Three things pull against each other. A card show's whole hall shares one network address, so an address alone never stops
// anybody. Anyone can type somebody else's email, so an email alone must not lock its owner out. And a guesser can use many
// addresses. So:
// - wrong passwords count per email AND address: a guesser stops themselves, not the owner somewhere else;
// - an address with very many wrong passwords gets fewer tries per email, but never none;
// - an email with very many wrong ones from everywhere has to wait too, except in a browser that has signed in to it before.
// No wait is longer than TRY_MS. Kept: a keyed hash and a number, for TRY_MS. Never an email or an address in the clear.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN, isDemoSite } from "@/lib/demo/site";
import type { User } from "@/lib/types";
import { AuthError, authenticate, createUser, type SignUpInput } from "./accounts";
import { appSecret } from "./secrets";

const TRY_MS = 10 * 60_000;
/** Wrong passwords per TRY_MS: for one email from one address, */
export const MAX_WRONG_HERE = 8;
/** the same once its address is over MAX_WRONG_ADDRESS, */
export const MAX_WRONG_BUSY = 2;
export const MAX_WRONG_ADDRESS = 300;
/** for one email from everywhere, */
export const MAX_WRONG_EMAIL = 50;
/** and for one of the demo's accounts, which hundreds of people share and mistype. */
export const MAX_WRONG_DEMO = 500;
/** New accounts from one address per TRY_MS. After that one every few seconds: slow for a script, a second tap for a person. */
export const MAX_SIGN_UPS = 200;
const SIGN_UP_EVERY_MS = 3000;

export interface From {
  /** The visitor's network address, or null when it cannot be told. Then only the limit per email is left. */
  address: string | null;
  /** What knownBrowser gave this browser earlier. */
  known?: string;
}

const mac = (text: string) => createHmac("sha256", appSecret("sign-in")).update(text).digest("hex").slice(0, 32);

/** One household or phone gets a whole /64 of IPv6 addresses, so those count as one. */
function network(address: string): string {
  if (!address.includes(":")) return address;
  const [head, tail] = address.toLowerCase().split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((p) => p.replace(/^0+(?=.)/, "")).join(":");
}

interface Tries { since: number; wrong: number }
function tries(bucket: string, now: number): Tries {
  const row = getDb().prepare("SELECT since, wrong FROM sign_in_tries WHERE bucket = ?").get(bucket) as Tries | undefined;
  return row && now - row.since < TRY_MS ? row : { since: now, wrong: 0 };
}
function count(buckets: readonly string[], now: number): void {
  const db = getDb();
  db.prepare("DELETE FROM sign_in_tries WHERE since <= ?").run(now - TRY_MS);
  const add = db.prepare("INSERT INTO sign_in_tries (bucket, since, wrong) VALUES (?, ?, 1) ON CONFLICT (bucket) DO UPDATE SET wrong = wrong + 1");
  for (const b of buckets) add.run(b, now);
}

// ---- A browser that has signed in to an account before: a signed note in its own cookie, "<user id>-<random>-<signature>" ----

const MAX_KNOWN = 6;
const signed = (userId: number, nonce: string) => `${userId}-${nonce}-${mac(`known:${userId}:${nonce}`)}`;
const NOTE = /^(\d{1,15})-([0-9a-f]{16})-([0-9a-f]{32})$/;
const notes = (known: string | undefined) => (known ?? "").split(".").slice(0, MAX_KNOWN).filter((n) => NOTE.test(n));

/** The cookie's next value after signing in as this person: the latest accounts of this browser, newest first. */
export function knownBrowser(userId: number, known?: string): string {
  const have = notes(known);
  const mine = have.find((n) => n.startsWith(`${userId}-`) && isKnown(userId, n)) ?? signed(userId, randomBytes(8).toString("hex"));
  return [mine, ...have.filter((n) => !n.startsWith(`${userId}-`))].slice(0, MAX_KNOWN).join(".");
}
function isKnown(userId: number, note: string): boolean {
  const m = NOTE.exec(note)!;
  return Number(m[1]) === userId && timingSafeEqual(Buffer.from(signed(userId, m[2])), Buffer.from(note));
}

// ---- Signing in ----

/** What is guessed at, and what is said about it. Each has counts of its own: whoever is out of passwords can still use the spare key. */
interface Guess { /** "" for the password: its counts are named as before. */ of: "" | "key:"; many: string; wrong: string }
const PASSWORD: Guess = { of: "", many: "Too many wrong passwords for this email just now", wrong: "Wrong email or password" };
const SPARE_KEY: Guess = { of: "key:", many: "Too many wrong spare keys for this email just now", wrong: "That email and spare key do not go together" };

function wait(since: number, now: number, what: Guess): AuthError {
  const min = Math.max(1, Math.ceil((since + TRY_MS - now) / 60_000));
  return new AuthError(`${what.many}. Try again in ${min === 1 ? "a minute" : `${min} minutes`}.`);
}

/** The user, or an AuthError to show. The same answers for an email that has no account. */
export function signInFrom(email: string, password: string, from: From, now: number = Date.now()): User {
  return tryFrom(PASSWORD, email, from, now, (name) => authenticate(name, password));
}
/** The same limits and the same silence for a spare key (./ways-in). `check` gets the email in small letters. */
export const spareKeyFrom = <T>(email: string, from: From, now: number, check: (email: string) => T | null): T => tryFrom(SPARE_KEY, email, from, now, check);

function tryFrom<T>(what: Guess, email: string, from: From, now: number, check: (email: string) => T | null): T {
  const name = (email ?? "").trim().toLowerCase(), id = (text: string) => mac(what.of + text);
  const demo = isDemoSite() && name.endsWith(DEMO_EMAIL_DOMAIN);
  const owner = getDb().prepare("SELECT id FROM users WHERE email = ?").get(name) as { id: number } | undefined;
  const note = owner && notes(from.known).find((n) => isKnown(owner.id, n));
  const everywhere = `email:${id(name)}`;
  let buckets: string[];
  if (note) {
    // Its own count and nobody else's: what others type cannot keep the owner out here.
    buckets = [`known:${id(note)}`];
    const own = tries(buckets[0], now);
    if (own.wrong >= MAX_WRONG_HERE) throw wait(own.since, now, what);
  } else {
    buckets = [everywhere];
    const all = tries(everywhere, now);
    if (all.wrong >= (demo ? MAX_WRONG_DEMO : MAX_WRONG_EMAIL)) throw wait(all.since, now, what);
    if (from.address !== null) {
      const net = network(from.address);
      const [address, here] = [`from:${id(net)}`, `both:${id(`${net} ${name}`)}`];
      buckets.push(address, here);
      const own = tries(here, now);
      const most = demo ? MAX_WRONG_DEMO : tries(address, now).wrong >= MAX_WRONG_ADDRESS ? MAX_WRONG_BUSY : MAX_WRONG_HERE;
      if (own.wrong >= most) throw wait(own.since, now, what);
    }
  }
  const right = check(name);
  if (!right) {
    count(buckets, now);
    throw new AuthError(what.wrong);
  }
  // Somebody who got it right after a few tries starts afresh. The address keeps its count: one good account must not clear it.
  const clear = getDb().prepare("DELETE FROM sign_in_tries WHERE bucket = ?");
  for (const b of buckets) if (!b.startsWith("from:") && !b.startsWith("email:")) clear.run(b);
  return right;
}

/** createUser, slowed down for an address that makes accounts by the hundred. Asking whether an email is taken counts too. */
export function signUpFrom(input: SignUpInput, from: Pick<From, "address">, now: number = Date.now()): User {
  if (from.address === null) return createUser(input);
  const net = network(from.address);
  const [many, last] = [`new:${mac(net)}`, `new-last:${mac(net)}`];
  const slow = tries(many, now).wrong >= MAX_SIGN_UPS;
  if (slow && now - tries(last, now).since < SIGN_UP_EVERY_MS && tries(last, now).wrong) {
    throw new AuthError("A lot of people are signing up from here right now. Wait a few seconds and tap it again.");
  }
  if (slow) getDb().prepare("INSERT OR REPLACE INTO sign_in_tries (bucket, since, wrong) VALUES (?, ?, 1)").run(last, now);
  try {
    return createUser(input);
  } finally {
    count([many], now);
  }
}

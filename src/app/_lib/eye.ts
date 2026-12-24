// The guesses of whoever is looking ("Guess the grade"): from the account, or for somebody who is not signed in from a cookie on their own phone,
// which moves into the account at sign-up or sign-in. The demo's accounts are shared by all its visitors, so there everybody has a cookie too.
import { cookies } from "next/headers";
import { ROUTES } from "@/components/routes";
import { answerTo, eyeOf, giveGuess, guessTables, isDemoAccount, keepGuesses, type GuessInput } from "@/lib/data";
import { eyeWords, type Guess } from "@/lib/guess/eye";
import { MAX_COOKIE, joinGuesses, readGuesses, writeGuesses } from "@/lib/guess/kept";
import type { GuessTold } from "@/lib/guess/told";
import type { Show, User } from "@/lib/types";

const COOKIE = "showswap_eye", DAYS = 90;
/** Signed out: from this many guesses on an account is mentioned. */
const WORTH_KEEPING = 3;
type Who = Pick<User, "id" | "email"> | null;
/** The account to keep it in, or null: the cookie. */
const own = (user: Who) => (user && !isDemoAccount(user.email) ? user.id : null);

const inCookie = async () => readGuesses((await cookies()).get(COOKIE)?.value, MAX_COOKIE);
async function write(all: readonly Guess[]): Promise<void> {
  const store = await cookies();
  if (!all.length) return void store.delete(COOKIE);
  store.set(COOKIE, writeGuesses(all, MAX_COOKIE), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 24 * 60 * 60 });
}

/** Oldest first. Safe in server components. */
export async function myGuesses(user: Who): Promise<Guess[]> {
  const kept = await inCookie(), id = own(user);
  return id === null ? kept : joinGuesses(eyeOf(id), kept);
}

/** Route handler only. Throws what giveGuess throws. */
export async function guessNow(user: Who, show: Show, sent: GuessInput): Promise<GuessTold> {
  const kept = await inCookie(), id = own(user), mine = id === null ? kept : joinGuesses(eyeOf(id), kept);
  // From here to keepGuesses without a wait: two taps at once are one guess.
  const guess = giveGuess({ id: user?.id ?? null, guest: id === null }, show, sent, mine);
  const all = joinGuesses(mine, [guess]);
  if (id !== null) keepGuesses(id, [guess]);
  else if (all.length > mine.length) await write(all);
  return toldOf(user, show, all, guess);
}

/** The answer to a guess that was given, and one next step: another slab here, or else the next table. */
export function toldOf(user: Who, show: Show, mine: readonly Guess[], guess: Guess): GuessTold {
  const done = new Set(mine.map((g) => g.key)), base = `/shows/${show.slug}/guess`;
  const all = guessTables(show, new Date(), undefined, user?.id ?? null).filter((t) => t.owner !== user?.id), at = all.findIndex((t) => t.id === guess.table);
  const next = [...all.slice(Math.max(at, 0)), ...all.slice(0, Math.max(at, 0))].flatMap((t) => { const key = t.keys.find((k) => !done.has(k)); return key ? [{ t, key }] : []; })[0];
  const text = next && (next.t.id === guess.table ? "Another slab on this table" : `Next covered slab: ${next.t.booth ? `booth ${next.t.booth}` : next.t.vendor}`);
  return {
    answer: answerTo(guess), eye: eyeWords(mine),
    next: next ? { href: `${base}/${next.t.id}${next.t.id === guess.table ? `?k=${next.key}` : ""}`, text: text! } : null,
    join: !user && mine.length >= WORTH_KEEPING ? `${ROUTES.signUp}?next=${encodeURIComponent(base)}` : "",
  };
}

/** Right after signing up or in. Never stands in the way of either. Server action only. */
export async function carryEye(user: Pick<User, "id" | "email">): Promise<void> {
  try {
    const kept = await inCookie(), id = own(user);
    if (!kept.length || id === null) return;
    keepGuesses(id, kept);
    await write([]);
  } catch (err) {
    console.error("the guesses were not carried over", err);
  }
}

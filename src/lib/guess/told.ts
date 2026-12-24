// What comes back once somebody has guessed: the answer, and where to go from there. Made on the server (src/app/_lib/eye.ts), the same for the
// page and for the route.
import type { Spread } from "./eye";

export interface GuessAnswer { key: string; /** "PSA 8" */ label: string; said: number; off: string; others: Spread | null }
export interface GuessTold {
  answer: GuessAnswer;
  /** "Your eye" in a sentence. */
  eye: string;
  next: { href: string; text: string } | null;
  /** Signed out, with enough guesses that it would be a pity to lose them. */
  join: string;
}

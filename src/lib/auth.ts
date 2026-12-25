// Cookie-bound auth for server components, server actions and route handlers.
// The pure parts live in src/lib/data/accounts.ts and are re-exported here.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@/lib/types";
import {
  SESSION_DAYS,
  createSession,
  deleteSession,
  userFromToken,
  type SignUpInput,
} from "@/lib/data/accounts";
import { newSession } from "@/lib/data";
import { knownBrowser, signInFrom, signUpFrom } from "@/lib/data/sign-in-limit";

export {
  AuthError,
  MIN_PASSWORD_LENGTH,
  SESSION_DAYS,
  authenticate,
  createSession,
  createUser,
  deleteSession,
  hashPassword,
  userFromToken,
  verifyPassword,
} from "@/lib/data/accounts";
export type { SignUpInput } from "@/lib/data/accounts";

export const SESSION_COOKIE = "showswap_session";

/** Which accounts this browser has signed in to before (src/lib/data/sign-in-limit.ts). Stays after signing out. */
export const KNOWN_COOKIE = "showswap_known";

async function startSession(userId: number): Promise<void> {
  const { token } = createSession(userId);
  const jar = await cookies();
  // A phone that rings goes on ringing for the same person, and never for the one before.
  newSession(userId, jar.get(SESSION_COOKIE)?.value, token);
  const options = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;
  jar.set(SESSION_COOKIE, token, { ...options, maxAge: SESSION_DAYS * 24 * 60 * 60 });
  jar.set(KNOWN_COOKIE, knownBrowser(userId, jar.get(KNOWN_COOKIE)?.value), { ...options, maxAge: 400 * 24 * 60 * 60 });
}

/**
 * The visitor's network address. Only on Cloudflare, whose edge writes this header itself: anywhere else it is whatever the
 * visitor sent, and believing it would let a guesser look like somebody new every time.
 */
async function visitorAddress(): Promise<string | null> {
  if (globalThis.navigator?.userAgent !== "Cloudflare-Workers") return null;
  return (await headers()).get("cf-connecting-ip");
}

/** Create an account and sign in. Throws AuthError (bad email, short password, email taken, too many from one place). Server action / route handler only. */
export async function signUp(input: SignUpInput): Promise<User> {
  const user = signUpFrom(input, { address: await visitorAddress() });
  await startSession(user.id);
  return user;
}

/** Throws AuthError when the email or password is wrong, or was too often. Server action / route handler only. */
export async function signIn(email: string, password: string): Promise<User> {
  const known = (await cookies()).get(KNOWN_COOKIE)?.value;
  const user = signInFrom(email, password, { address: await visitorAddress(), known });
  await startSession(user.id);
  return user;
}

/** Server action / route handler only (it deletes the cookie). */
export async function signOut(): Promise<void> {
  const store = await cookies();
  deleteSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
}

/** The secret of this browser's session. Only for what belongs to one browser: never put it in an answer. */
export const sessionToken = async (): Promise<string> => (await cookies()).get(SESSION_COOKIE)?.value ?? "";

/** Safe anywhere on the server, including server components (read only). */
export async function getCurrentUser(): Promise<User | null> {
  return userFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/**
 * Only allow same-site paths as a post-sign-in destination. The value is parsed the way a browser would resolve it:
 * browsers drop tabs and newlines and treat "\\" as "/", so "/\t/evil.com" would otherwise leave the site.
 * Returns the normalized path + query + hash, or `fallback`.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  let url: URL;
  try {
    url = new URL(next, "http://x");
  } catch {
    return fallback;
  }
  if (url.origin !== "http://x") return fallback;
  const path = `${url.pathname}${url.search}${url.hash}`;
  return path.startsWith("/") && !path.startsWith("//") ? path : fallback;
}

/** Returns the signed-in user or redirects to /signin?next=<next>. Pass the current path as `next`. */
export async function requireUser(next?: string): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(next ? `/signin?next=${encodeURIComponent(safeNext(next))}` : "/signin");
  return user;
}

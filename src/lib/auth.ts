// Cookie-bound auth for server components, server actions and route handlers.
// The pure parts live in src/lib/data/accounts.ts and are re-exported here.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@/lib/types";
import {
  AuthError,
  SESSION_DAYS,
  authenticate,
  createSession,
  createUser,
  deleteSession,
  userFromToken,
  type SignUpInput,
} from "@/lib/data/accounts";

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

async function startSession(userId: number): Promise<void> {
  const { token } = createSession(userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

/** Create an account and sign in. Throws AuthError (bad email, short password, email taken). Server action / route handler only. */
export async function signUp(input: SignUpInput): Promise<User> {
  const user = createUser(input);
  await startSession(user.id);
  return user;
}

/** Throws AuthError when the email or password is wrong. Server action / route handler only. */
export async function signIn(email: string, password: string): Promise<User> {
  const user = authenticate(email, password);
  if (!user) throw new AuthError("Wrong email or password");
  await startSession(user.id);
  return user;
}

/** Server action / route handler only (it deletes the cookie). */
export async function signOut(): Promise<void> {
  const store = await cookies();
  deleteSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
}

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

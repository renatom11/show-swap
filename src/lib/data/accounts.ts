// Pure account + session logic (no Next imports) so it is testable. Cookie handling lives in src/lib/auth.ts.
import { CHANNEL_SITES, readChannel } from "@/lib/channel";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { NotFoundError, ValidationError } from "./errors";
import { NO_PRICES } from "@/lib/sell/kinds";
import { assertKindName, assertNotPosing, lineOff } from "./old-names";
import { assertOwnWords } from "./own-line";
import { nowIso } from "./util";
import { assertActive } from "./standing";

export const SESSION_DAYS = 30;
export const MIN_PASSWORD_LENGTH = 8;
const USER_COLS = "id, email, name, bio, created_at";
const KEY_LEN = 64;

/** Sign-up / sign-in failure. `message` is safe to show to the user. */
export class AuthError extends Error {
  readonly code = "auth";
  /** `about`: the field it belongs to. */
  constructor(message: string, readonly about?: "name") {
    super(message);
    this.name = "AuthError";
  }
}

/** scrypt, stored as "salt:hash" (hex). */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, KEY_LEN).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  if (expected.length !== KEY_LEN) return false;
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), KEY_LEN);
  return timingSafeEqual(actual, expected);
}

export interface SignUpInput { email: string; name: string; password: string; bio?: string }

export function createUser(input: SignUpInput): User {
  const email = (input.email ?? "").trim().toLowerCase();
  const name = (input.name ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError("Enter a valid email address");
  if (!name) throw new AuthError("Enter a name");
  if ((input.password ?? "").length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  try { assertNotPosing(name); assertKindName(name); } catch (e) { throw new AuthError((e as Error).message, "name"); }
  const db = getDb();
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    throw new AuthError("An account with that email already exists");
  }
  const info = db
    .prepare("INSERT INTO users (email, name, password_hash, bio) VALUES (?, ?, ?, ?)")
    .run(email, name, hashPassword(input.password), (input.bio ?? "").trim());
  return getUser(Number(info.lastInsertRowid))!;
}

let dummyHash: string | undefined;

/** Returns the user when the email + password match, otherwise null. */
export function authenticate(email: string, password: string): User | null {
  const row = getDb()
    .prepare(`SELECT ${USER_COLS}, password_hash FROM users WHERE email = ?`)
    .get((email ?? "").trim()) as (User & { password_hash: string }) | undefined;
  if (!row) {
    // Do the same scrypt work for an unknown email, so response time does not reveal which emails have accounts.
    dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
    verifyPassword(password ?? "", dummyHash);
    return null;
  }
  if (!verifyPassword(password ?? "", row.password_hash)) return null;
  const { password_hash: _hash, ...user } = row;
  void _hash;
  return user;
}

/** How a session began. '' is with the password. After any other way the owner's desk asks for its key again (atDesk in src/lib/auth.ts). */
export type Via = "" | "phone" | "key" | "link";
export function createSession(userId: number, days: number = SESSION_DAYS, via: Via = ""): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + days * 86_400_000);
  getDb()
    .prepare("INSERT INTO sessions (token, user_id, expires_at, via) VALUES (?, ?, ?, ?)")
    .run(token, userId, expiresAt.toISOString(), via);
  return { token, expiresAt };
}

/** Resolve a session token to its user. Expired sessions are deleted and return null. */
export function userFromToken(token: string | null | undefined): User | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.bio, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    )
    .get(token) as (User & { expires_at: string }) | undefined;
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  const { expires_at: _exp, ...user } = row;
  void _exp;
  return user;
}

export function sessionVia(token: string): Via {
  return (getDb().prepare("SELECT via FROM sessions WHERE token = ?").get(token) as { via: Via } | undefined)?.via ?? "";
}
/** The owner's key was typed in this very browser, so it counts as one that signed in with the password. */
export function vouchForSession(token: string): void {
  getDb().prepare("UPDATE sessions SET via = '' WHERE token = ?").run(token);
}

export function deleteSession(token: string | null | undefined): void {
  if (token) getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export function getUser(id: number): User | null {
  return (getDb().prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).get(id) as User | undefined) ?? null;
}

/** The link on their case. Null: they have no table and none was ever set, so nobody asks them for one. */
export function channelOf(userId: number): string | null {
  const r = getDb().prepare("SELECT channel, EXISTS (SELECT 1 FROM show_vendors WHERE user_id = users.id) AS sells FROM users WHERE id = ?").get(userId) as { channel: string; sells: number } | undefined;
  return r && (r.sells || r.channel) ? r.channel : null;
}
/** "" takes it away. */
export function setChannel(userId: number, typed: string): void {
  assertActive(userId);
  const at = typed.trim() ? readChannel(typed) : null;
  if (typed.trim() && !at) throw new ValidationError(`Only a link to your own channel or page works here, on ${CHANNEL_SITES}`);
  getDb().prepare("UPDATE users SET channel = ? WHERE id = ?").run(at?.href ?? "", userId);
}

export function updateProfile(userId: number, patch: { name?: string; bio?: string }): User {
  assertActive(userId);
  const current = getUser(userId);
  if (!current) throw new NotFoundError("User not found");
  const name = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!name) throw new ValidationError("Name cannot be empty");
  const bio = patch.bio !== undefined ? patch.bio.trim() : current.bio;
  assertNotPosing(name, userId, undefined, current.name);
  const off = patch.bio !== undefined && lineOff(bio, name, undefined, userId, false);
  if (off) throw new ValidationError(off === "price" ? NO_PRICES : "Write about yourself. This speaks badly of people");
  assertOwnWords(userId, { name, words: bio !== current.bio ? bio : "", same: patch.bio !== undefined ? bio : "" });
  assertKindName(name);
  getDb().prepare("UPDATE users SET name = ?, bio = ? WHERE id = ?").run(name, bio, userId);
  return getUser(userId)!;
}

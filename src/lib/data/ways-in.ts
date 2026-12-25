// "Get back in": the ways into an account besides email and password, and what ends them. The site sends no e-mail, so these are all there is.
//
// 1. USE ANOTHER PHONE. A signed-in device (A) shows a code; the other one (B) scans or types it. What could go wrong, and what stops it:
//    - A photo of A's screen over somebody's shoulder. The code alone signs nobody in. B gets a number, and A has to TYPE it: whoever taps yes
//      without looking lets nobody in, and the number is only on the phone that used the code. When a stranger was faster, the person's own phone
//      says so instead of showing a number. One wrong number ends the code.
//    - A code somebody is made to scan. Scanning never gives an account away: only the device that SHOWS a code does, after a tap, with a sentence
//      that says so. A scanned code can only bring somebody into another person's account, so B names that account and waits for a tap, and
//      a phone that is signed in is refused. Nobody is ever moved from one account to another by it.
//    - A page that is fetched ahead, or a preview in a messenger. The code stands behind the # of the address, which is not sent; opening the page
//      changes nothing, and looking up a code does not use it.
//    - Guessing. 29 to the power of 8 is 5.0e11, a code lives two minutes and works for one device: a hundred guesses a second against ten codes that
//      show at any moment find one in 16 years, and then A still has to type the number. So a wrong code is not counted anywhere: a hall shares one address,
//      and a limit would only let one person there keep all the others from signing in.
//    The row goes with A's session: once A is signed out, its code is worth nothing, also when it was answered already.
// 2. THE SPARE KEY. 29 to the power of 16 is 78 bits, so a keyed hash without scrypt is enough. Asked for with the email, limited like the password.
//    It is replaced by every new password: whoever knew the old password could have made one.
// 3. A LINK from the owner of the site is made and used in ./desk.
//
// Every new password goes through newPassword(). It ends all other sessions (and with them their ringing phones and their codes), the spare key and
// a waiting link. A pause stays a pause. The demo's accounts are everybody's: each function here refuses them by itself.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { ALPHABET, PHONE_CODE_LENGTH, PHONE_CODE_MS, SPARE_KEY_LENGTH, plainCode } from "@/lib/ways-in/words";
import { MIN_PASSWORD_LENGTH, hashPassword } from "./accounts";
import { NotAllowedError, ValidationError } from "./errors";
import { isDemoAccount } from "./leave-account";
import { notify } from "./notifications";
import { assertPassword } from "./own-password";
import { appSecret } from "./secrets";
import { spareKeyFrom, type From } from "./sign-in-limit";
import { isGoneAccount } from "./standing";
import { nowIso, tx } from "./util";

const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).run(...params).changes;
/** What is stored and looked up. Whoever reads the database can't use it, and how much of a guess was right can't be measured. */
export const hashOf = (what: "phone" | "claim" | "key" | "link", text: string) => createHmac("sha256", appSecret("ways-in")).update(`${what}:${text}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const random = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const tell = (userId: number, text: string) => notify(userId, { kind: "account", href: "/account#devices", text });
const NOT_YOU = "Was that not you? Tap “Sign out my other devices” on your account page, and change your password.";
export const NEW_PASSWORD_ENDS = "All other devices are signed out.";

/** The accounts of the demo are shared: what one visitor changes would shut the next one out. */
function assertOwn(userId: number): void {
  const u = one<{ email: string }>("SELECT email FROM users WHERE id = ?", userId);
  if (!u || isGoneAccount(userId)) throw new NotAllowedError("That account is not here any more");
  if (isDemoAccount(u.email)) throw new NotAllowedError("This is a demo account that visitors share, so nobody can change how to get into it");
}

// ---------------------------------------------------------------- one more phone

export const PHONE_CODE_OFF = "That code does not work. It may be more than two minutes old, or have a typing mistake in it. Show a new one on the other phone";
export const PHONE_CODE_USED = "Another device used this code before this one. If you don’t know which, tap “No” on the phone that showed it, and show a new code there";
export const PHONE_NO = "The other phone did not let this one in, or it took too long. Show a new code there and try again";

interface CodeRow { session: string; user_id: number; code: string; claim: string; number: string; state: "open" | "asked" | "yes" | "done"; until: number; name: string }
/** A code whose device is still signed in. */
const LIVE = "SELECT c.*, u.name FROM phone_codes c JOIN sessions s ON s.token = c.session AND s.user_id = c.user_id JOIN users u ON u.id = c.user_id WHERE c.until > ? AND s.expires_at > ?";
const live = (where: string, now: number, ...params: (string | number)[]) => one<CodeRow>(`${LIVE} AND ${where}`, now, new Date(now).toISOString(), ...params);

/** Device A shows a code. The one it showed before is worth nothing from here on. */
export function showPhoneCode(userId: number, session: string, now: number = Date.now()): { code: string; left: number } {
  assertOwn(userId);
  if (!one("SELECT 1 FROM sessions WHERE token = ? AND user_id = ?", session, userId)) throw new NotAllowedError("You are signed out. Sign in again to continue");
  const code = random(PHONE_CODE_LENGTH);
  tx(() => {
    run("DELETE FROM phone_codes WHERE until <= ? OR session = ?", now, session);
    run("INSERT INTO phone_codes (session, user_id, code, until) VALUES (?, ?, ?, ?)", session, userId, hashOf("phone", code), now + PHONE_CODE_MS);
  });
  return { code, left: PHONE_CODE_MS };
}
/** What device A shows now. It never learns the number from here: it has to come from the other screen. */
export interface PhoneNow { state: "none" | CodeRow["state"]; left: number }
export function phoneNow(userId: number, session: string, now: number = Date.now()): PhoneNow {
  const c = live("c.session = ? AND c.user_id = ?", now, session, userId);
  return c ? { state: c.state, left: c.until - now } : { state: "none", left: 0 };
}
/** "Yes" is the number that the other phone shows. Anything else is a no, and ends it. */
export function answerPhone(userId: number, session: string, typed: string, now: number = Date.now()): void {
  assertOwn(userId);
  const said = plainCode(typed);
  const ok = tx(() => {
    const c = live("c.session = ? AND c.user_id = ? AND c.state = 'asked'", now, session, userId);
    if (c && said && same(hashOf("claim", said), hashOf("claim", c.number))) return run("UPDATE phone_codes SET state = 'yes' WHERE session = ?", session) > 0;
    run("DELETE FROM phone_codes WHERE session = ? AND user_id = ?", session, userId);
    return false;
  });
  if (!ok && said) throw new ValidationError("That is not the number on the phone that asked, or it took too long. Nobody was let in. Show a new code to try again");
}

const byCode = (typed: string, now: number) => {
  const code = plainCode(typed);
  return code.length === PHONE_CODE_LENGTH ? live("c.code = ?", now, hashOf("phone", code)) : undefined;
};
const claimed = (claim: string) => { if (!/^[0-9a-f]{32,64}$/.test(claim)) throw new ValidationError(PHONE_CODE_OFF); return hashOf("claim", claim); };
/** Whose account a code opens. Changes nothing. */
export function lookPhoneCode(typed: string, now: number = Date.now()): string {
  const c = byCode(typed, now);
  if (!c) throw new ValidationError(PHONE_CODE_OFF);
  if (c.state !== "open") throw new ValidationError(PHONE_CODE_USED);
  return c.name;
}
/** Device B asks to be let in, and gets the number to type on A. `claim`: a random word of its own, so that asking twice is the same as once. */
export function askWithPhone(typed: string, claim: string, now: number = Date.now()): { name: string; number: string; left: number } {
  const mine = claimed(claim);
  return tx(() => {
    const c = byCode(typed, now);
    if (!c) throw new ValidationError(PHONE_CODE_OFF);
    if (c.state === "asked" && c.claim === mine) return { name: c.name, number: c.number, left: c.until - now };
    if (c.state !== "open") throw new ValidationError(PHONE_CODE_USED);
    const number = String(randomInt(10, 100));
    // Time to type it, however late the code was scanned.
    run("UPDATE phone_codes SET state = 'asked', claim = ?, number = ?, until = ? WHERE session = ?", mine, number, now + PHONE_CODE_MS, c.session);
    return { name: c.name, number, left: PHONE_CODE_MS };
  });
}
/** Device B: may I? Null while nobody has said anything. The account to sign in to, once: whoever calls this makes the session at once. */
export function redeemPhone(claim: string, now: number = Date.now()): number | null {
  const mine = claimed(claim);
  return tx(() => {
    const c = live("c.claim = ?", now, mine);
    if (!c || c.state === "done" || isGoneAccount(c.user_id)) throw new ValidationError(PHONE_NO);
    if (c.state !== "yes") return null;
    run("UPDATE phone_codes SET state = 'done', code = '', claim = '', number = '' WHERE session = ?", c.session);
    tell(c.user_id, `Another device was signed in to your account with a code from one of yours. ${NOT_YOU}`);
    return c.user_id;
  });
}

// ---------------------------------------------------------------- the spare key

/** When it was made, or "". */
export const hasSpareKey = (userId: number): string => one<{ at: string }>("SELECT at FROM account_keys WHERE user_id = ? AND kind = 'spare'", userId)?.at ?? "";
function putKey(userId: number): string {
  const key = random(SPARE_KEY_LENGTH);
  run("INSERT OR REPLACE INTO account_keys (user_id, kind, hash, at) VALUES (?, 'spare', ?, ?)", userId, hashOf("key", `${userId}:${key}`), nowIso());
  return key;
}
/** Given back once. The one before it stops working. */
export function makeSpareKey(userId: number, password: string, now: number = Date.now()): string {
  assertOwn(userId);
  assertPassword(userId, password, now);
  return tx(() => {
    const had = hasSpareKey(userId), key = putKey(userId);
    tell(userId, `A${had ? " new" : ""} spare key was made for your account.${had ? " The one before does not work any more." : ""} ${NOT_YOU}`);
    return key;
  });
}
/** In without the old password. The answer is the same for a wrong key, an account without one and an email nobody has. */
export function resetWithKey(email: string, typed: string, password: string, from: From, now: number = Date.now()): { userId: number; key: string } {
  assertNewPassword(password);
  // Not in one transaction with the counting: a wrong key must stay counted.
  return spareKeyFrom(email, from, now, (name) => {
    const u = one<{ id: number; hash: string | null }>("SELECT u.id, k.hash FROM users u LEFT JOIN account_keys k ON k.user_id = u.id AND k.kind = 'spare' WHERE u.email = ?", name);
    // The same work whether there is anything to compare with or not.
    const right = same(hashOf("key", `${u?.id ?? 0}:${plainCode(typed)}`), u?.hash ?? hashOf("key", "none"));
    if (!right || !u?.hash || isDemoAccount(name) || isGoneAccount(u.id)) return null;
    return tx(() => {
      const key = newPassword(u.id, password, null, true);
      // An owner of the site types the owner's key again: otherwise whoever found the paper signs in with the password they just made, and has the desk.
      run("DELETE FROM desk_owners WHERE user_id = ?", u.id);
      tell(u.id, `Somebody signed in with your spare key and set a new password. ${NEW_PASSWORD_ENDS} That key is used up, and a new one was shown. ${NOT_YOU}`);
      return { userId: u.id, key };
    });
  });
}
/** The line "Write down a spare key" on the start page: until they have one or said "Not now". */
export const wantsSpareLine = (userId: number): boolean => !one("SELECT 1 FROM account_keys WHERE user_id = ? AND (kind = 'spare' OR (kind = 'offered' AND hash = 'no'))", userId);
/** It never comes back, and no alert about it comes either. */
export function passSpareLine(userId: number): void {
  run("INSERT INTO account_keys (user_id, kind, hash, at) VALUES (?, 'offered', 'no', ?) ON CONFLICT (user_id, kind) DO UPDATE SET hash = 'no'", userId, nowIso());
}
/**
 * One alert, once in the life of an account, and at a calm moment: they have just signed up for a show that is at least two days away. Never on
 * a show day, and not for somebody who has a key.
 */
export function offerSpareKey(userId: number, show: { starts_on: string; timezone: string }, now: number = Date.now()): boolean {
  const days = (Date.parse(show.starts_on) - Date.parse(showToday(show.timezone, new Date(now)))) / 86_400_000, email = one<{ email: string }>("SELECT email FROM users WHERE id = ?", userId)?.email;
  if (!(days >= 2) || !email || isDemoAccount(email) || one("SELECT 1 FROM account_keys WHERE user_id = ? AND kind IN ('spare','offered')", userId)) return false;
  run("INSERT INTO account_keys (user_id, kind, at) VALUES (?, 'offered', ?)", userId, nowIso());
  return notify(userId, { kind: "account", href: "/account#spare", text: "Lost phone or forgotten password on the morning of a show? A spare key on paper gets you back in. You can make one on your account page." });
}

// ---------------------------------------------------------------- a new password, and the other devices

export function assertNewPassword(password: string): void {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) throw new ValidationError(`Use at least ${MIN_PASSWORD_LENGTH} characters for the new password`);
  if (password.length > 200) throw new ValidationError("Keep the password under 200 characters");
}
/** Everything that could still let somebody in: the sessions but one, codes that are shown, a link that waits. */
function endOthers(userId: number, keep: string | null): number {
  run("DELETE FROM phone_codes WHERE user_id = ?", userId);
  run("DELETE FROM account_keys WHERE user_id = ? AND kind = 'link'", userId);
  return run("DELETE FROM sessions WHERE user_id = ? AND token <> ?", userId, keep ?? "");
}
/** Called in a transaction, after whatever proves who it is. Gives the new spare key, or "" where there was none and none is wanted. */
export function newPassword(userId: number, password: string, keep: string | null, key: boolean): string {
  const had = hasSpareKey(userId) !== "";
  run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(password), userId);
  endOthers(userId, keep);
  return had || key ? putKey(userId) : "";
}
export function changePassword(userId: number, session: string, old: string, password: string, now: number = Date.now()): string {
  assertOwn(userId);
  assertNewPassword(password);
  assertPassword(userId, old, now);
  return tx(() => {
    const key = newPassword(userId, password, session, false);
    tell(userId, `Your password was changed. ${NEW_PASSWORD_ENDS} Was that not you? “Can’t get in?” on the sign-in page says how to get back in.`);
    return key;
  });
}
/** How many others are signed in to this account now. */
export const otherDevices = (userId: number, session: string): number => one<{ n: number }>("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND token <> ? AND expires_at > ?", userId, session, nowIso())!.n;
export function signOutOthers(userId: number, session: string): number {
  assertOwn(userId);
  return tx(() => { const n = otherDevices(userId, session); endOthers(userId, session); return n; });
}

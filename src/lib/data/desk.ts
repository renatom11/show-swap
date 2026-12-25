// The owner's desk: who is the owner, what is waiting, and what they decide. Every function takes the acting user and checks for
// itself that they are an owner; to anybody else the desk is not there (NotFoundError, so that /desk is an ordinary 404).
//
// Who is the owner. SHOWSWAP_OWNERS holds "email=key" entries. Nobody checks at sign-up that an email is yours, so being signed in as
// the listed email proves nothing: a stranger may have registered it first. The key does. It is typed once into the account
// (/desk/key), and that account is remembered from then on. A stranger with the owner's email does not have the key, and somebody
// who finds the key needs the account with that email as well. What is remembered is a keyed hash of account, email and key:
// changing or removing the entry in the setting ends it at once, and the database never holds the key.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/site";
import { nowIso } from "@/lib/format";
import { deskCasePhotos } from "./case-photo";
import { endOpen } from "./ending";
import { NotFoundError, ValidationError } from "./errors";
import { isDemoAccount } from "./leave-account";
import { missingHidden } from "./missing-settle";
import { notify } from "./notifications";
import { assertPassword } from "./own-password";
import { putBack, takeDown, type ReportKind, type Shown } from "./reports";
import { appSecret } from "./secrets";
import { isGoneAccount, pauseOf } from "./standing";
import { assertTries, countTry } from "./tries";
import { tx } from "./util";
import { NEW_PASSWORD_ENDS, assertNewPassword, hashOf, newPassword } from "./ways-in";

export const MIN_OWNER_KEY = 20;
export const MAX_PAUSE_NOTE = 300;
/** Wrong keys by one account in ten minutes. */
export const MAX_WRONG_KEYS = 5;

let warned = "";
/** Email -> key, from the setting. What is not usable is left out, and the log says how many. Never which, or what they were. */
function owners(): Map<string, string> {
  const setting = process.env.SHOWSWAP_OWNERS ?? "";
  const out = new Map<string, string>();
  let bad = 0;
  for (const entry of setting.split(/[\s,;]+/).filter(Boolean)) {
    const at = entry.indexOf("=");
    const email = entry.slice(0, at).toLowerCase(), key = entry.slice(at + 1);
    // The demo's accounts belong to everybody.
    if (at < 1 || !email.includes("@") || email.endsWith(DEMO_EMAIL_DOMAIN) || key.length < MIN_OWNER_KEY) bad++;
    else out.set(email, key);
  }
  const now = `${setting.length}:${bad}`;
  if (bad && warned !== now) {
    warned = now;
    console.warn(`SHOWSWAP_OWNERS: ${bad} ${bad === 1 ? "entry is" : "entries are"} not usable. Each has to read email=key, with a key of at least ${MIN_OWNER_KEY} characters without spaces, commas or semicolons`);
  }
  return out;
}
const emailOf = (userId: number) => (getDb().prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string } | undefined)?.email.toLowerCase() ?? "";
const mac = (text: string) => createHmac("sha256", appSecret("desk")).update(text).digest("hex");
const proofOf = (userId: number, email: string, key: string) => mac(JSON.stringify([userId, email, key]));
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function isOwner(userId: number): boolean {
  const row = getDb().prepare("SELECT proof FROM desk_owners WHERE user_id = ?").get(userId) as { proof: string } | undefined;
  if (!row || isGoneAccount(userId)) return false;
  const email = emailOf(userId);
  const key = owners().get(email);
  return key !== undefined && same(row.proof, proofOf(userId, email, key));
}
function assertOwner(userId: number): void {
  if (!isOwner(userId)) throw new NotFoundError("Not found");
}

/** Type the owner's key once. The answer is the same whether the email or the key is wrong, or there is no owner at all. */
export function claimDesk(userId: number, typed: string, now: number = Date.now()): void {
  const bucket = `desk:${userId}`;
  assertTries(bucket, MAX_WRONG_KEYS, "Too many wrong keys just now", now);
  const email = emailOf(userId);
  const key = owners().get(email);
  // Compared as keyed hashes: the same length and the same time whatever was typed.
  const right = same(mac(String(typed ?? "").trim()), mac(key ?? "")) && key !== undefined;
  if (!right) {
    countTry(bucket, now);
    throw new ValidationError("That is not the key for this account");
  }
  getDb().prepare("INSERT OR REPLACE INTO desk_owners (user_id, proof, at) VALUES (?, ?, ?)").run(userId, proofOf(userId, email, key), nowIso());
  log(userId, "claimed");
}

/** The accounts that hold the desk now. For telling them that something is waiting. */
export function deskOwners(): number[] {
  return (getDb().prepare("SELECT user_id AS id FROM desk_owners").all() as { id: number }[]).map((r) => r.id).filter(isOwner);
}

// ---------------------------------------------------------------- what is waiting

export interface DeskReport {
  kind: ReportKind;
  target_id: number;
  shown: Shown;
  /** When the first of them came in. */
  since: string;
  about: { id: number; name: string; paused: boolean; /** They deleted their account since. */ gone: boolean; /** Things of theirs that were taken down before. */ removed: number; joined: string };
  /** What people said. Their names are for the owner alone: one person who reports everything is worth knowing about. */
  said: { name: string; words: string; at: string; /** Since when they have an account, and how many reports they have sent in all. */ joined: string; sent: number }[];
  /** Pictures of a reported answer. */
  photos: number[];
  /** Addresses of the photo of a case, or of all of a reported case. */
  casePhotos: string[];
  /** It is hidden from everybody until this is decided. */
  hidden: boolean;
  status: "open" | "left" | "removed";
  decided_at: string;
}
interface Row { kind: ReportKind; target_id: number; about_id: number; reporter: string; reporter_joined: string; reporter_sent: number; words: string; shown: string; status: DeskReport["status"]; created_at: string; decided_at: string }

function reportsOf(rows: readonly Row[]): DeskReport[] {
  const db = getDb();
  const person = db.prepare(
    `SELECT u.id, u.name, u.created_at AS joined, (SELECT COUNT(DISTINCT r.kind || ':' || r.target_id) FROM reports r WHERE r.about_id = u.id AND r.status = 'removed') AS removed FROM users u WHERE u.id = ?`,
  );
  const photos = db.prepare("SELECT id FROM eyes_photos WHERE answer_id = ? ORDER BY id");
  const out = new Map<string, DeskReport>();
  for (const r of rows) {
    const key = `${r.kind}:${r.target_id}`;
    let d = out.get(key);
    if (!d) {
      const p = person.get(r.about_id) as { id: number; name: string; joined: string; removed: number };
      d = {
        kind: r.kind, target_id: r.target_id, shown: JSON.parse(r.shown) as Shown, since: r.created_at, said: [], status: r.status, decided_at: r.decided_at,
        about: { ...p, paused: pauseOf(p.id) !== null, gone: isGoneAccount(p.id) },
        photos: r.kind === "eyes_answer" ? (photos.all(r.target_id) as { id: number }[]).map((x) => x.id) : [],
        casePhotos: deskCasePhotos(r.kind, r.target_id),
        hidden: isHidden(r.kind, r.target_id),
      };
      out.set(key, d);
    }
    d.said.push({ name: r.reporter, words: r.words, at: r.created_at, joined: r.reporter_joined, sent: r.reporter_sent });
  }
  return [...out.values()];
}
function isHidden(kind: ReportKind, id: number): boolean {
  if (kind === "eyes_answer") return getDb().prepare("SELECT 1 FROM eyes_answers WHERE id = ? AND hidden_by IS NOT NULL").get(id) !== undefined;
  if (kind === "eyes_question") return getDb().prepare("SELECT 1 FROM eyes_requests WHERE id = ? AND (status = 'hidden' OR ended = 'reported')").get(id) !== undefined;
  if (kind === "missing") return missingHidden(id);
  return getDb().prepare("SELECT 1 FROM taken_down WHERE kind = ? AND target_id = ?").get(kind, id) !== undefined;
}
const ROWS = "SELECT r.kind, r.target_id, r.about_id, CASE WHEN r.reporter_id = r.about_id THEN 'ShowSwap itself' ELSE u.name END AS reporter, u.created_at AS reporter_joined, (SELECT COUNT(*) FROM reports m WHERE m.reporter_id = u.id) AS reporter_sent, r.words, r.shown, r.status, r.created_at, r.decided_at FROM reports r JOIN users u ON u.id = r.reporter_id";

export interface PausedPerson { id: number; name: string; note: string; at: string }
export interface LogLine { id: number; at: string; owner: string; action: string; kind: string; about: string }
export interface Desk {
  /** Oldest first. */
  waiting: DeskReport[];
  /** Latest first. */
  decided: DeskReport[];
  paused: PausedPerson[];
  log: LogLine[];
}
export function getDesk(userId: number): Desk {
  assertOwner(userId);
  const db = getDb();
  return {
    waiting: reportsOf(db.prepare(`${ROWS} WHERE r.status = 'open' ORDER BY r.created_at, r.id LIMIT 200`).all() as Row[]),
    decided: reportsOf(db.prepare(`${ROWS} WHERE r.status <> 'open' ORDER BY r.decided_at DESC, r.id DESC LIMIT 60`).all() as Row[]).filter((d) => d.shown.title !== ""),
    paused: db.prepare("SELECT u.id, u.name, a.note, a.at FROM accounts_off a JOIN users u ON u.id = a.user_id WHERE a.why = 'paused' ORDER BY a.at DESC, u.id").all() as PausedPerson[],
    log: db
      .prepare("SELECT l.id, l.at, COALESCE(o.name, 'Somebody') AS owner, l.action, l.kind, COALESCE(p.name, '') AS about FROM desk_log l LEFT JOIN users o ON o.id = l.owner_id LEFT JOIN users p ON p.id = l.about_id ORDER BY l.id DESC LIMIT 50")
      .all() as LogLine[],
  };
}
/** For the link on the owner's account page. */
export function countWaiting(userId: number): number {
  assertOwner(userId);
  return (getDb().prepare("SELECT COUNT(DISTINCT kind || ':' || target_id) AS n FROM reports WHERE status = 'open'").get() as { n: number }).n;
}
/** A picture of a reported answer. Null for any other picture: the desk is not a way to look at people's photos. */
export function getDeskPhoto(userId: number, photoId: number): { type: string; data: Buffer } | null {
  assertOwner(userId);
  const p = getDb()
    .prepare("SELECT p.type, p.data FROM eyes_photos p WHERE p.id = ? AND EXISTS (SELECT 1 FROM reports r WHERE r.kind = 'eyes_answer' AND r.target_id = p.answer_id)")
    .get(photoId) as { type: string; data: string } | undefined;
  return p ? { type: p.type, data: Buffer.from(p.data, "base64") } : null;
}

// ---------------------------------------------------------------- deciding

function log(ownerId: number, action: string, about?: { id: number; kind?: ReportKind; target?: number }): void {
  getDb().prepare("INSERT INTO desk_log (at, owner_id, action, kind, target_id, about_id) VALUES (?, ?, ?, ?, ?, ?)")
    .run(nowIso(), ownerId, action, about?.kind ?? "", about?.target ?? 0, about?.id ?? null);
}
function reported(kind: ReportKind, targetId: number): { about_id: number; shown: Shown; open: number; decided: number } {
  // The newest report has the thing as it was last seen.
  const r = getDb()
    .prepare(`SELECT about_id, shown, (SELECT COUNT(*) FROM reports WHERE kind = @kind AND target_id = @id AND status = 'open') AS open,
        (SELECT COUNT(*) FROM reports WHERE kind = @kind AND target_id = @id AND status <> 'open') AS decided
      FROM reports WHERE kind = @kind AND target_id = @id ORDER BY status = 'open' DESC, created_at DESC, id DESC LIMIT 1`)
    .get({ kind, id: targetId }) as { about_id: number; shown: string; open: number; decided: number } | undefined;
  if (!r) throw new NotFoundError("That report is not here any more");
  return { ...r, shown: JSON.parse(r.shown) as Shown };
}

/** Leave it (what a report hid is shown again) or take it down. Deciding twice is the same as once. */
export function decide(userId: number, kind: ReportKind, targetId: number, what: "left" | "removed"): void {
  assertOwner(userId);
  if (what !== "left" && what !== "removed") throw new ValidationError("Pick what to do");
  tx(() => {
    const r = reported(kind, targetId);
    if (!r.open) return;
    if (what === "left") putBack(kind, targetId, r.about_id, r.shown);
    else takeDown(kind, targetId, r.about_id, r.shown);
    getDb().prepare("UPDATE reports SET status = ?, decided_at = ? WHERE kind = ? AND target_id = ? AND status = 'open'").run(what, nowIso(), kind, targetId);
    log(userId, what, { id: r.about_id, kind, target: targetId });
  });
}

/** Take a decision back. What was taken down is there again, and the reports wait again. */
export function undoDecision(userId: number, kind: ReportKind, targetId: number): void {
  assertOwner(userId);
  tx(() => {
    const r = reported(kind, targetId);
    if (!r.decided) return;
    putBack(kind, targetId, r.about_id, r.shown);
    getDb().prepare("UPDATE reports SET status = 'open', decided_at = '' WHERE kind = ? AND target_id = ?").run(kind, targetId);
    log(userId, "undone", { id: r.about_id, kind, target: targetId });
  });
}

/**
 * Pause an account that something was reported about. From then on assertActive (./standing) refuses every write of theirs that
 * others would see. What they were still asking is taken back; what two people had agreed stands. `note` is shown to them.
 */
export function pausePerson(userId: number, personId: number, note = ""): void {
  assertOwner(userId);
  const text = String(note ?? "").replace(/\s+/g, " ").trim();
  if (text.length > MAX_PAUSE_NOTE) throw new ValidationError(`Keep it under ${MAX_PAUSE_NOTE} characters`);
  if (personId === userId || deskOwners().includes(personId)) throw new ValidationError("An owner’s account cannot be paused");
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM reports WHERE about_id = ?").get(personId)) throw new NotFoundError("Nothing was reported about that account");
  if (isGoneAccount(personId)) throw new ValidationError("That account was deleted");
  if (pauseOf(personId)) return;
  // First what is open, while their own functions still work for them.
  endOpen(personId, { agreed: false });
  tx(() => {
    db.prepare("DELETE FROM eyes_lookers WHERE user_id = ?").run(personId);
    db.prepare("INSERT OR IGNORE INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', ?, ?)").run(personId, text, nowIso());
    log(userId, "paused", { id: personId });
  });
}
export function unpausePerson(userId: number, personId: number): void {
  assertOwner(userId);
  const n = getDb().prepare("DELETE FROM accounts_off WHERE user_id = ? AND why = 'paused'").run(personId).changes;
  if (n) log(userId, "unpaused", { id: personId });
}

// ---------------------------------------------------------------- letting somebody back in

/** How long a link works. */
export const LINK_MIN = 60;
export const LINK_OFF = "This link does not work any more. Ask for a new one";

export interface LockedOut { id: number; name: string; email: string; joined: string; paused: boolean; /** The latest shows they had a table at, to ask them about. */ tables: string[] }
/** Whom the owner is about to help, before anything is made: enough to see that it is the person in front of them. */
export function findLockedOut(userId: number, email: string): LockedOut {
  assertOwner(userId);
  const db = getDb(), u = db.prepare("SELECT id, name, email, created_at AS joined FROM users WHERE email = ?").get(String(email ?? "").trim().toLowerCase()) as Omit<LockedOut, "paused" | "tables"> | undefined;
  if (!u || isGoneAccount(u.id)) throw new NotFoundError("No account has that email. Look for a typing mistake, or another email of theirs");
  if (isDemoAccount(u.email)) throw new ValidationError("That is a demo account, which visitors share. Its password is DEMO_PASSWORD");
  if (u.id === userId) throw new ValidationError("That is your own account. Your spare key, or another phone of yours, gets you back in");
  if (isOwner(u.id)) throw new ValidationError("That account has a desk of its own, so no link can be made for it. DEPLOY.md says what to do");
  const tables = (db.prepare("SELECT s.name, sv.booth FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? ORDER BY s.starts_on DESC, s.id DESC LIMIT 3").all(u.id) as { name: string; booth: string }[]).map((t) => (t.booth ? `${t.name}, booth ${t.booth}` : t.name));
  return { ...u, joined: u.joined.slice(0, 10), paused: pauseOf(u.id) !== null, tables };
}
/**
 * One link for one account, given back once and never again. The owner's password is asked for: a desk left open on a table would otherwise be
 * the key to every account. Whoever is still signed in there hears of it at once, and can stop it.
 */
export function makeWayBack(userId: number, email: string, password: string, now: number = Date.now()): string {
  const who = findLockedOut(userId, email);
  assertPassword(userId, password, now);
  const secret = randomBytes(18).toString("base64url"), at = new Date(now).toISOString();
  tx(() => {
    getDb().prepare("INSERT OR REPLACE INTO account_keys (user_id, kind, hash, until, by_id, at) VALUES (?, 'link', ?, ?, ?, ?)").run(who.id, hashOf("link", secret), now + LINK_MIN * 60_000, userId, at);
    log(userId, "link", { id: who.id });
    notify(who.id, { kind: "account", href: "/account#devices", text: "The people who run ShowSwap made a link to get back into your account, because somebody asked for one. Was that not you? Tap “Sign out my other devices” on your account page: that stops the link too." });
  });
  return secret;
}
interface LinkRow { user_id: number; name: string }
function linkRow(secret: string, now: number): LinkRow {
  const r = getDb().prepare("SELECT k.user_id, k.until, k.by_id, u.name FROM account_keys k JOIN users u ON u.id = k.user_id WHERE k.kind = 'link' AND k.hash = ?").get(hashOf("link", String(secret ?? "").slice(0, 100))) as (LinkRow & { until: number; by_id: number }) | undefined;
  // An owner who is none any more has no say here either.
  if (!r || r.until <= now || !isOwner(r.by_id) || isGoneAccount(r.user_id) || isOwner(r.user_id)) throw new ValidationError(LINK_OFF);
  return r;
}
/** Whose account it is. Looking does not use it up. */
export const lookWayBack = (secret: string, now: number = Date.now()): string => linkRow(secret, now).name;
/** Once. Gives the account and its new spare key. */
export function resetWithLink(secret: string, password: string, now: number = Date.now()): { userId: number; key: string } {
  assertNewPassword(password);
  return tx(() => {
    const { user_id: id } = linkRow(secret, now), key = newPassword(id, password, null, true);
    log(id, "back-in");
    notify(id, { kind: "account", href: "/account#devices", text: `Somebody set a new password with the link that the people who run ShowSwap made for you. ${NEW_PASSWORD_ENDS} Was that not you? Tell them at once.` });
    return { userId: id, key };
  });
}

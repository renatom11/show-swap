// What a piece of demo content (see the top of seed.ts) builds with: finding the demo's own accounts, shows and cards, and adding
// to them without ever repeating, changing or undoing anything. No demo content in here.
import { DEMO_EMAIL_DOMAIN, UPCOMING_SLUG, LIVE_SLUG } from "./site";
import { alertWants } from "@/lib/data/want-match";
import {
  addCardsToCase, createWant, getRegistration, hashPassword, NotAllowedError, NotFoundError, saveImport, setWantPaused, todayIso, ValidationError, type WantInput,
} from "@/lib/data";
import { cardIndexer, chunks, placeholders, tx } from "@/lib/data/util";
import { nextNumber } from "@/lib/db/numbers";
import { nextEntry } from "@/lib/data/case-out";
import { touchShown } from "@/lib/data/shown";
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { Card, CardLocation, CardSource, Show } from "@/lib/types";

export { DEMO_EMAIL_DOMAIN };
/** Both demo shows are in Michigan; their dates are days in this zone, whatever zone the machine running the seed is in. */
export const SHOW_TIMEZONE = "America/Detroit";
/** First and last day (days from today) of each demo show. */
export const LIVE_SHOW = { name: "Motor City Card Show", slug: LIVE_SLUG, start: 0, end: 1 };
export const UPCOMING_SHOW = { name: "Great Lakes Collectors Expo", slug: UPCOMING_SLUG, start: 24, end: 25 };

export function day(offset: number): string {
  const [y, m, d] = todayIso(new Date(), SHOW_TIMEZONE).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

/** Something a piece needs is not there (any more): a visitor sold the card, took it out, or has the email address. */
export class Missing extends Error {}
const expected = (e: unknown) =>
  e instanceof Missing || e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError;

// ---- Which accounts are the demo's ----
// Anybody can sign up with any address, so an address is not proof. The first accounts were made in one go with the
// organizer's; the ones a later piece adds are written down in demo_pieces as "user:<id>".
const FIRST_MINUTES = 10;

/** Email -> id of every demo account, or of the first `most`. Empty when this is not a demo database. */
export function demoUsers(most = -1): Map<string, number> {
  const rows = getDb()
    .prepare(
      `SELECT u.email, u.id FROM users u WHERE instr(lower(u.email), ?) > 1 AND (
         EXISTS (SELECT 1 FROM demo_pieces p WHERE p.key = 'user:' || u.id)
         OR (julianday(u.created_at) - (SELECT julianday(o.created_at) FROM users o WHERE o.email = ?)) * 1440 BETWEEN -1 AND ?)
       ORDER BY u.id LIMIT ?`,
    )
    .all(DEMO_EMAIL_DOMAIN, `organizer${DEMO_EMAIL_DOMAIN}`, FIRST_MINUTES, most) as { email: string; id: number }[];
  return new Map(rows.map((r) => [r.email.toLowerCase(), r.id]));
}

/** One of the two demo shows: by its name, or by its address if somebody signed in as the organizer has renamed it. */
export function demoShow(s: { name: string; slug: string }): Show | undefined {
  return getDb()
    .prepare(
      "SELECT s.* FROM shows s JOIN users u ON u.id = s.organizer_id WHERE u.email = ? AND (s.slug = ? OR s.name = ?) ORDER BY s.slug <> ?, s.id LIMIT 1",
    )
    .get(`organizer${DEMO_EMAIL_DOMAIN}`, s.slug, s.name, s.slug) as Show | undefined;
}

/** A card for a whole table of them: see Demo.bulk. */
export type BulkCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "cert_number" | "quantity" | "image_url" | "intent"> & { market_cents: number; dedupe_key: string };

/** The last password that was hashed: pieces that run one by one share it too. */
let hashed: { password: string; hash: string } | null = null;

export interface Account { email: string; name: string; bio: string }

/**
 * Handed to every piece. In the first seeding everything a piece asks for is there, and an error stops the seed so that it gets
 * noticed. In a top-up people have been using the demo for a while: what is missing throws Missing, and step() skips that step.
 */
export class Demo {
  readonly db = getDb();
  private users = demoUsers();
  private newestAlert = this.lastAlert();
  /** Visitors' alerts as they were: adding cards may also reword an alert that is there. */
  private readonly theirs: { id: number; text: string; href: string }[];

  constructor(readonly first: boolean, private readonly password: () => string) {
    this.theirs = first ? [] : (this.db.prepare("SELECT id, user_id, text, href FROM notifications").all() as { id: number; user_id: number; text: string; href: string }[]).filter((n) => !this.isDemo(n.user_id));
  }

  private lastAlert(): number {
    return (this.db.prepare("SELECT COALESCE(MAX(id), 0) AS n FROM notifications").get() as { n: number }).n;
  }

  /** The demo account with this short name ("fan" for fan@showswap.test). */
  user(name: string): number {
    const id = this.users.get(`${name}${DEMO_EMAIL_DOMAIN}`);
    if (!id) throw new Missing(`no demo account ${name}`);
    return id;
  }
  /** Makes the account if the demo does not have it yet. Throws when a visitor has taken the address. */
  account(name: string, shown: string, bio: string): number {
    const email = `${name}${DEMO_EMAIL_DOMAIN}`;
    const have = this.users.get(email);
    if (have) return have;
    if (this.has("SELECT 1 FROM users WHERE email = ?", email)) throw new Missing(`a visitor has signed up as ${email}`);
    // Hashing is slow on purpose, and these accounts share one password: once is enough.
    const password = this.password();
    if (hashed?.password !== password) hashed = { password, hash: hashPassword(password) };
    const id = Number(this.db.prepare("INSERT INTO users (email, name, password_hash, bio, created_at) VALUES (?, ?, ?, ?, ?)").run(email, shown, hashed.hash, bio, this.since()).lastInsertRowid);
    this.db.prepare("INSERT OR IGNORE INTO demo_pieces (key, at) VALUES (?, ?)").run(`user:${id}`, new Date().toISOString());
    this.users.set(email, id);
    return id;
  }
  /** The demo's people are regulars: with accounts made today, what they want would not count yet (src/lib/data/small-groups.ts). */
  private since = () => new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  isDemo(userId: number): boolean {
    return [...this.users.values()].includes(userId);
  }

  get live(): Show { return this.show(LIVE_SHOW); }
  get upcoming(): Show { return this.show(UPCOMING_SHOW); }
  /** For what can do without it. */
  get upcomingIfAny(): Show | undefined { return demoShow(UPCOMING_SHOW); }
  private show(s: { name: string; slug: string }): Show {
    const found = demoShow(s);
    if (!found) throw new Missing(`no show ${s.name}`);
    return found;
  }

  /**
   * One thing that makes sense on its own. In a top-up it either happens completely or, when something it needs is gone, not at
   * all, and the piece goes on with the next step. Returns whether it happened.
   */
  step(work: () => void): boolean {
    if (this.first) { work(); return true; }
    try {
      tx(work);
      return true;
    } catch (e) {
      if (!expected(e)) throw e;
      return false;
    }
  }

  /** Is there a row? For "only if they have not done this themselves". */
  has(sql: string, ...params: (string | number)[]): boolean {
    return this.db.prepare(`${sql} LIMIT 1`).get(...params) !== undefined;
  }

  /** Puts cards in a collection. One that is there already is left exactly as it is. Returns the ids, in the order given. */
  cards(userId: number, source: CardSource, cards: ImportedCard[]): number[] {
    const known = () => {
      const ids = new Map<string, number>();
      for (const part of chunks(cards.map((c) => c.dedupe_key))) {
        const rows = this.db
          .prepare(`SELECT id, dedupe_key FROM cards WHERE owner_id = ? AND source = ? AND dedupe_key IN (${placeholders(part.length)}) ORDER BY id DESC`)
          .all(userId, source, ...part) as { id: number; dedupe_key: string }[];
        for (const r of rows) ids.set(r.dedupe_key, r.id);
      }
      return ids;
    };
    const before = known();
    const fresh = cards.filter((c) => !before.has(c.dedupe_key));
    if (fresh.length) saveImport(userId, source, fresh);
    const now = fresh.length ? known() : before;
    return cards.flatMap((c) => now.get(c.dedupe_key) ?? []);
  }
  /** Puts cards in the account's case at a show. One that is there already stays where it is. */
  put(userId: number, showId: number, cardIds: number[], location: CardLocation): void {
    if (cardIds.length) addCardsToCase(userId, showId, cardIds, location);
  }

  /**
   * The same for hundreds, with as few written rows as there can be (Cloudflare counts them, and each index too): nine for a card in one
   * case. Only for cards that are new; run it in a step. `priced`: the day their values were read.
   */
  bulk(userId: number, cards: readonly BulkCard[], priced: string): number[] {
    const add = this.db.prepare(
      `INSERT INTO cards (id, owner_id, name, category, set_name, card_number, year, variant, condition, grader, grade, cert_number, quantity, market_cents, market_from, image_url, intent, source, dedupe_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'collectr 2026-12-01', ?, ?, 'collectr', ?, ?, ?)`,
    );
    const index = cardIndexer();
    let free = nextNumber("cards");
    const read = `${priced}T12:00:00.000Z`;
    // Before the show that is over by now.
    const had = new Date(Math.min(Date.parse(read), Date.now() - 40 * 24 * 3600_000)).toISOString();
    return cards.map((c) => {
      const id = Number(add.run(free++, userId, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.cert_number, c.quantity, c.market_cents, c.image_url, c.intent, c.dedupe_key, had, read).lastInsertRowid);
      index(id, c);
      return id;
    });
  }
  /** Puts new cards in a case without telling anybody: nobody wants a hundred alerts because the demo has grown. */
  fill(showVendorId: number, cards: readonly { card: number; location: CardLocation; sold: boolean }[], put = new Date()): void {
    const add = this.db.prepare("INSERT INTO show_cards (id, show_vendor_id, card_id, location, status, updated_at, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)"), first = nextEntry();
    cards.forEach((c, i) => {
      // Sold over the last few hours, not all at once.
      const when = new Date(put.getTime() - (c.sold ? (10 + ((i * 53) % 290)) * 60_000 : 0)).toISOString();
      add.run(first + i, showVendorId, c.card, c.location, c.sold ? (i % 5 ? "sold" : "traded") : "available", when, put.toISOString());
      touchShown(c.card);
    });
  }

  /** A card in a demo vendor's case. Name the set when there are two with the same name and variant. Throws when it is not there any more. */
  at(show: Show, vendor: string, name: string, variant: string, set = ""): { id: number; card: number } {
    const row = this.db
      .prepare(
        `SELECT sc.id AS id, c.id AS card FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
         WHERE sv.show_id = ? AND sv.user_id = ? AND c.name = ? AND c.variant = ? AND (? = '' OR c.set_name = ?) ORDER BY c.id`,
      )
      .get(show.id, this.user(vendor), name, variant, set, set) as { id: number; card: number } | undefined;
    if (!row) throw new Missing(`no ${name} (${variant}) in the case of ${vendor} at ${show.name}`);
    return row;
  }
  /** A card in a demo account's collection, whether or not it is in a case. */
  own(user: string, name: string, set: string): number {
    const row = this.db.prepare("SELECT id FROM cards WHERE owner_id = ? AND name = ? AND set_name = ? ORDER BY id").get(this.user(user), name, set) as { id: number } | undefined;
    if (!row) throw new Missing(`${user} has no ${name} (${set})`);
    return row.id;
  }

  /** Call it before anything that holds, answers for or moves a card in a case: throws if a real visitor is waiting for it. */
  untouched(showCardId: number): number {
    for (const sql of [
      "SELECT requester_id AS id FROM reservations WHERE status IN ('pending','confirmed') AND show_card_id = ?",
      "SELECT user_id AS id FROM bring_requests WHERE show_card_id = ?",
      "SELECT t.attendee_id AS id FROM trades t JOIN trade_cards c ON c.trade_id = t.id WHERE t.status IN ('pending','accepted') AND c.show_card_id = ?",
      "SELECT g.giver_id AS id FROM loop_legs a JOIN loops l ON l.id = a.loop_id JOIN loop_legs g ON g.loop_id = l.id WHERE l.status IN ('open','agreed') AND a.show_card_id = ?",
    ]) {
      const people = this.db.prepare(sql).all(showCardId) as { id: number }[];
      if (people.some((p) => !this.isDemo(p.id))) throw new Missing("a visitor has an interest in that card");
    }
    return showCardId;
  }

  /** A want list entry, unless the account has one with the same words. */
  want(user: string, input: WantInput, paused = false): void {
    const id = this.user(user);
    this.step(() => {
      if (this.has("SELECT 1 FROM wants WHERE user_id = ? AND query = ? COLLATE NOCASE", id, input.query)) return;
      const want = createWant(id, input);
      if (paused) setWantPaused(id, want.id, true);
    });
  }
  /** The alerts a vendor's case would have sent had it been filled after the want lists were written. */
  alertFrom(user: string, show: Show): void {
    const reg = getRegistration(this.user(user), show.id);
    if (!reg) return;
    const ids = this.db.prepare("SELECT card_id AS id FROM show_cards WHERE show_vendor_id = ? ORDER BY id").all(reg.id) as { id: number }[];
    alertWants(reg.id, ids.map((r) => r.id), undefined, false, new Set(this.users.values()));
  }
  /** WHERE clause for the alerts this piece has caused so far. */
  get newAlerts(): string {
    return `id > ${this.newestAlert}`;
  }

  /** Runs after each piece. Example content must not ring a real visitor's bell. */
  hush(): void {
    const ids = [...this.users.values()];
    this.db.prepare(`DELETE FROM notifications WHERE ${this.newAlerts} AND user_id NOT IN (${placeholders(ids.length)})`).run(...ids);
    const restore = this.db.prepare("UPDATE notifications SET text = ?, href = ? WHERE id = ? AND (text <> ? OR href <> ?)");
    for (const n of this.theirs) restore.run(n.text, n.href, n.id, n.text, n.href);
    this.newestAlert = this.lastAlert();
  }
}

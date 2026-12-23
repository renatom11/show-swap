// The pictures that links to a show, a case and a card show in messages. The server draws them itself (src/lib/post-art/raster.ts):
// nothing is uploaded, so there is no file from a stranger to check, and none can go out of date. One is drawn when somebody first asks
// for it, kept, and drawn again when something on it has changed. The address has a version in it, because chat apps keep what they saw.
import { createHash } from "node:crypto";
import { getDb, kept } from "@/lib/db";
import { placeVendors } from "@/lib/floormap";
import { MAX_KINDS, drawHall, type HallFacts } from "@/lib/post-art/hall";
import { png } from "@/lib/post-art/png";
import { Raster } from "@/lib/post-art/raster";
import { SIZES, drawCardLink, drawSheet, type SheetFacts } from "@/lib/post-art/sheet";
import type { Pen } from "@/lib/post-art/pen";
import { daysText } from "@/lib/post/words";
import type { CaseEntry, Show } from "@/lib/types";
import { getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError } from "./errors";
import { getShowMap } from "./maps";
import { boothText, casePicks } from "./post";
import { getShow } from "./shows";
import { getVendor } from "./vendors";
import { normalizeText, nowIso } from "./util";

export type PreviewKind = "show" | "case" | "card";
/** Kept pictures, all together. About 40 MB at the most. */
export const MAX_LINK_PICTURES = 200;
/** One server answers everybody, and drawing one takes a tenth of a second: so many in a minute, whoever asks. */
export const DRAWN_PER_MINUTE = 40;
/** A stored picture does not make way for a new one before this. */
const KEPT_AT_LEAST_MS = 4 * 3600_000;
/** Part of every hash. Raise it when the drawing changes. */
const LOOK = 1;

const showOf = (s: Pick<Show, "name" | "starts_on" | "ends_on" | "city" | "region" | "slug">): SheetFacts["show"] =>
  ({ name: s.name, when: daysText(s.starts_on, s.ends_on), place: [s.city, s.region].filter(Boolean).join(", "), key: s.slug });
const hashed = (x: unknown) => createHash("sha256").update(JSON.stringify([LOOK, x])).digest("hex").slice(0, 16);

// ---- The hall ----

const pretty = (category: string) => (/pok[eé]mon/i.test(category) ? "Pokémon" : category);
/** What is true of a show at this moment, for its picture. Counts what is open to anybody: cards that are still there, of open cases. */
export function hallFacts(show: Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "city" | "region" | "slug" | "timezone">, at: Date = new Date()): HallFacts {
  const vendors = getDb()
    .prepare("SELECT sv.id AS id, sv.booth AS booth, u.name AS name FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id")
    .all(show.id) as { id: number; booth: string; name: string }[];
  const rows = kept<{ id: number; category: string; n: number }>(
    `SELECT sv.id AS id, c.category AS category, COUNT(*) AS n FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id = ? AND sv.removed_at = '' AND sc.status IN ('available','reserved') GROUP BY sv.id, c.category ORDER BY n DESC, c.category`,
    show.id,
  );
  const main = new Map<number, string>();
  for (const r of rows) if (!main.has(r.id)) main.set(r.id, pretty(r.category));
  const tables = new Map<string, { label: string; tables: number }>();
  for (const c of main.values()) {
    const key = normalizeText(c);
    const t = tables.get(key) ?? { label: c, tables: 0 };
    t.tables++;
    if (key) tables.set(key, t);
  }
  const sorted = [...tables.entries()].sort((a, b) => b[1].tables - a[1].tables || (a[0] < b[0] ? -1 : 1));
  const own = sorted.length > MAX_KINDS ? sorted.slice(0, MAX_KINDS - 1) : sorted;
  const place = new Map(own.map(([k], i) => [k, i]));
  const kinds = own.map(([, t]) => t);
  if (own.length < sorted.length) kinds.push({ label: "Other", tables: sorted.slice(own.length).reduce((n, [, t]) => n + t.tables, 0) });
  const map = getShowMap(show.id);
  const kindOf = (id: number) => (main.has(id) ? place.get(normalizeText(main.get(id)!)) ?? kinds.length - 1 : -1);
  const { at: placed } = map ? placeVendors(map, vendors) : { at: {} as Record<string, { id: number }[]> };
  // The ones with the most in their case first.
  const size = new Map<number, number>();
  for (const r of rows) size.set(r.id, (size.get(r.id) ?? 0) + r.n);
  const names = map ? [] : [...vendors].sort((a, b) => (size.get(b.id) ?? 0) - (size.get(a.id) ?? 0) || a.id - b.id).slice(0, 24).map((v) => v.name);
  return {
    show: showOf(show), vendors: vendors.length, cards: rows.reduce((n, r) => n + r.n, 0), kinds, names,
    asOf: new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(at),
    map: map && {
      cols: map.cols, rows: map.rows, marks: map.landmarks,
      booths: map.booths.map((b) => { const here = placed[b.label]; return { x: b.x, y: b.y, label: b.label, kind: here?.length ? Math.max(...here.map((v) => kindOf(v.id))) : null }; }),
    },
  };
}
/** Organizer only: the same, for the picture they post. */
export function hallDesk(userId: number, showId: number, at: Date = new Date()): HallFacts {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer makes the show’s picture");
  return hallFacts(show, at);
}

// ---- One picture ----

interface Picture { show_id: number; show_vendor_id: number | null; show_card_id: number | null; facts: unknown; draw: (pen: Pen) => void }

/** What is on it now. Null for something that is not on the public pages: then there is no picture either. */
function picture(kind: PreviewKind, id: number): Picture | null {
  if (kind === "show") {
    const show = getShow(id);
    if (!show) return null;
    const { asOf: _now, ...facts } = hallFacts(show);
    void _now;
    return { show_id: id, show_vendor_id: null, show_card_id: null, facts, draw: (pen) => drawHall(pen, { ...facts, asOf: "" }, "link") };
  }
  const entry = kind === "card" ? getCaseEntry(id) : null;
  const vendor = getVendor(kind === "card" ? entry?.show_vendor_id ?? 0 : id);
  const show = vendor && getShow(vendor.show_id);
  if (!vendor || !show) return null;
  const at = { show_id: show.id, show_vendor_id: vendor.id }, booth = boothText(vendor.booth);
  if (kind === "card") {
    if (!entry) return null;
    const facts = { card: faceOf(entry), vendor: vendor.name, booth, show: showOf(show), ...cardLine(entry) };
    return { ...at, show_card_id: id, facts, draw: (pen) => drawCardLink(pen, facts) };
  }
  const facts: SheetFacts = {
    vendor: vendor.name, booth, show: showOf(show), map: null,
    cards: casePicks(vendor.user_id, show.id, vendor.id).map((c) => ({ ...faceOf(c), tag: c.toSee ? "just to see" : c.behind ? "behind the case" : undefined })),
  };
  return { ...at, show_card_id: null, facts, draw: (pen) => drawSheet(pen, facts, "link") };
}
const faceOf = (c: Pick<CaseEntry, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category">) =>
  ({ name: c.name, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, grader: c.grader, grade: c.grade, category: c.category });
function cardLine(e: CaseEntry): { line: string; gone: boolean } {
  if (e.status === "sold" || e.status === "traded") return { line: "This one is gone", gone: true };
  if (e.status === "reserved") return { line: "Somebody has it on hold", gone: false };
  if (e.location === "off_site") return { line: "Not at the show, ask the vendor", gone: false };
  if (e.intent === "pc") return { line: "Not for sale, come and see it", gone: false };
  return { line: e.location === "behind_case" ? "Behind the case, ask to see it" : "In the case, walk up and look", gone: false };
}

// Counted in memory: it is about this server's time, and starts afresh with it.
const drawn: number[] = [];
function mayDraw(now: number): boolean {
  while (drawn.length && drawn[0] < now - 60_000) drawn.shift();
  if (drawn.length >= DRAWN_PER_MINUTE) return false;
  drawn.push(now);
  return true;
}

function roomForOne(db: ReturnType<typeof getDb>): boolean {
  const last = db.prepare("SELECT at FROM link_pictures ORDER BY at DESC LIMIT 1 OFFSET ?").get(MAX_LINK_PICTURES - 1) as { at: string } | undefined;
  return !last || Date.now() - Date.parse(last.at) > KEPT_AT_LEAST_MS;
}

/** Null: nothing to show (any more), or too much to draw just now. */
export function linkPicture(kind: PreviewKind, id: number): { png: Uint8Array<ArrayBuffer>; tag: string } | null {
  const db = getDb(), key = `${kind}:${id}`;
  const p = picture(kind, id);
  if (!p) {
    db.prepare("DELETE FROM link_pictures WHERE key = ?").run(key);
    return null;
  }
  const facts = hashed(p.facts);
  const had = db.prepare("SELECT facts, png FROM link_pictures WHERE key = ?").get(key) as { facts: string; png: string } | undefined;
  if (had?.facts === facts) return { png: new Uint8Array(Buffer.from(had.png, "base64")), tag: facts };
  if (!mayDraw(Date.now())) return null;
  const { width, height } = SIZES.link, raster = new Raster(width, height);
  p.draw(raster);
  const file = png(raster.pixels, width, height);
  // Storing one costs up to a dozen written rows, and somebody who walks through every card would use up the day's share. So with the
  // table full of pictures from the last hours, another card's is drawn and not kept.
  if (!had && !roomForOne(db)) return { png: file, tag: facts };
  db.prepare("INSERT OR REPLACE INTO link_pictures (key, show_id, show_vendor_id, show_card_id, facts, png, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(key, p.show_id, p.show_vendor_id, p.show_card_id, facts, Buffer.from(file).toString("base64"), nowIso());
  db.prepare("DELETE FROM link_pictures WHERE key NOT IN (SELECT key FROM link_pictures ORDER BY at DESC LIMIT ?)").run(MAX_LINK_PICTURES);
  return { png: file, tag: facts };
}

/** For the address of the picture: changes when the picture may have. Cheap, because every view of the page asks for it. */
export function pictureVersion(kind: PreviewKind, id: number): string {
  const from = "show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = sv.user_id";
  const cols = "sv.booth, u.name AS vendor, s.name AS show, s.starts_on, s.ends_on, s.city, s.region";
  const row = kind === "show"
    ? kept(
        `SELECT s.name, s.starts_on, s.ends_on, s.city, s.region, (SELECT COUNT(*) FROM show_vendors sv WHERE sv.show_id = s.id AND sv.removed_at = '') AS vendors,
           (SELECT COUNT(*) FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = s.id AND sv.removed_at = '' AND sc.status IN ('available','reserved')) AS cards,
           (SELECT updated_at FROM show_maps m WHERE m.show_id = s.id) AS map FROM shows s WHERE s.id = ?`, id)[0]
    : kind === "case"
      ? getDb().prepare(
          `SELECT ${cols}, (SELECT MAX(id) FROM post_pictures p WHERE p.show_vendor_id = sv.id AND p.shared = 1) AS post,
             (SELECT COUNT(*) || MAX(sc.updated_at) || MAX(sc.added_at) FROM show_cards sc WHERE sc.show_vendor_id = sv.id) AS cards FROM ${from} WHERE sv.id = ?`).get(id)
      : getDb().prepare(
          `SELECT ${cols}, sc.status, sc.location, c.updated_at AS card FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
             JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = sv.user_id WHERE sc.id = ?`).get(id);
  return hashed(row).slice(0, 8);
}
/** In words, for those who cannot see it. */
export function pictureAlt(kind: PreviewKind, what: { title: string; booth?: string; show: string }): string {
  if (kind === "show") return `The floor plan of ${what.show} with the tables that have posted their cards`;
  return kind === "case" ? `Cards of ${what.title} laid out on a hall carpet${what.booth ? `, booth ${what.booth}` : ""}` : `${what.title}, drawn on a hall carpet${what.booth ? `, booth ${what.booth}` : ""}`;
}

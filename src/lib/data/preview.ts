// The pictures that links to a show, a case and a card show in messages. The server draws them itself (src/lib/post-art/raster.ts):
// nothing is uploaded, so there is no file from a stranger to check, and none can go out of date. One is drawn when somebody first asks
// for it, kept, and drawn again when something on it has changed. The address has a version in it, because chat apps keep what they saw.
import { clockAt } from "@/lib/clock";
import { createHash } from "node:crypto";
import { CARD_BOOTH } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { placeVendors } from "@/lib/floormap";
import { noCards } from "@/lib/tables/none";
import { MANY_TABLES } from "@/lib/tables/hall";
import { MAX_KINDS, NO_CARDS_KIND, drawHall, type HallFacts } from "@/lib/post-art/hall";
import { png } from "@/lib/post-art/png";
import { Raster } from "@/lib/post-art/raster";
import { SIZES, drawCardLink, drawSheet, type SheetFacts } from "@/lib/post-art/sheet";
import type { Pen } from "@/lib/post-art/pen";
import { daysText, entryLine } from "@/lib/post/words";
import { showPhase } from "@/lib/format";
import { hoursLine } from "@/lib/hours";
import type { CaseEntry, Show } from "@/lib/types";
import { getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError } from "./errors";
import { getShowHours } from "./hours";
import { getShowMap } from "./maps";
import { boothText, casePicks } from "./post";
import { getShow } from "./shows";
import { getVendor } from "./vendors";
import { normalizeText, nowIso } from "./util";
import { nameAt } from "./old-names";
import { isThere, listedAt, listedIn, listedCases } from "./sheets";

export type PreviewKind = "show" | "case" | "card";
/** Kept pictures, all together. About 40 MB at the most. */
export const MAX_LINK_PICTURES = 200;
/** One server answers everybody, and drawing one takes a tenth of a second: so many in a minute, whoever asks. */
export const DRAWN_PER_MINUTE = 40;
/** A stored picture does not make way for a new one before this. */
const KEPT_AT_LEAST_MS = 4 * 3600_000;
/** Part of every hash. Raise it when the drawing changes. */
const LOOK = 3;

const showOf = (s: Pick<Show, "name" | "starts_on" | "ends_on" | "city" | "region" | "slug">): SheetFacts["show"] =>
  ({ name: s.name, when: daysText(s.starts_on, s.ends_on), place: [s.city, s.region].filter(Boolean).join(", "), key: s.slug });
const hashed = (x: unknown) => createHash("sha256").update(JSON.stringify([LOOK, x])).digest("hex").slice(0, 16);

// ---- The hall ----

const pretty = (category: string) => (/pok[eé]mon/i.test(category) ? "Pokémon" : category);
/** What is true of a show at this moment, for its picture. Counts what is open to anybody: cards that are still there, of open cases. */
export function hallFacts(show: Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "city" | "region" | "slug" | "timezone" | "venue" | "entry" | "entry_child" | "table_count"> & { called_off?: string }, at: Date = new Date()): HallFacts {
  if (show.called_off) return { show: showOf(show), tables: 0, vendors: 0, cards: 0, kinds: [], names: [], sold: false, about: ["It does not take place"], early: false, over: false, asOf: "", map: null, off: true };
  const vendors = listedCases(show.id).map(({ id, booth, name }) => ({ id, booth, name })), none = new Set(listedCases(show.id).filter(noCards).map((c) => c.id));
  const counts = new Map<string, { id: number; category: string; n: number }>();
  let sold = false;
  for (const l of listedAt(show.id)) {
    if (!isThere(l)) { sold = true; continue; }
    const key = `${l.show_vendor_id} ${l.category}`, c = counts.get(key);
    if (c) c.n++;
    else counts.set(key, { id: l.show_vendor_id, category: l.category, n: 1 });
  }
  const rows = [...counts.values()].sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));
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
  const plan = getShowMap(show.id), map = plan && vendors.length && /* Fewer, and most of the hall missing: their names. A floor plan would look empty. */ vendors.length < MANY_TABLES && vendors.length * 4 < plan.booths.length ? null : plan;
  const kindOf = (id: number) => (main.has(id) ? place.get(normalizeText(main.get(id)!)) ?? kinds.length - 1 : none.has(id) ? NO_CARDS_KIND : -1);
  const { at: placed } = map ? placeVendors(map, vendors) : { at: {} as Record<string, { id: number }[]> };
  // The ones with the most in their case first.
  const size = new Map<number, number>();
  for (const r of rows) size.set(r.id, (size.get(r.id) ?? 0) + r.n);
  const town = [show.city, show.region].filter(Boolean).join(", ");
  const names = map ? [] : !vendors.length ? (show.venue || town ? [show.venue, town] : [daysText(show.starts_on, show.ends_on)]).filter(Boolean) : [...vendors].sort((a, b) => (size.get(b.id) ?? 0) - (size.get(a.id) ?? 0) || a.id - b.id).slice(0, 24).map((v) => v.name);
  return {
    show: showOf(show), tables: show.table_count ?? 0, vendors: vendors.length, cards: rows.reduce((n, r) => n + r.n, 0), kinds, names, sold,
    about: vendors.length >= MANY_TABLES ? [] : hallAbout(show),
    early: showPhase(show, at) === "upcoming", over: showPhase(show, at) === "past",
    asOf: `${new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, weekday: "long", month: "short", day: "numeric" }).format(at)}, ${clockAt(at, show.timezone)}`,
    map: map && {
      cols: map.cols, rows: map.rows, marks: map.landmarks,
      booths: map.booths.map((b) => { const here = placed[b.label]; return { x: b.x, y: b.y, label: b.label, kind: here?.length ? Math.max(...here.map((v) => kindOf(v.id))) : null }; }),
    },
  };
}
/** "Doors: 10 AM to 5 PM", "Entry: $5, children free": as far as they are given. */
function hallAbout(show: Pick<Show, "id" | "starts_on" | "ends_on" | "timezone" | "entry" | "entry_child">): string[] {
  const hours = hoursLine(show.starts_on, getShowHours(show)), entry = entryLine(show.entry, show.entry_child);
  return [hours && `Doors: ${hours}`, entry && `Entry: ${entry}`].filter(Boolean);
}
/** Organizer only: the same, for the picture they post. */
export function hallDesk(userId: number, showId: number, at: Date = new Date()): HallFacts {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer makes the show’s picture");
  const facts = hallFacts(show, at);
  return backOn(show, at) ? { ...facts, tables: 0, vendors: 0, cards: 0, sold: false, map: null, about: hallAbout(show), back: true } : facts;
}
/** It was called off and takes place after all: the picture and the text say so, until the organizer takes the usual ones or the show begins. */
export const backOn = (show: Pick<Show, "starts_on" | "ends_on" | "timezone" | "called_off" | "back_on">, at: Date = new Date()): boolean => Boolean(show.back_on) && !show.called_off && showPhase(show, at) === "upcoming";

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
  // A case or a card at a show that is called off brings nobody there: its link shows what the show's own link does.
  if (show.called_off) {
    const facts = hallFacts(show);
    return { show_id: show.id, show_vendor_id: vendor.id, show_card_id: kind === "card" ? id : null, facts: { ...facts, asOf: undefined }, draw: (pen) => drawHall(pen, facts, "link") };
  }
  const at = { show_id: show.id, show_vendor_id: vendor.id }, booth = boothText(entry?.booth ?? vendor.booth);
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
  const cols = "sv.booth, sv.show_id, sv.user_id, u.name AS vendor, s.name AS show, s.starts_on, s.ends_on, s.city, s.region, s.called_off";
  const row = kind === "show"
    ? {
        ...(getDb().prepare("SELECT s.name, s.starts_on, s.ends_on, s.city, s.region, s.venue, s.entry, s.entry_child, s.table_count, s.called_off, (SELECT updated_at FROM show_maps m WHERE m.show_id = s.id) AS map FROM shows s WHERE s.id = ?").get(id) as object),
        vendors: listedCases(id).length, cards: listedAt(id).filter(isThere).length,
      }
    : kind === "case"
      ? {
          ...(getDb().prepare(`SELECT ${cols}, (SELECT MAX(id) FROM post_pictures p WHERE p.show_vendor_id = sv.id AND p.shared = 1) AS post FROM ${from} WHERE sv.id = ?`).get(id) as object),
          // From the list that the page has read already: asked of the table, it costs a row for each card after every sale.
          cards: listedIn(id, 0),
        }
      : getDb().prepare(
          `SELECT ${cols.replace("sv.booth", `${CARD_BOOTH} AS booth`)}, sc.status, sc.location, c.updated_at AS card FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
             JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = sv.user_id WHERE sc.id = ?`).get(id);
  const of = row as { show_id?: number; user_id?: number; vendor?: string } | undefined;
  return hashed(of?.vendor ? { ...of, vendor: nameAt(of.show_id!, of.user_id!, of.vendor) } : row).slice(0, 8);
}
/** In words, for those who cannot see it. */
export function pictureAlt(kind: PreviewKind, what: { title: string; booth?: string; show: string; off?: boolean }): string {
  if (what.off) return `${what.show}: called off`;
  if (kind === "show") return `${what.show}: the tables that are on ShowSwap`;
  return kind === "case" ? `Cards of ${what.title} laid out on a hall carpet${what.booth ? `, booth ${what.booth}` : ""}` : `${what.title}, drawn on a hall carpet${what.booth ? `, booth ${what.booth}` : ""}`;
}

// "Photo of your case": the photo a vendor takes of their table anyway, with a dot on every card they list. Visitors tap a card in it, and
// a card without a dot can be asked about: everybody who means the same place is one question, and hears the same answer.
//
// WHEN IT IS PUBLIC: only while the doors of the show are open (./hours). Before that and at night a photo of the full case, with the booth,
// is a list of what to steal (./shop-window), and "here in the case" is only true while somebody stands behind it. Its vendor always sees it.
// Never public about it: who asked, and a place of a card that is "not at the show".
import { randomBytes } from "node:crypto";
import { MAX_CASE_PHOTOS, MAX_DOTS, FULL, sameSpot, apart, withDot, withDots, type CasePhoto, type Dot, type Say, type Spot, type SpotStatus } from "@/lib/casephoto/spot";
import { getDb, kept } from "@/lib/db";
import { cleanPhoto } from "@/lib/eyes/photo";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import type { Card, Show, ShowVendor } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { doorsNow } from "./hours";
import { notify } from "./notifications";
import { cardsIn, listedIn, openCases } from "./sheets";
import { getShow } from "./shows";
import { assertActive, assertReach } from "./standing";
import { nowIso, tx } from "./util";

export const CASE_PHOTO_BYTES = 320 * 1024;
export const CASE_PHOTO_SIDE = 1680;
/** Photos kept at once: by one vendor, by one whose account is new, at one show, and by everybody. */
export const CASE_PHOTO_CAPS = { person: 12, fresh: 4, show: 300, all: 1000 };
/** Questions: open ones of one person at a show and at one table, in 24 hours, and waiting for one vendor. */
export const SPOT_CAPS = { open: 6, table: 3, day: 15, waiting: 20 };
/** Bytes, dots and questions go so many days after the show. */
export const CASE_PHOTO_DAYS = 7;
const NEW_DAYS = 7, DAY_MS = 86_400_000;
/** A vendor who picked the wrong card and picks again: whoever asked reads the right one. */
const CORRECT_MS = 2 * 3600_000;

interface Row { id: number; show_vendor_id: number; v: string; width: number; height: number; dots: string; to_check: number; removed_at: string }
interface SpotRow extends Spot { id: number; photo_id: number; show_vendor_id: number; status: SpotStatus; show_card_id: number | null; answered_at: string }
type Reg = Pick<ShowVendor, "id" | "show_id" | "user_id" | "booth"> & { removed_at: string; name: string };
type Dated = Pick<Show, "id" | "slug" | "starts_on" | "ends_on" | "timezone">;

const ROWS = "SELECT id, show_vendor_id, v, width, height, dots, to_check, removed_at FROM case_photos WHERE show_vendor_id = ? ORDER BY id";
/** Asked by every page about a case, and nearly always the answer is that there is none: kept in memory, and by an index. */
const rowsOf = (regId: number) => kept<Row>(ROWS, regId);
const read = (json: string): Dot[] => (JSON.parse(json) as [number, number, number, number][]).map(([show_card_id, card_id, x, y]) => ({ show_card_id, card_id, x, y }));
const written = (dots: readonly Dot[]) => JSON.stringify(dots.map((d) => [d.show_card_id, d.card_id, d.x, d.y]));
const regOf = (id: number) => getDb().prepare("SELECT sv.id, sv.show_id, sv.user_id, sv.booth, sv.removed_at, u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?").get(id) as Reg | undefined;
const src = (slug: string, p: Pick<Row, "id" | "v">) => `/shows/${slug}/photo/${p.id}-${p.v}`;

/** Dots of cards that are still in this case and at the show. */
function dotsOf(p: Row, userId: number): Dot[] {
  if (p.dots === "[]") return [];
  const here = new Map(listedIn(p.show_vendor_id, userId).map((c) => [c.id, c]));
  return read(p.dots).filter((d) => { const c = here.get(d.show_card_id); return c?.card_id === d.card_id && c.location !== "off_site"; });
}
const shape = (p: Row, slug: string, userId: number): CasePhoto => ({ id: p.id, src: src(slug, p), width: p.width, height: p.height, dots: dotsOf(p, userId), check: p.to_check === 1, said: [] });

/** While somebody can walk up to it. */
export const casePhotosOpen = (show: Dated, at: Clock = new Date()) => doorsNow(show, at)?.state === "open";

/** What visitors see. `vendor`: a case that is on public pages (getVendor). */
export function casePhotos(show: Dated, vendor: Pick<ShowVendor, "id" | "user_id">, at: Clock = new Date()): CasePhoto[] {
  const rows = rowsOf(vendor.id).filter((p) => !p.removed_at);
  if (!rows.length || !casePhotosOpen(show, at)) return [];
  const said = kept<Spot & { photo_id: number; status: Say }>("SELECT photo_id, x, y, status FROM case_spots WHERE show_vendor_id = ? AND status IN ('nfs','come') ORDER BY id", vendor.id);
  return rows.map((p) => ({ ...shape(p, show.slug, vendor.user_id), said: said.filter((s) => s.photo_id === p.id).map((s) => ({ x: s.x, y: s.y, say: s.status })) }));
}
/** "Here in the case": where these cards lie. Not of one that was put behind it since, nor while nobody has said that the dots fit the new photo. */
export function inCasePhoto(show: Dated, regId: number, showCardIds: readonly number[], at: Clock = new Date()): { photo: CasePhoto; dots: Dot[] } | null {
  const rows = rowsOf(regId).filter((p) => !p.removed_at && !p.to_check && showCardIds.some((id) => p.dots.includes(`[${id},`)));
  if (!rows.length || !casePhotosOpen(show, at)) return null;
  const owner = openCases(show.id).find((c) => c.id === regId)?.user_id;
  if (!owner) return null;
  const lies = new Set(listedIn(regId, owner).filter((c) => c.location === "on_floor" && showCardIds.includes(c.id)).map((c) => c.id));
  // The photo with the most of them.
  const all = rows.map((p) => { const photo = shape(p, show.slug, owner); return { photo, dots: photo.dots.filter((d) => lies.has(d.show_card_id)) }; });
  return all.filter((a) => a.dots.length).sort((a, b) => b.dots.length - a.dots.length)[0] ?? null;
}

// ---- The vendor ----

function mine(userId: number, photoId: number): { p: Row; reg: Reg } {
  const p = getDb().prepare("SELECT id, show_vendor_id, v, width, height, dots, to_check, removed_at FROM case_photos WHERE id = ?").get(photoId) as Row | undefined;
  const reg = p && regOf(p.show_vendor_id);
  if (!p || !reg) throw new NotFoundError("That photo is not here any more");
  if (reg.user_id !== userId) throw new NotAllowedError("That is another vendor’s case");
  return { p, reg };
}
/** One that was taken down stays as it was until the site's owner puts it back. */
function changeable(userId: number, photoId: number) {
  const found = mine(userId, photoId);
  if (found.p.removed_at || found.reg.removed_at) throw new NotAllowedError("This photo was taken down by the people who run ShowSwap");
  // A tap that waited for signal until the next day would send people to an empty hall.
  const show = getShow(found.reg.show_id);
  if (!show || showPhase(show) === "past") throw new ValidationError("This show is over");
  return found;
}

export interface SpotAsked extends Spot { id: number; photo_id: number; people: number }
export interface MyCasePhotos { photos: (CasePhoto & { down: boolean })[]; asked: SpotAsked[]; /** Visitors see them right now. */ open: boolean }
export function myCasePhotos(userId: number, show: Dated, at: Clock = new Date()): MyCasePhotos {
  const reg = getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(show.id, userId) as { id: number } | undefined;
  if (!reg) return { photos: [], asked: [], open: false };
  const asked = getDb().prepare(
    "SELECT s.id, s.photo_id, s.x, s.y, (SELECT COUNT(*) FROM case_spot_asks a WHERE a.spot_id = s.id) AS people FROM case_spots s WHERE s.show_vendor_id = ? AND s.status = 'open' ORDER BY s.id").all(reg.id) as SpotAsked[];
  return { photos: rowsOf(reg.id).map((p) => ({ ...shape(p, show.slug, userId), down: p.removed_at !== "" })), asked, open: casePhotosOpen(show, at) };
}
/** The marks of each photo, for the vendor's own plan of the case (./case-plan). Of cards that are here, or were until somebody bought them. */
export const casePhotoRows = (showVendorId: number, userId: number): { width: number; height: number; dots: Dot[] }[] =>
  rowsOf(showVendorId).filter((p) => !p.removed_at).map((p) => ({ width: p.width, height: p.height, dots: dotsOf(p, userId) }));
/** Places somebody asks about, for the line on the vendor's page. `v`: asked for every few seconds, "" while there is none. */
export function spotsWaiting(userId: number, showId: number): { n: number; v: string } {
  const [{ n, last }] = kept<{ n: number; last: number | null }>("SELECT COUNT(*) AS n, MAX(s.id) AS last FROM show_vendors sv JOIN case_spots s ON s.show_vendor_id = sv.id AND s.status = 'open' WHERE sv.show_id = ? AND sv.user_id = ?", showId, userId);
  return { n, v: n ? `?${n}.${last}` : "" };
}

function assertRoom(userId: number, showId: number): void {
  const n = (sql: string, ...p: (string | number)[]) => (getDb().prepare(sql).get(...p) as { n: number }).n;
  const own = n("SELECT COUNT(*) AS n FROM show_vendors sv CROSS JOIN case_photos p ON p.show_vendor_id = sv.id WHERE sv.user_id = ?", userId);
  const fresh = n("SELECT COUNT(*) AS n FROM users WHERE id = ? AND created_at > ?", userId, new Date(Date.now() - NEW_DAYS * DAY_MS).toISOString()) > 0;
  if (own >= (fresh ? CASE_PHOTO_CAPS.fresh : CASE_PHOTO_CAPS.person)) throw new ValidationError(`We keep ${fresh ? CASE_PHOTO_CAPS.fresh : CASE_PHOTO_CAPS.person} photos for one vendor${fresh ? " in their first days here" : ""}. Take an older one off first`);
  if (n("SELECT COUNT(*) AS n FROM show_vendors sv CROSS JOIN case_photos p ON p.show_vendor_id = sv.id WHERE sv.show_id = ?", showId) >= CASE_PHOTO_CAPS.show || n("SELECT COUNT(*) AS n FROM case_photos") >= CASE_PHOTO_CAPS.all) {
    throw new ValidationError("There is no more room for photos at this show. Your list works as before");
  }
}
/** A photo, or a new picture in the place of one: then its dots stay where they are, to be checked. Returns its number. */
export function saveCasePhoto(userId: number, showId: number, bytes: Uint8Array, replace = 0, at: Clock = new Date()): number {
  assertActive(userId);
  const show = getShow(showId), reg = getDb().prepare("SELECT id, removed_at FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as { id: number; removed_at: string } | undefined;
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (!reg) throw new NotAllowedError("Join this show as a vendor first");
  if (reg.removed_at) throw new NotAllowedError("Your case at this show was taken down");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  const clean = cleanPhoto(bytes, CASE_PHOTO_BYTES, CASE_PHOTO_SIDE), data = Buffer.from(clean.bytes.buffer, clean.bytes.byteOffset, clean.bytes.byteLength).toString("base64");
  const db = getDb(), v = randomBytes(6).toString("hex");
  return tx(() => {
    let id = replace;
    if (replace) {
      const { p, reg: of } = changeable(userId, replace);
      if (of.show_id !== showId) throw new NotFoundError("That photo is not here any more");
      endSpots("photo_id", p.id, "has a new photo of the case. If the card you asked about is still in it, tap it again.");
      db.prepare("UPDATE case_photos SET v = ?, width = ?, height = ?, to_check = ? WHERE id = ?").run(v, clean.width, clean.height, Number(p.dots !== "[]"), p.id);
    } else {
      if ((db.prepare("SELECT COUNT(*) AS n FROM case_photos WHERE show_vendor_id = ?").get(reg.id) as { n: number }).n >= MAX_CASE_PHOTOS) throw new ValidationError(`${MAX_CASE_PHOTOS} photos is as many as there is room for. Take a new one in the place of another`);
      assertRoom(userId, showId);
      id = Number(db.prepare("INSERT INTO case_photos (show_vendor_id, v, width, height, created_at) VALUES (?, ?, ?, ?, ?)").run(reg.id, v, clean.width, clean.height, nowIso()).lastInsertRowid);
    }
    db.prepare("INSERT INTO case_photo_bytes (photo_id, type, data) VALUES (?, ?, ?) ON CONFLICT (photo_id) DO UPDATE SET type = excluded.type, data = excluded.data").run(id, clean.type, data);
    return id;
  });
}
export function dropCasePhoto(userId: number, photoId: number): void {
  const { p } = mine(userId, photoId);
  tx(() => {
    endSpots("photo_id", p.id, "took the photo of the case down. Ask at the table about the card you meant.");
    getDb().prepare("DELETE FROM case_photos WHERE id = ?").run(p.id);
  });
}
/** "They still fit." */
export function casePhotoChecked(userId: number, photoId: number): void {
  assertActive(userId);
  const { p } = changeable(userId, photoId);
  if (p.to_check) getDb().prepare("UPDATE case_photos SET to_check = 0 WHERE id = ?").run(p.id);
}

const place = (n: unknown) => { const v = Math.round(Number(n)); if (!Number.isFinite(v) || v < 0 || v > FULL) throw new ValidationError("That is not in the photo"); return v; };
/** From here on: `v` is the picture they had before them, `of` the card's own number. A phone with an older page sends neither. */
export interface DotInput extends Spot { photo: number; card: number; of?: number; v?: string; on: boolean; /** Moved from here. */ from?: Spot }
/** A place in the old picture means nothing in the new one. */
const assertPicture = (p: Row, v?: string) => { if (v && v !== p.v) throw new ValidationError("There is a new photo since, so this mark was left out. Mark it in the new one"); };
/** One dot, set, moved or taken off. Sent again it changes nothing. A dot where somebody asked is the answer. */
export function setCaseDot(userId: number, input: DotInput): void {
  assertActive(userId);
  const { p, reg } = changeable(userId, input.photo);
  // Taking a mark off is right in either: they moved to the new picture together.
  if (input.on) assertPicture(p, input.v);
  const card = listedIn(reg.id, userId).find((c) => c.id === input.card && (!input.of || c.card_id === input.of)), at = { x: place(input.x), y: place(input.y) };
  if (!card) { if (input.on) throw new NotFoundError("That card is not in this case any more"); return; }
  if (input.on && card.location === "off_site") throw new ValidationError("That card is marked as not at the show. Change it in your case first");
  const is = (d: Dot, s: Spot) => d.show_card_id === card.id && d.x === s.x && d.y === s.y;
  tx(() => {
    const db = getDb(), put = db.prepare("UPDATE case_photos SET dots = ? WHERE id = ?");
    const photos = (db.prepare(ROWS).all(reg.id) as Row[]).map((r) => ({ id: r.id, was: r.dots, dots: dotsOf(r, userId) })), here = photos.find((x) => x.id === p.id)!;
    if (!input.on) {
      if (here.dots.some((d) => is(d, at))) put.run(written(here.dots.filter((d) => !is(d, at))), p.id);
      return;
    }
    if (!here.dots.some((d) => is(d, at))) {
      const from = input.from && { x: place(input.from.x), y: place(input.from.y) };
      if (from) here.dots = here.dots.filter((d) => !is(d, from));
      if (here.dots.length >= MAX_DOTS) throw new ValidationError(`${MAX_DOTS} cards is as many as one photo can say`);
      const many = (db.prepare("SELECT quantity AS n FROM cards WHERE id = ?").get(card.card_id) as { n: number }).n;
      for (const [id, dots] of withDot(photos, p.id, { show_card_id: card.id, card_id: card.card_id, ...at }, many)) put.run(written(dots), id);
    }
    tellAsked(reg, p, here.dots, [{ show_card_id: card.id, card_id: card.card_id, ...at }]);
  });
}
/**
 * Every mark of one photo at once: as many rows are written as photos change. Sent again it changes nothing. Cards that are gone are left out.
 * `off`: the cards whose mark they took off. Any other mark that is not in `all` was made on another phone meanwhile, and stays.
 */
export function setCaseDots(userId: number, photo: number, all: readonly { card: number; of?: number; x: number; y: number }[], { v, off }: { v?: string; off?: readonly number[] } = {}): void {
  assertActive(userId);
  const { p, reg } = changeable(userId, photo), cards = new Map(listedIn(reg.id, userId).map((c) => [c.id, c]));
  if (all.length > MAX_DOTS) throw new ValidationError(`${MAX_DOTS} cards is as many as one photo can say`);
  assertPicture(p, v);
  const said = all.flatMap((d): Dot[] => { const c = cards.get(d.card); return c && (!d.of || d.of === c.card_id) && c.location !== "off_site" ? [{ show_card_id: c.id, card_id: c.card_id, x: place(d.x), y: place(d.y) }] : []; });
  const print = cardsIn(reg.id);
  tx(() => {
    const db = getDb(), put = db.prepare("UPDATE case_photos SET dots = ? WHERE id = ?");
    const photos = (db.prepare(ROWS).all(reg.id) as Row[]).map((r) => ({ id: r.id, was: r.dots, dots: dotsOf(r, userId) })), had = photos.find((x) => x.id === p.id)!.dots;
    const known = new Set([...all.map((d) => d.card), ...(off ?? [])]), dots = off ? [...said, ...had.filter((d) => !known.has(d.show_card_id))] : said;
    if (dots.length > MAX_DOTS) throw new ValidationError(`${MAX_DOTS} cards is as many as one photo can say`);
    const next = withDots(photos, p.id, dots, (id) => print.get(cards.get(id)?.card_id ?? 0)?.quantity ?? 1);
    for (const [id, now] of next) if (written(now) !== photos.find((x) => x.id === id)!.was) put.run(written(now), id);
    const here = next.get(p.id) ?? [];
    tellAsked(reg, p, here, here.filter((d) => !had.some((o) => o.show_card_id === d.show_card_id && o.x === d.x && o.y === d.y)));
  });
}
/** Whoever asked about a place where a card is marked now hears which one it is. */
function tellAsked(reg: Reg, p: Row, dots: readonly Dot[], set: readonly Dot[]): void {
  const db = getDb(), asked = set.length ? (db.prepare("SELECT * FROM case_spots WHERE photo_id = ?").all(p.id) as SpotRow[]) : [], since = new Date(Date.now() - CORRECT_MS).toISOString();
  if (!asked.length) return;
  const show = getShow(reg.show_id);
  if (!show) return;
  const told = new Set<number>();
  for (const d of set) {
    const near = asked.filter((s) => !told.has(s.id) && sameSpot(s, d, dots, p) && (s.status !== "card" || (s.show_card_id !== d.show_card_id && s.answered_at > since)))
      // Of two marks that are both near, the nearer one is the answer.
      .filter((s) => !set.some((o) => o !== d && apart(s, o, p) < apart(s, d, p)));
    if (!near.length) continue;
    for (const s of near) told.add(s.id);
    const title = cardTitle(db.prepare("SELECT * FROM cards WHERE id = ?").get(d.card_id) as Card);
    settle(near, "card", d.show_card_id, `${reg.name} says which card you asked about in the photo of their case: ${title}.`, `/shows/${show.slug}/cards/${d.show_card_id}`);
  }
}

/** Everybody who asked about these places hears the answer. A second answer corrects the alert they have. */
function settle(spots: readonly SpotRow[], status: SpotStatus, showCardId: number | null, text: string, href: string): void {
  const db = getDb();
  for (const s of spots) {
    db.prepare("UPDATE case_spots SET status = ?, show_card_id = ?, answered_at = ? WHERE id = ?").run(status, showCardId, nowIso(), s.id);
    for (const a of db.prepare("SELECT user_id FROM case_spot_asks WHERE spot_id = ?").all(s.id) as { user_id: number }[]) notify(a.user_id, { kind: "photo", dedupeKey: `spot:${s.id}`, text, href });
  }
}
const GONE = "does not show the photo of the case any more, so there is no answer about the card in it.";
const caseHref = (slug: string, regId: number) => `/shows/${slug}/vendors/${regId}`;
/** "Not for sale" or "Come and look", for a card they do not list. */
export function answerSpot(userId: number, spotId: number, say: Say): void {
  assertActive(userId);
  if (say !== "nfs" && say !== "come") throw new ValidationError("Pick one of the answers");
  const s = getDb().prepare("SELECT * FROM case_spots WHERE id = ?").get(spotId) as SpotRow | undefined;
  if (!s) throw new NotFoundError("That question is not here any more");
  const { reg } = changeable(userId, s.photo_id), show = getShow(reg.show_id);
  if (!show || s.status === say) return;
  const booth = reg.booth ? `booth ${reg.booth}` : "their booth";
  tx(() => settle([s], say, null, say === "nfs" ? `${reg.name} says the card you asked about in the photo of their case is not for sale.` : `${reg.name} says about the card you asked about in the photo of their case: come and look, at ${booth}.`, caseHref(show.slug, reg.id)));
}
/** Open questions about a photo that is going. The rows go too: a place in the old picture means nothing in the new one. */
function endSpots(column: "photo_id" | "show_vendor_id", id: number, why: string): void {
  const db = getDb();
  const open = db.prepare(`SELECT s.id, a.user_id, u.name, sh.slug, s.show_vendor_id AS reg FROM case_spots s JOIN case_spot_asks a ON a.spot_id = s.id JOIN show_vendors sv ON sv.id = s.show_vendor_id JOIN users u ON u.id = sv.user_id JOIN shows sh ON sh.id = sv.show_id
    WHERE s.${column} = ? AND s.status = 'open'`).all(id) as { id: number; user_id: number; name: string; slug: string; reg: number }[];
  for (const o of open) notify(o.user_id, { kind: "photo", dedupeKey: `spot:${o.id}`, text: `${o.name} ${why}`, href: caseHref(o.slug, o.reg) });
  db.prepare(`DELETE FROM case_spots WHERE ${column} = ?`).run(id);
}

// ---- Somebody who looks at it ----

/** What they asked and nobody has answered yet, in these photos. */
export function mySpots(userId: number, regId: number): (Spot & { photo_id: number })[] {
  return getDb().prepare("SELECT s.photo_id, s.x, s.y FROM case_spots s JOIN case_spot_asks a ON a.spot_id = s.id AND a.user_id = ? WHERE s.show_vendor_id = ? AND s.status = 'open'").all(userId, regId) as (Spot & { photo_id: number })[];
}
/** "Not listed. Ask what this is?" Says at once what the vendor has already said about that place. */
export function askSpot(userId: number, photoId: number, where: Spot, now: Clock = new Date(), v?: string): SpotStatus {
  assertActive(userId);
  const at = { x: place(where.x), y: place(where.y) }, db = getDb();
  const p = db.prepare("SELECT id, show_vendor_id, v, width, height, dots, to_check, removed_at FROM case_photos WHERE id = ?").get(photoId) as Row | undefined;
  const reg = p && regOf(p.show_vendor_id), show = reg && getShow(reg.show_id);
  if (!p || (v && v !== p.v) || p.removed_at || !reg || reg.removed_at || !show || !casePhotosOpen(show, now)) throw new NotFoundError("That photo is not here any more. Load the page again");
  if (reg.user_id === userId) throw new ValidationError("This is your own case");
  assertReach(userId, reg.user_id);
  const dots = dotsOf(p, reg.user_id);
  return tx(() => {
    const near = (db.prepare("SELECT * FROM case_spots WHERE photo_id = ? AND status <> 'card'").all(p.id) as SpotRow[]).filter((s) => sameSpot(s, at, dots, p)).sort((a, b) => apart(a, at, p) - apart(b, at, p))[0];
    if (near && near.status !== "open") return near.status;
    if (near && db.prepare("SELECT 1 FROM case_spot_asks WHERE user_id = ? AND spot_id = ?").get(userId, near.id)) return "open";
    const asked = db.prepare("SELECT a.at, s.status, s.show_vendor_id AS reg, sv.show_id AS show FROM case_spot_asks a JOIN case_spots s ON s.id = a.spot_id JOIN show_vendors sv ON sv.id = s.show_vendor_id WHERE a.user_id = ?").all(userId) as { at: string; status: SpotStatus; reg: number; show: number }[];
    const open = asked.filter((a) => a.status === "open" && a.show === reg.show_id), since = new Date(Date.now() - DAY_MS).toISOString();
    if (open.filter((a) => a.reg === reg.id).length >= SPOT_CAPS.table) throw new ValidationError(`${reg.name} has ${SPOT_CAPS.table} questions of yours to answer. Ask about the rest at the table`);
    if (open.length >= SPOT_CAPS.open || asked.filter((a) => a.at > since).length >= SPOT_CAPS.day) throw new ValidationError("That is as many questions as one person can ask for now. Ask at the table");
    let id = near?.id;
    if (!id) {
      const waiting = spotsWaiting(reg.user_id, reg.show_id).n;
      if (waiting >= SPOT_CAPS.waiting) throw new ValidationError(`${reg.name} has many questions waiting. Ask at the table`);
      id = Number(db.prepare("INSERT INTO case_spots (photo_id, show_vendor_id, x, y, created_at) VALUES (?, ?, ?, ?, ?)").run(p.id, reg.id, at.x, at.y, nowIso()).lastInsertRowid);
      // One alert while questions wait, however many there are. The rest is the line on their page.
      if (!waiting) notify(reg.user_id, { kind: "photo", dedupeKey: `spot:${id}`, text: `Somebody at ${show.name} asks what a card in the photo of your case is.`, href: `/my-shows/${show.slug}/photo` });
    }
    db.prepare("INSERT INTO case_spot_asks (user_id, spot_id, at) VALUES (?, ?, ?)").run(userId, id, nowIso());
    return "open";
  });
}

// ---- The picture itself ----

/** For its own address. `open`: anybody may have it, so a browser can keep it. */
export function casePhotoBytes(userId: number | null, photoId: number, v: string, isDesk: (id: number) => boolean, at: Clock = new Date()): { type: string; bytes: Uint8Array<ArrayBuffer>; open: boolean } | null {
  const p = getDb().prepare("SELECT id, show_vendor_id, v, removed_at FROM case_photos WHERE id = ?").get(photoId) as Row | undefined;
  const reg = p?.v === v ? regOf(p.show_vendor_id) : undefined, show = reg && getShow(reg.show_id);
  if (!p || !reg) return null;
  const open = Boolean(show && !p.removed_at && !reg.removed_at && casePhotosOpen(show, at));
  if (!open && userId !== reg.user_id && !(userId && isDesk(userId) && wasReported(p))) return null;
  const b = getDb().prepare("SELECT type, data FROM case_photo_bytes WHERE photo_id = ?").get(photoId) as { type: string; data: string } | undefined;
  return b ? { type: b.type, bytes: new Uint8Array(Buffer.from(b.data, "base64")), open } : null;
}
const wasReported = (p: Pick<Row, "id" | "show_vendor_id">) => getDb().prepare("SELECT 1 FROM reports WHERE (kind = 'case_photo' AND target_id = ?) OR (kind = 'vendor' AND target_id = ?) LIMIT 1").get(p.id, p.show_vendor_id) !== undefined;
/** For the desk: the photo that was reported, or all of a reported case. */
export function deskCasePhotos(kind: string, targetId: number): string[] {
  if (kind !== "case_photo" && kind !== "vendor") return [];
  return (getDb().prepare(`SELECT p.id, p.v, s.slug FROM case_photos p JOIN show_vendors sv ON sv.id = p.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE p.${kind === "vendor" ? "show_vendor_id" : "id"} = ? ORDER BY p.id`).all(targetId) as { id: number; v: string; slug: string }[]).map((p) => src(p.slug, p));
}
/** For a report: whose photo it is, if this person can see it. */
export function casePhotoOf(photoId: number, at: Clock = new Date()): { user_id: number; name: string; reg: number; show: Show } | null {
  const p = getDb().prepare("SELECT show_vendor_id, removed_at FROM case_photos WHERE id = ?").get(photoId) as { show_vendor_id: number; removed_at: string } | undefined;
  const reg = p && !p.removed_at ? regOf(p.show_vendor_id) : undefined, show = reg && !reg.removed_at ? getShow(reg.show_id) : null;
  return reg && show && casePhotosOpen(show, at) ? { user_id: reg.user_id, name: reg.name, reg: reg.id, show } : null;
}
/** Taken down (`at`) or put back (""). Nobody waits for an answer about a photo that is not there. */
export function hideCasePhoto(photoId: number, at: string): boolean {
  if (at) endSpots("photo_id", photoId, GONE);
  return getDb().prepare("UPDATE case_photos SET removed_at = ? WHERE id = ?").run(at, photoId).changes > 0;
}
/** The whole case was taken down. */
export const endSpotsOf = (showVendorId: number): void => endSpots("show_vendor_id", showVendorId, GONE);

// ---- Endings ----

/** A block, a pause or a deleted account: their questions are taken back, and a question nobody asks any more goes. */
export function partSpots(userId: number, withId?: number): void {
  const db = getDb();
  const mineToo = withId === undefined ? "a.user_id = @me" : "((a.user_id = @me AND sv.user_id = @other) OR (a.user_id = @other AND sv.user_id = @me))";
  const rows = db.prepare(`SELECT a.user_id, a.spot_id FROM case_spot_asks a JOIN case_spots s ON s.id = a.spot_id JOIN show_vendors sv ON sv.id = s.show_vendor_id WHERE s.status = 'open' AND ${mineToo}`)
    .all(withId === undefined ? { me: userId } : { me: userId, other: withId }) as { user_id: number; spot_id: number }[];
  for (const r of rows) {
    db.prepare("DELETE FROM case_spot_asks WHERE user_id = ? AND spot_id = ?").run(r.user_id, r.spot_id);
    db.prepare("DELETE FROM case_spots WHERE id = ? AND NOT EXISTS (SELECT 1 FROM case_spot_asks a WHERE a.spot_id = case_spots.id)").run(r.spot_id);
  }
}
/** The vendor leaves the show, or their account goes. */
export function leavingPhotos(showVendorId: number): void {
  if (!getDb().prepare("SELECT 1 FROM case_photos WHERE show_vendor_id = ? LIMIT 1").get(showVendorId)) return;
  endSpots("show_vendor_id", showVendorId, "is not at the show any more, so there is no answer about the card in their photo.");
  getDb().prepare("DELETE FROM case_photos WHERE show_vendor_id = ?").run(showVendorId);
}
export function sweepCasePhotos(at: Clock = new Date()): void {
  const rows = getDb().prepare("SELECT p.id, s.ends_on, s.timezone FROM case_photos p JOIN show_vendors sv ON sv.id = p.show_vendor_id JOIN shows s ON s.id = sv.show_id").all() as { id: number; ends_on: string; timezone: string }[];
  const then = new Date(new Date(at).getTime() - CASE_PHOTO_DAYS * DAY_MS);
  for (const r of rows) if (r.ends_on < showToday(r.timezone, then)) getDb().prepare("DELETE FROM case_photos WHERE id = ?").run(r.id);
}

import { getDb, kept } from "@/lib/db";
import type { CaseEntry, Show, ShowVendor } from "@/lib/types";
import { getCase } from "./case";
import { NotAllowedError, NotFoundError } from "./errors";
import { leavingCase } from "./leaving";
import { settleLoopsOf } from "./loop-settle";
import { getShow } from "./shows";
import { tx } from "./util";
import { assertActive } from "./standing";

/** A registration joined with the vendor's profile and case counts. */
export type VendorSummary = ShowVendor & {
  name: string;
  bio: string;
  card_count: number;
  on_floor_count: number;
  behind_case_count: number;
  off_site_count: number;
};

/** One of my registrations joined with its show. */
export type MyShow = Show & { show_vendor_id: number; booth: string; blurb: string; card_count: number };

/** The case is gone through once for all four counts. */
const vendorSelect = (where: string) => `
  SELECT sv.*, u.name AS name, u.bio AS bio, COUNT(sc.id) AS card_count,
    COUNT(CASE sc.location WHEN 'on_floor' THEN 1 END) AS on_floor_count,
    COUNT(CASE sc.location WHEN 'behind_case' THEN 1 END) AS behind_case_count,
    COUNT(CASE sc.location WHEN 'off_site' THEN 1 END) AS off_site_count
  FROM show_vendors sv JOIN users u ON u.id = sv.user_id LEFT JOIN show_cards sc ON sc.show_vendor_id = sv.id
  WHERE ${where} AND sv.removed_at = '' GROUP BY sv.id`;

/** Register as a vendor for a show. Registering again just updates the booth and blurb (the case is kept). */
export function registerForShow(userId: number, showId: number, booth = "", blurb = ""): ShowVendor {
  assertActive(userId);
  const db = getDb();
  if (!getShow(showId)) throw new NotFoundError("Show not found");
  db.prepare(
    `INSERT INTO show_vendors (show_id, user_id, booth, blurb) VALUES (?, ?, ?, ?)
     ON CONFLICT (show_id, user_id) DO UPDATE SET booth = excluded.booth, blurb = excluded.blurb`,
  ).run(showId, userId, (booth ?? "").trim(), (blurb ?? "").trim());
  return getRegistration(userId, showId)!;
}

/** Vendor only (the registration must be yours). */
export function updateRegistration(userId: number, showVendorId: number, patch: { booth?: string; blurb?: string }): ShowVendor {
  assertActive(userId);
  const reg = getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(showVendorId) as ShowVendor | undefined;
  if (!reg) throw new NotFoundError("Registration not found");
  if (reg.user_id !== userId) throw new NotAllowedError("That registration belongs to another vendor");
  getDb()
    .prepare("UPDATE show_vendors SET booth = ?, blurb = ? WHERE id = ?")
    .run(patch.booth !== undefined ? patch.booth.trim() : reg.booth, patch.blurb !== undefined ? patch.blurb.trim() : reg.blurb, showVendorId);
  return getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(showVendorId) as ShowVendor;
}

/** Withdraw from a show: deletes your registration, your case for that show and its reservations. No-op if not registered. */
export function leaveShow(userId: number, showId: number): void {
  tx(() => {
    const reg = getRegistration(userId, showId);
    if (reg) leavingCase((getDb().prepare("SELECT id FROM show_cards WHERE show_vendor_id = ?").all(reg.id) as { id: number }[]).map((r) => r.id), true);
    // A case that was taken down keeps its row, empty: leaving and registering again must not put it back up.
    if (reg?.removed_at) getDb().prepare("DELETE FROM show_cards WHERE show_vendor_id = ?").run(reg.id);
    else getDb().prepare("DELETE FROM show_vendors WHERE show_id = ? AND user_id = ?").run(showId, userId);
  });
  settleLoopsOf(userId);
}

/** My registration for a show, or null. */
export function getRegistration(userId: number, showId: number): ShowVendor | null {
  return (
    (getDb().prepare("SELECT * FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as ShowVendor | undefined) ?? null
  );
}

/** Every show I am registered for, soonest first. */
export function listMyShows(userId: number): MyShow[] {
  return getDb()
    .prepare(
      `SELECT s.*, sv.id AS show_vendor_id, sv.booth AS booth, sv.blurb AS blurb,
              (SELECT COUNT(*) FROM show_cards sc WHERE sc.show_vendor_id = sv.id) AS card_count
       FROM show_vendors sv JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id = ? AND s.removed_at = '' ORDER BY s.starts_on, s.id`,
    )
    .all(userId) as MyShow[];
}

/** Vendors at a show, by booth then name (public). */
export function listVendors(showId: number): VendorSummary[] {
  return kept<VendorSummary>(`${vendorSelect("sv.show_id = ?")} ORDER BY sv.booth COLLATE NOCASE, u.name COLLATE NOCASE`, showId);
}

export function getVendor(showVendorId: number): VendorSummary | null {
  return kept<VendorSummary>(vendorSelect("sv.id = ?"), showVendorId)[0] ?? null;
}

/** A vendor's public virtual display case for one show. Null when the registration does not exist. */
export function getVendorCase(showVendorId: number): { vendor: VendorSummary; show: Show; entries: CaseEntry[] } | null {
  const vendor = getVendor(showVendorId);
  if (!vendor) return null;
  const show = getDb().prepare("SELECT * FROM shows WHERE id = ?").get(vendor.show_id) as Show;
  return { vendor, show, entries: getCase(showVendorId) };
}

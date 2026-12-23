"use server";

import type { SlabHere } from "@/components/scan/ShowScan";
import { getShowBySlug, slabsAtShow } from "@/lib/data";

/** For a phone without a copy of the show. For anybody: what it returns is on the public card pages. */
export async function slabsAction(slug: string): Promise<SlabHere[]> {
  const show = getShowBySlug(String(slug));
  return show ? slabsAtShow(show.id).map(({ vendor_id: _who, ...s }) => { void _who; return s; }) : [];
}

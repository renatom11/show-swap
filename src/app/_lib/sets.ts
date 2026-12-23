// Fetching the card names of a set without slowing a page down. Server only.
import { after } from "next/server";
import { refreshSetLists } from "@/lib/data";

/** Look up set lists that are missing or old once the response has been sent. Safe on every page view. */
export function refreshSetListsLater(sets: readonly { key: string; total: number | null }[]): void {
  if (sets.length) after(() => refreshSetLists(sets));
}

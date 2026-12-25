import { isNoBooth } from "@/lib/floormap";

/** Beside the name of somebody who writes or asks for a hold: anybody can call themselves like a vendor, so where their table is comes from the show. */
export function senderTag(booth: string | null): string {
  return booth === null ? "visitor" : isNoBooth(booth) ? "vendor, no booth number" : `booth ${booth}`;
}

/** The id of where it says that somebody is blocked: what blocking them leads to, wherever on the page that then is. */
export const blockedAt = (id: number) => `blocked-${id}`;

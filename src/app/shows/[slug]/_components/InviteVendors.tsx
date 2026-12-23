import { headers } from "next/headers";
import { CopyList } from "@/app/sets/_components/CopyList";
import { formatDateRange } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import type { Show } from "@/lib/types";

/** For the organizer: the words to send a vendor, with the address that signs them up for this show. */
export async function InviteVendors({ show }: { show: Pick<Show, "name" | "slug" | "starts_on" | "ends_on"> }) {
  const origin = siteOrigin(await headers());
  if (!origin) return null;
  const text = `Do you have a table at ${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}? Post your cards on ShowSwap, so people can find them and your booth: ${origin}/my-shows/${show.slug}`;
  return <CopyList text={text} label="Copy the invitation" />;
}

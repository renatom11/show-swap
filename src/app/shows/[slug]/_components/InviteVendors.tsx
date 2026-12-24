import { headers } from "next/headers";
import { CopyList } from "@/app/sets/_components/CopyList";
import Link from "@/components/Link";
import { wantedHere } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { inviteText } from "@/lib/tables/words";
import type { Show } from "@/lib/types";

/** For the organizer: the words to send a vendor, with what people already looked for here and the address of the short way in. */
export async function InviteVendors({ show }: { show: Show }) {
  const origin = siteOrigin(await headers()), phase = showPhase(show);
  if (!origin || phase === "past") return null;
  const text = inviteText({ show: show.name, when: formatDateRange(show.starts_on, show.ends_on), most: wantedHere(show.organizer_id, show), phase, url: `${origin}/my-shows/${show.slug}/quick` });
  return (
    <>
      <p className="mb-4 border-l-4 border-line-strong pl-4 wrap-anywhere" data-invitation>{text}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <CopyList text={text} label="Copy the invitation" />
        <Link href={`/shows/${show.slug}/slips`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Print it as slips</Link>
      </div>
    </>
  );
}

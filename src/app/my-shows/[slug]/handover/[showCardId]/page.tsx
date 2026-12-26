import type { Metadata } from "next";
import { headers } from "next/headers";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { toId } from "@/app/cards/_lib/options";
import { cardGradeLine, cardSetName } from "@/components/format";
import { requireUser } from "@/lib/auth";
import { ValidationError, getCaseEntry, getShowBySlug } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import { handoverScreen, type HandoverScreen } from "../_desk";
import { HandoverDesk } from "./HandoverDesk";

type Props = { params: Promise<{ slug: string; showCardId: string }> };

export const metadata: Metadata = { title: "Hand it over" };

async function HandoverDeskPage({ params }: Props) {
  const { slug, showCardId } = await params;
  const user = await requireUser(`/my-shows/${slug}/handover/${showCardId}`);
  const show = getShowBySlug(slug);
  const entry = getCaseEntry(toId(showCardId) ?? 0);
  if (!show || !entry || entry.show_id !== show.id || entry.vendor_id !== user.id) notFound();
  const back = `/my-shows/${show.slug}`;
  let first: HandoverScreen;
  try {
    first = handoverScreen(user.id, entry.show_card_id, siteOrigin(await headers()));
  } catch (e) {
    // Not marked sold (any more): that is done on the case.
    if (e instanceof ValidationError) redirect(back);
    throw e;
  }
  const about = [cardSetName(entry), cardGradeLine(entry)].filter(Boolean).join(" · ");
  return (
    // Over the whole site, white in both themes: it is held up to somebody else's camera.
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white text-[#12211b] [color-scheme:light]">
      <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-2">
            <h1 className="type-title text-xl leading-tight wrap-anywhere">{entry.name}</h1>
            {about && <p className="text-sm text-[#4a5b52] wrap-anywhere">{about}</p>}
          </div>
          <Link href={back} className="-mr-2 flex min-h-12 shrink-0 items-center px-2 font-bold underline decoration-2 underline-offset-4">My case</Link>
        </div>
        <div className="flex flex-1 items-center py-2">
          <HandoverDesk first={first} showCardId={entry.show_card_id} codeHref={`${back}/handover/${entry.show_card_id}/code`} card={entry.name} back={back} />
        </div>
      </div>
    </div>
  );
}

export default withWordAlong(HandoverDeskPage);

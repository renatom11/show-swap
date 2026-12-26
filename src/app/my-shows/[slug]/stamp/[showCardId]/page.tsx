import type { Metadata } from "next";
import { headers } from "next/headers";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { toId } from "@/app/cards/_lib/options";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetName } from "@/components/format";
import { requireUser } from "@/lib/auth";
import { getCaseEntry, getShowBySlug, myTrailPieces, stampsClosed } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import { deskState } from "../_desk";
import { StampDesk } from "./StampDesk";

type Props = { params: Promise<{ slug: string; showCardId: string }> };

export const metadata: Metadata = { title: "Stamp code" };

async function StampDeskPage({ params }: Props) {
  const { slug, showCardId } = await params;
  const user = await requireUser(`/my-shows/${slug}/stamp/${showCardId}`);
  const show = getShowBySlug(slug);
  const entry = getCaseEntry(toId(showCardId) ?? 0);
  if (!show || !entry || entry.show_id !== show.id || entry.vendor_id !== user.id) notFound();
  const desk = `/my-shows/${show.slug}/stamp`;
  // Before the doors open, after they close, or not on the trail: the list says why.
  if (stampsClosed(entry, show)) redirect(desk);
  const others = myTrailPieces(user.id, show.id).filter((p) => p.location !== "off_site");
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
          <Link href={`/my-shows/${show.slug}`} className="-mr-2 flex min-h-12 shrink-0 items-center px-2 font-bold underline decoration-2 underline-offset-4">My case</Link>
        </div>
        <div className="flex flex-1 items-center py-2">
          <StampDesk key={entry.show_card_id} first={deskState(user.id, entry.show_card_id, siteOrigin(await headers()))} codeHref={`${desk}/${entry.show_card_id}/code`} card={entry.name} />
        </div>
        {others.length > 1 && (
          <nav aria-label="Your other cards on the trail" className="-mx-4 mt-3 overflow-x-auto border-t border-[#cbd4cc] px-4 pt-3">
            <ul className="mx-auto flex w-max gap-2">
              {others.map((p) => {
                const on = p.show_card_id === entry.show_card_id;
                return (
                  <li key={p.show_card_id}>
                    <Link href={`${desk}/${p.show_card_id}`} replace aria-current={on ? "page" : undefined} className={cx("flex w-20 flex-col items-center gap-1 rounded-lg border-2 p-1.5", on ? "border-[#12211b]" : "border-transparent hover:border-[#cbd4cc]")}>
                      <span className="w-11"><CardFace card={p} compact /></span>
                      <span className="w-full truncate text-center text-xs font-bold">{p.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}

export default withWordAlong(StampDeskPage);

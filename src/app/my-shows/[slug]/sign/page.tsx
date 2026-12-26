import type { Metadata } from "next";
import { headers } from "next/headers";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { noCards } from "@/lib/tables/none";
import { SignPage, signOptions } from "@/components/signs/Sign";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug } from "@/lib/data";
import { isNoBooth } from "@/lib/floormap";
import { formatDateRange, showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { one } from "../../../_lib/form";
import type { RouteProps } from "../../../cards/_lib/options";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Booth sign for ${show.name}` : "Show not found" };
}

async function BoothSignPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/sign`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id);
  if (!reg) redirect(`/my-shows/${show.slug}`);
  if (show.called_off && showPhase(show) !== "past") {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Booth sign for {show.name}</h1>
        <EmptyState title="This show is called off" action={<Button href={`/my-shows/${show.slug}`}>Back to my case</Button>}>There is no table to put a sign on. If the organizer puts the show back on, the sign is here again.</EmptyState>
      </div>
    );
  }
  const sp = await searchParams;
  const none = noCards(reg), guess = !none && one(sp.for) === "guess";
  const origin = siteOrigin(await headers());
  // The sign says "Booth" itself.
  const booth = isNoBooth(reg.booth) ? "" : reg.booth.replace(/^\s*(?:booth|table)\s*(?=\S)/i, "");
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{none ? "My table" : "My case"} at {show.name}</Link></p>
      <PageHeader className="no-print" title={guess ? "Sign for a covered slab" : "Booth sign"} subtitle={guess ? "Stand it beside the slab with the note. It stays the same when you cover another one." : none ? "Put it on your table. People scan it, read your line and can write to you." : "Put it on your table. People scan it and look through your whole case, including what is not on display."} />
      {!none && <p className="no-print -mt-3 mb-6"><Link href={`/my-shows/${show.slug}/${guess ? "guess" : "post"}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{guess ? "Your covered slabs" : "Post a picture of your case"}</Link></p>}
      <SignPage
        options={signOptions(one(sp.paper), one(sp.style))}
        here={`/my-shows/${show.slug}/sign${guess ? "?for=guess" : ""}`}
        content={origin ? {
          rail: `${show.name} · ${formatDateRange(show.starts_on, show.ends_on)}`,
          title: guess ? "What grade is it?" : user.name,
          booth,
          invite: guess ? "Look at the slab with the note on it. Scan, tap a grade, and see what the label says." : none ? "A question for us? Scan to read what we do here, and to write to us." : "Looking for a card? Scan to see everything here, including what’s behind the case.",
          url: `${origin}/shows/${show.slug}/${guess ? "guess" : "vendors"}/${reg.id}`,
        } : null}
      >
        {!booth && (
          <Notice>
            You have no booth number yet, so the sign leaves it out. <Link href={`/my-shows/${show.slug}`} className="underline underline-offset-4">Add it to your booth details</Link>, then print.
          </Notice>
        )}
      </SignPage>
    </div>
  );
}

export default withWordAlong(BoothSignPage);

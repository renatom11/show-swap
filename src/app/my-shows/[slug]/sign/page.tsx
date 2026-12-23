import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { SignPage, signOptions } from "@/components/signs/Sign";
import { Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug } from "@/lib/data";
import { isNoBooth } from "@/lib/floormap";
import { formatDateRange } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { one } from "../../../_lib/form";
import type { RouteProps } from "../../../cards/_lib/options";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Booth sign for ${show.name}` : "Show not found" };
}

export default async function BoothSignPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/sign`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id);
  if (!reg) redirect(`/my-shows/${show.slug}`);
  const sp = await searchParams;
  const origin = siteOrigin(await headers());
  // The sign says "Booth" itself.
  const booth = isNoBooth(reg.booth) ? "" : reg.booth.replace(/^\s*(?:booth|table)\s*(?=\S)/i, "");
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader className="no-print" title="Booth sign" subtitle="Put it on your table. People scan it and look through your whole case, including what is not on display." />
      <p className="no-print -mt-3 mb-6"><Link href={`/my-shows/${show.slug}/post`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Post a picture of your case</Link></p>
      <SignPage
        options={signOptions(one(sp.paper), one(sp.style))}
        here={`/my-shows/${show.slug}/sign`}
        content={origin ? {
          rail: `${show.name} · ${formatDateRange(show.starts_on, show.ends_on)}`,
          title: user.name,
          booth,
          invite: "Looking for a card? Scan to see everything here, including what’s behind the case.",
          url: `${origin}/shows/${show.slug}/vendors/${reg.id}`,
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

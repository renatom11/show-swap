// Cards that say no sport, for whoever saved them before the import asked. The same question as there.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "@/components/Link";
import { withWordAlong } from "@/components/word/with-word";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, sportGuesser, withoutSport } from "@/lib/data";
import { SayAll } from "./SayAll";

export const metadata: Metadata = { title: "What are these cards?" };

async function SportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, base = `/my-shows/${slug}`, user = await requireUser(`${base}/sport`), show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id);
  if (!reg) redirect(base);
  const guess = sportGuesser(user.id), lines = withoutSport(reg.id, user.id).map((c) => ({ key: String(c.id), label: [c.name, c.year, c.set_name].filter(Boolean).join(" "), sport: guess(c.name) }));
  return (
    <div className="page max-w-3xl!">
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>
      <PageHeader title="What are these cards?" subtitle="People who look at Baseball see only cards that say so." />
      <SayAll lines={lines} back={base} />
    </div>
  );
}

export default withWordAlong(SportPage);

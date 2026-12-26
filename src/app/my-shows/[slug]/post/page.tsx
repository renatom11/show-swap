import type { Metadata } from "next";
import { headers } from "next/headers";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { noCards } from "@/lib/tables/none";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, postDesk } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import type { RouteProps } from "../../../cards/_lib/options";
import { CasePictures } from "../CasePictures";
import { PostMaker } from "./PostMaker";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Post your case at ${show.name}` : "Show not found" };
}

async function PostPage({ params }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/post`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id);
  if (!reg || noCards(reg)) redirect(`/my-shows/${show.slug}`);
  const base = `/my-shows/${show.slug}`, phase = showPhase(show);
  const desk = postDesk(user.id, show.id);
  const nothing = phase === "past"
    ? { title: "This show is over", says: "Make the next picture when you have a case at your next show.", action: <Button href="/my-shows">My table</Button> }
    : show.called_off
      ? { title: "This show is called off", says: "A picture of your case would bring people to a show that does not take place. If the organizer puts it back on, it is here again.", action: <Button href={base}>Back to my case</Button> }
    : desk.closed
      ? { title: "Your case is closed", says: "It is not on the show’s pages, so a link to it would open nothing.", action: <Button href={base}>Back to my case</Button> }
      : desk.cards.length === 0
        ? { title: "No cards to show yet", says: "Add a few cards to your case. Cards on hold, in a lot or staying home are never in the picture.", action: <Button href={base}>Go to my case</Button> }
        : null;
  return (
    <div className="page">
      <p className="mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      {phase !== "past" && <CasePictures slug={show.slug} at="post" />}
      <PageHeader title="Post your case" subtitle="A picture for your feed or story, and a link that stays right after the show has started." />
      {nothing ? <EmptyState title={nothing.title} action={nothing.action}>{nothing.says}</EmptyState> : (
        <>
          {!desk.booth && <Notice className="mb-6">You have no booth number yet, so the picture leaves it out. <Link href={base} className="underline underline-offset-4">Add it to your booth details</Link> first if you know it.</Notice>}
          <PostMaker
            desk={desk} origin={siteOrigin(await headers()) ?? ""}
            show={{ id: show.id, name: show.name, slug: show.slug, place: [show.city, show.region].filter(Boolean).join(", "), from: show.starts_on, to: show.ends_on, live: phase === "live" }}
          />
        </>
      )}
    </div>
  );
}

export default withWordAlong(PostPage);

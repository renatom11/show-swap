import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import type { RouteProps } from "@/app/cards/_lib/options";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { StoryForm } from "@/components/trail/StoryForm";
import { Button, EmptyState, Notice, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, myTrailPieces, stampsClosed, storyPrompt, thanksLine, trailThanks } from "@/lib/data";
import { showPhase } from "@/lib/format";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `My cards just to see at ${show.name}` : "Show not found" };
}

/** A vendor's own exhibits: the stories, who came, and a way to each code. */
async function MyTrailPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/stamp`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);
  const pieces = myTrailPieces(user.id, show.id);
  const phase = showPhase(show);
  // From "You told someone about your Lugia" on the case page: that card's form is open, with a way to say no.
  const asked = storyPrompt(user.id, show.id)?.card_id;
  const open = (await searchParams).story;
  const thanks = phase === "past" ? thanksLine(trailThanks(user.id, show.id)) : null;
  return (
    <div className="page max-w-3xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader
        title="Your cards just to see"
        subtitle={phase === "past" ? "The cards you brought to show, not to sell."
          : <>Personal collection cards you bring are shown under <Link href={`/shows/${show.slug}/trail`} className="font-bold text-ink underline underline-offset-4">Cards just to see</Link>. {phase === "live" ? "When somebody comes to see one, show them its code and they get its stamp." : "Once the show opens, each one gets a stamp code to show the people who come to see it."}</>}
      />
      {thanks && <Notice tone="success" className="mb-5 text-lg">{thanks}</Notice>}
      {pieces.length === 0 ? (
        <EmptyState title="No personal collection cards in your case" action={<Button href={`/my-shows/${show.slug}/add`}>Add cards</Button>}>
          Bringing something you will never sell? Mark it as personal collection and put it in your case. People will come over just to see it.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {pieces.map((p) => {
            const closed = stampsClosed(p, show);
            const home = p.location === "off_site";
            return (
              <Panel as="li" key={p.show_card_id}>
                <div className="flex items-start gap-4">
                  <div className="felt w-20 shrink-0 rounded-lg p-2"><CardFace card={p} compact /></div>
                  <div className="min-w-0 flex-1">
                    <h2 className="type-title text-lg wrap-anywhere"><Link href={`/shows/${show.slug}/cards/${p.show_card_id}`} className="underline-offset-4 hover:underline">{p.name}</Link></h2>
                    <p className="text-sm text-muted wrap-anywhere">{[cardSetLine(p), cardGradeLine(p)].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1.5 font-bold">
                      {home ? (phase === "past" ? "Stayed at home" : "Staying at home, so nobody can see it here")
                        : p.seen.here > 0 ? `${plural(p.seen.here, "person", "people")} came to see it here${p.seen.total > p.seen.here ? `, ${p.seen.total.toLocaleString("en-US")} in all` : ""}`
                        : p.seen.total > 0 ? `${plural(p.seen.total, "person has", "people have")} seen it at your other shows`
                        : phase === "live" ? "Nobody has its stamp yet" : ""}
                    </p>
                    {p.story && <p className="mt-2 leading-snug wrap-anywhere">“{p.story}”</p>}
                  </div>
                </div>
                <div className="mt-4 space-y-3">
                  {!closed && <Button href={`/my-shows/${show.slug}/stamp/${p.show_card_id}`} block>Show its code</Button>}
                  <details id={`story-${p.id}`} open={open === String(p.id) || undefined} className="scroll-mt-24">
                    <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">{p.story ? "Change its story" : "Add its story"}</summary>
                    <div className="pt-2"><StoryForm cardId={p.id} name={p.name} story={p.story} canDecline={p.id === asked} /></div>
                  </details>
                </div>
              </Panel>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default withWordAlong(MyTrailPage);

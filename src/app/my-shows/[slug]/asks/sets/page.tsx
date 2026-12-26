import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { CardRow } from "@/components/CardTile";
import { Button, EmptyState, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_BUILDERS, cardsBuildersMiss, getRegistration, getShowBySlug, marketValues } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { ActionForm } from "../../../../cards/_components/ActionForm";
import type { RouteProps } from "../../../../cards/_lib/options";
import { answerAskAction } from "../actions";

export const metadata: Metadata = { title: "What set builders are missing" };

async function BuildersPage({ params }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/asks/sets`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);
  if (showPhase(show) === "past") redirect(`/my-shows/${show.slug}/asks`);
  const live = showPhase(show) === "live";
  const cards = cardsBuildersMiss(user.id, show.id);
  const values = marketValues(cards.map((c) => c.id));
  // What nobody can find yet comes first.
  const home = cards.filter((c) => c.location === null || c.location === "off_site");
  const there = cards.filter((c) => !home.includes(c));
  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}/asks`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">What people ask for</Link></p>
      <PageHeader title="What set builders are missing" subtitle={`Your cards that at least ${MIN_BUILDERS} people coming to ${show.name} still need for a set.`} />
      {!cards.length && <EmptyState title="Nothing right now" action={<Button href={`/my-shows/${show.slug}`}>Back to my case</Button>}>A card shows up here once {MIN_BUILDERS} different people coming to this show are missing it.</EmptyState>}
      {home.length > 0 && (
        <Panel padded={false} title="Not at your booth, as far as your case says" className="mb-6 overflow-hidden">
          <ul className="divide-y divide-line">
            {home.map((c) => (
              <li key={c.id}>
                <CardRow
                  card={c} value={values[c.id]} location={c.location ?? undefined}
                  actions={<ActionForm action={answerAskAction.bind(null, show.id, c.id)}><SubmitButton name="location" value="on_floor" size="sm" pendingLabel="Adding…">{c.location ? (live ? "It’s here now" : "I’ll bring it") : live ? "Add it to my case" : "Bring it"}<span className="sr-only">: {c.name}</span></SubmitButton></ActionForm>}
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {there.length > 0 && (
        <Panel padded={false} title="In your case" className="overflow-hidden">
          <ul className="divide-y divide-line">
            {there.map((c) => <li key={c.id}><CardRow card={c} value={values[c.id]} location={c.location ?? undefined} href={`/shows/${show.slug}/cards/${c.show_card_id}`} /></li>)}
          </ul>
        </Panel>
      )}
      <p className="mt-8 text-sm text-muted">Nobody can see who the builders are, or how many miss a card. Cards you keep as personal collection are left out.</p>
    </div>
  );
}

export default withWordAlong(BuildersPage);

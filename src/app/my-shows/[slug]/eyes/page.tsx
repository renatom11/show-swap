import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { RouteProps } from "@/app/cards/_lib/options";
import { cardEyesAction, caseEyesAction } from "@/app/eyes/actions";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { Button, EmptyState, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, vendorEyes } from "@/lib/data";
import { itemsText } from "@/lib/eyes/items";

export const metadata: Metadata = { title: "Second looks at your case", robots: { index: false } };

async function CaseEyesPage({ params }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/eyes`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const home = `/my-shows/${show.slug}`;
  if (!getRegistration(user.id, show.id)) redirect(home);
  const { all_off, requests, cards_off } = vendorEyes(user.id, show.id);
  return (
    <div className="page max-w-2xl!">
      <p className="mb-2"><Link href={home} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>My case at {show.name}</Link></p>
      <PageHeader title="A second pair of eyes" subtitle="People who can’t be here ask for a look at a card of yours. You can answer, or somebody passing your booth stops and looks." />
      {all_off && <Notice className="mb-6">Nobody can ask for a look at your cards at this show, and no visitor is sent to your slabs to compare.</Notice>}
      {requests.length === 0 ? !all_off && <EmptyState title="Nobody is asking right now">It shows on your case page when somebody does.</EmptyState> : (
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-surface p-4">
              <p className="type-title text-lg wrap-anywhere">{r.title}</p>
              <p className="mt-0.5 text-muted">{r.items.length ? `They ask about ${itemsText(r.items)}${r.has_question ? ", and have one question" : ""}.` : "They have one question."}</p>
              <p className="mt-1 text-sm font-bold empty:hidden">{r.mine ? "You answered." : r.answered ? "Somebody at the show looked at it." : r.taken ? "Somebody at the show is coming to look." : ""}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button href={`/eyes/${r.id}`} size="sm" variant={r.mine || r.answered ? "secondary" : "primary"}>{r.mine || r.answered ? "Read it" : "Answer"}<span className="sr-only">: {r.name}</span></Button>
                {r.open && r.show_card_id !== null && (
                  <ActionForm action={cardEyesAction.bind(null, r.show_card_id, false)}>
                    <SubmitButton variant="ghost" size="sm" pendingLabel="Saving…">Rather not, for this card<span className="sr-only">: {r.name}</span></SubmitButton>
                  </ActionForm>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {cards_off.length > 0 && (
        <section className="mt-8">
          <h2 className="type-title mb-2 text-xl">No looks at these</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {cards_off.map((c) => (
              <li key={c.show_card_id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0 font-bold wrap-anywhere">{c.title}</span>
                <ActionForm action={cardEyesAction.bind(null, c.show_card_id, true)} className="shrink-0"><SubmitButton variant="ghost" size="sm">Allow again<span className="sr-only">: {c.title}</span></SubmitButton></ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ActionForm action={caseEyesAction.bind(null, show.id, all_off)} className="mt-8 border-t border-line pt-4">
        <p className="mb-3 text-muted">{all_off ? "People can still message you and ask for a hold." : "Would you rather have no looks? Then nobody can ask, and ShowSwap sends no visitor to your table to hold their raw card next to one of your slabs. Whoever is waiting is told, and can still message you."}</p>
        <SubmitButton variant="secondary" pendingLabel="Saving…">{all_off ? "Allow looks at my cards" : "No looks at my cards at this show"}</SubmitButton>
      </ActionForm>
      <AutoRefresh everyMs={30_000} />
    </div>
  );
}

export default withWordAlong(CaseEyesPage);

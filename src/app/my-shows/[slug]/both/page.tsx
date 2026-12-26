import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { CardRow } from "@/components/CardTile";
import { SameDay } from "@/components/SameDay";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Panel } from "@/components/ui";
import { withWordAlong } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { getMyCard, getRegistration, getShowBySlug, undecided, undecidedAsk } from "@/lib/data";
import { undecidedSays } from "@/lib/same-day";
import { ActionForm } from "../../../cards/_components/ActionForm";
import type { RouteProps } from "../../../cards/_lib/options";
import { decideAction } from "./actions";

export const metadata: Metadata = { title: "In two cases on the same day" };
/** One by one, on one page. The rest comes once these are decided. */
const MOST = 40;

/** Cards the vendor said "Decide later" to: the same question again, for all of them or card by card. */
async function BothPage({ params }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/both`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);
  const open = undecided(user.id, show.id);
  return (
    <div className="page max-w-3xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="In two cases on the same day" subtitle={open.length ? "Until you decide, visitors read that a card is listed at both shows, and that they can ask you where it will be." : undefined} />
      {open.length === 0 && <EmptyState title="Nothing to decide" action={<Button href={`/my-shows/${show.slug}`}>Go to my case</Button>}>None of your cards is at two shows on the same day.</EmptyState>}
      <div className="space-y-6">
        {open.map((u) => {
          const all = undecidedAsk(user.id, show.id, u.show_id, u.cards);
          return all && (
            <Panel key={u.show_id} title={<span className="wrap-anywhere">{undecidedSays(u.cards.length, u)}</span>}>
              <ActionForm action={decideAction.bind(null, show.id, u.show_id, 0)}><SameDay ask={all} says={false} only={["here", "there"]} /></ActionForm>
              {u.cards.length > 1 && (
                <>
                  <h3 className="mt-5 font-bold">Or card by card</h3>
                  <ul className="mt-1 divide-y divide-line">
                    {u.cards.slice(0, MOST).map((id) => {
                      const card = getMyCard(user.id, id), ask = undecidedAsk(user.id, show.id, u.show_id, [id]);
                      return card && ask && (
                        <li key={id} className="py-3" data-both={id}>
                          <CardRow card={card} />
                          <ActionForm action={decideAction.bind(null, show.id, u.show_id, id)}><SameDay ask={ask} says={false} only={["here", "there"]} /></ActionForm>
                        </li>
                      );
                    })}
                  </ul>
                  {u.cards.length > MOST && <p className="mt-2 text-muted">And {plural(u.cards.length - MOST, "more card")}, once these are decided.</p>}
                </>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

export default withWordAlong(BothPage);

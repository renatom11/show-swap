import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { one } from "@/app/_lib/form";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { RouteProps } from "@/app/cards/_lib/options";
import { quietAction } from "@/app/shows/[slug]/vendors/[showVendorId]/table/actions";
import { cx } from "@/components/cx";
import { SharedList } from "@/components/table/SharedList";
import { TableWatch } from "@/components/table/TableWatch";
import { Button, EmptyState, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { PullList } from "../boxes/PullList";
import { SentOver } from "../who/SentOver";
import { getRegistration, getShowBySlug, helpNews, myBoxes, mySent, pullAt, quietAt, sentToMe, tableNews, tablesAt } from "@/lib/data";
import { showPhase } from "@/lib/format";

export const metadata: Metadata = { title: "At your table", robots: { index: false } };

async function AtYourTablePage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/table`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const home = `/my-shows/${show.slug}`;
  if (!getRegistration(user.id, show.id) || showPhase(show) === "past") redirect(home);
  const tables = tablesAt(user.id, show.id);
  // One person's list at a time: the phone may be turned round to somebody. A newcomer does not take the screen over.
  const wanted = Number(one((await searchParams).with));
  const open = tables.find((t) => t.id === wanted) ?? tables[0];
  const sent = sentToMe(user.id, show);
  const pull = open ? pullAt(user.id, show.id, open.case_cards.flatMap((c) => (c.show_card_id !== null && c.state !== "gone" && c.state !== "done" ? c.show_card_id : []))) : null;
  const quiet = quietAt(user.id, show.id);
  return (
    <div className="page max-w-4xl!">
      <TableWatch href={`/shows/${show.slug}/live?of=table`} version={tableNews(tables, sent) + helpNews(user.id, show.id)} />
      <p className="mb-2 text-sm"><Link href={home} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <h1 className="type-display mb-4 text-heading wrap-break-word md:text-4xl">{open && tables.length === 1 ? `You and ${open.other_name}` : "At your table"}</h1>
      {tables.length > 1 && (
        <nav aria-label="People at your table" className="mb-4 flex flex-wrap gap-2">
          {tables.map((t) => (
            <Link key={t.id} href={`${home}/table?with=${t.id}`} replace scroll={false} prefetch={false} aria-current={t.id === open.id ? "page" : undefined}
              className={cx("inline-flex min-h-11 items-center rounded-lg border-2 px-4 font-bold wrap-anywhere", t.id === open.id ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>
              {t.other_name}
            </Link>
          ))}
        </nav>
      )}
      {open ? <SharedList key={open.id} table={open} /> : (
        <EmptyState title="Nobody is showing you a list right now" action={<Button href={`${home}/sign`} variant="secondary">Print your booth sign</Button>}>
          When somebody scans your booth sign, ShowSwap works out which cards the two of you should talk about. If they tap “Show them”, the list appears here by itself.
        </EmptyState>
      )}
      {/* Folded: the phone may be turned round to the visitor, and where cards lie is for the vendor. */}
      {pull && (
        <details className="mt-6 border-t border-line pt-2" data-pull-fold>
          <summary className="flex min-h-11 items-center font-bold">Where they are in your boxes</summary>
          <PullList key={open.id} pull={pull} plan={{ ...myBoxes(user.id), who: user.id }} slug={show.slug} className="mt-2" />
        </details>
      )}
      <SentOver sent={sent} mine={mySent(user.id, show)} showId={show.id} timezone={show.timezone} />
      <details className="mt-8 border-t border-line pt-2">
        <summary className="flex min-h-11 items-center font-bold">What visitors learn about you</summary>
        <p className="mt-1 mb-3 max-w-2xl text-muted">
          {quiet ? "Visitors are not told which of their cards you are looking for. They still see what in your case matches their own lists."
            : "A visitor who owns a card on your want list, or one missing from a set you build, is told to pull it out of the bag. They see that you are looking for that card, never your lists."}
        </p>
        <ActionForm action={quietAction.bind(null, show.id, !quiet)}>
          <SubmitButton variant="secondary" pendingLabel="Saving…">{quiet ? "Tell visitors when they have a card I want" : "Don’t tell visitors at this show"}</SubmitButton>
        </ActionForm>
        <p className="mt-3"><Link href={`${home}/eyes`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Who may ask for a look at my cards</Link></p>
      </details>
    </div>
  );
}

export default withWordAlong(AtYourTablePage);

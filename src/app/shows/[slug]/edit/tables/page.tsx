import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { one } from "@/app/_lib/form";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import { Badge, Button, EmptyState, Input, PageHeader, Panel, SubmitButton, Textarea } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { backWords } from "@/lib/away";
import { NO_CARDS_LINE } from "@/lib/tables/none";
import { MAX_NOTE, MAX_NOTES, getShowBySlug, listVendors, organizerDesk, tablesOff, type OrganizerTable } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { PaperList } from "./PaperList";
import { fixBoothAction, freeTableAction, notHereAction, noteAction, offShowAction } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `The tables of ${show.name}` : "Show not found" };
}

export default async function TablesPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/edit/tables`), phase = showPhase(show);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">The tables of {show.name}</h1>
        <EmptyState title="Only the organizer can see this" action={<Button href={base}>Back to the show</Button>}>It is for whoever runs the show.</EmptyState>
      </div>
    );
  }
  if (phase === "past") {
    const order = new Intl.Collator("en", { numeric: true }).compare, were = listVendors(show.id).sort((a, b) => order(a.booth, b.booth));
    return (
      <div className="page-narrow">
        <p className="mb-1 text-sm"><Link href={base} className={LINK}>{show.name}</Link></p>
        <PageHeader title="Your tables" subtitle="This show is over. There is nothing left to put right at its tables." />
        <PaperList show={show} live={false} past />
        {were.length > 0 && (
          <Panel title={`${plural(were.length, "table")} on ShowSwap`}>
            <ul className="divide-y divide-line">{were.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-x-3 py-2"><BoothTag booth={v.booth} /><Link href={`${base}/vendors/${v.id}`} className="inline-flex min-h-11 min-w-0 items-center font-bold wrap-anywhere underline-offset-4 hover:underline">{v.name}</Link></li>)}</ul>
          </Panel>
        )}
      </div>
    );
  }
  const desk = organizerDesk(user.id, show.id), off = tablesOff(user.id, show.id), live = phase === "live", open = Number(one((await searchParams).table)) || 0;
  const tables = open ? [...desk.tables].sort((a, b) => Number(b.id === open) - Number(a.id === open)) : desk.tables;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={base} className={LINK}>{show.name}</Link></p>
      <PageHeader title="Your tables" subtitle="Put a wrong booth number right, or say that nobody came. The vendor is told what you changed, and can put it back." />

      <PaperList show={show} live={live} />
      <p className="mb-4"><Link href={`${base}/slips?what=hall`} className={LINK}>Print the plan, and who is where</Link></p>
      {desk.tables.length === 0 ? <EmptyState title="No vendor has signed up yet" action={show.called_off ? <Button href={base}>Back to the show</Button> : <Button href={`${base}#invite`}>Invite vendors</Button>}>{show.called_off ? "This show is called off, so nobody can join it now." : "Their tables show here once they do."}</EmptyState> : (
        <Panel title={plural(desk.tables.length, "table")}>
          <ul className="divide-y divide-line">{tables.map((t) => <Table key={t.id} t={t} base={base} live={live} open={t.id === open} />)}</ul>
        </Panel>
      )}

      {off.length > 0 && (
        <Panel title="Taken off your show" className="mt-6">
          <p className="mb-3 text-muted">Visitors do not see these tables. Everything in them is still there for the vendor, who cannot join again until you let them back. Nobody else can join with that name or number until you free it.</p>
          <ul className="divide-y divide-line">
            {off.map((t) => (
              <li key={`${t.id}:${t.stop}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <p className="min-w-0 wrap-anywhere"><b>{t.name}</b>{t.booth && `, booth ${t.booth}`} <span className="block text-sm text-muted">Since {formatDateRange(t.day, t.day)}</span></p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {t.id > 0 && <ActionForm action={offShowAction.bind(null, t.id, true)}><SubmitButton variant="secondary" pendingLabel="One moment…">Let them back<span className="sr-only">: {t.name}</span></SubmitButton></ActionForm>}
                  {t.stop > 0 ? (
                    <ActionForm action={freeTableAction.bind(null, show.id, t.stop)}><SubmitButton variant="ghost" pendingLabel="One moment…">{t.booth ? "Free the name and number" : "Free the name"}<span className="sr-only">: {t.name}</span></SubmitButton></ActionForm>
                  ) : <p className="text-sm text-muted">{t.booth ? "Name and number are free" : "The name is free"}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {desk.reports.length > 0 && (
        <Panel title={<span id="complaints">Complaints passed on to you</span>} className="mt-6">
          <p className="mb-3 text-muted">Whoever wrote these wanted you to know too. The people who run ShowSwap have them as well and decide what stays on the site.</p>
          <ul className="space-y-3">
            {desk.reports.map((r) => <li key={r.id} className="border-t border-line pt-3 wrap-anywhere"><b>{r.what}</b><span className="block">{r.words ? `“${r.words}”` : "They wrote nothing with it."}</span></li>)}
          </ul>
        </Panel>
      )}

      {desk.tables.some((t) => !t.mine) && (
        <Panel title="A word to all vendors" className="mt-6">
          <p className="mb-3 text-muted">It goes to the alerts of every vendor here. No phone rings: they read it when they open ShowSwap. For something urgent, walk over or call them. {MAX_NOTES} a day at most.</p>
          {desk.left > 0 ? (
            <ActionForm action={noteAction.bind(null, show.id)} className="space-y-3">
              <Textarea name="note" label="Your note" rows={2} maxLength={MAX_NOTE} placeholder="Doors open at 9 tomorrow. Load in from the back." />
              <SubmitButton variant="secondary" pendingLabel="Sending…">Send to all vendors</SubmitButton>
            </ActionForm>
          ) : <p className="font-bold">You have sent {MAX_NOTES} today. The next one can go out tomorrow.</p>}
          {desk.notes.length > 0 && <ul className="mt-4 space-y-1">{desk.notes.map((n) => <li key={n.at} className="wrap-anywhere text-muted">Sent: “{n.text}”</li>)}</ul>}
        </Panel>
      )}
    </div>
  );
}

function Table({ t, base, live, open }: { t: OrganizerTable; base: string; live: boolean; open: boolean }) {
  return (
    <li className="py-3" id={`table-${t.id}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <BoothTag booth={t.booth} />
        <Link href={`${base}/vendors/${t.id}`} className="min-w-0 font-bold wrap-anywhere underline-offset-4 hover:underline">{t.name}</Link>
        {t.away && <Badge tone="reserved" className="whitespace-normal!">{backWords(t.about)}</Badge>}
        {t.off_map && <span className="text-sm font-bold text-reserved-fg">Not on your map</span>}
      </div>
      {t.line !== undefined && <p className="mt-1 leading-snug wrap-anywhere">{NO_CARDS_LINE}.{t.line && ` They write: “${t.line}”`}</p>}
      {t.apart.map((a) => <p key={a} className="mt-1.5 rounded-lg bg-reserved-bg px-3 py-2 font-semibold text-reserved-fg wrap-anywhere">{a} Settle it at the table.</p>)}
      {t.number && <ActionForm action={fixBoothAction.bind(null, t.id, t.booth)} className="mt-1.5"><input type="hidden" name="booth" value={t.booth} /><SubmitButton variant="secondary" pendingLabel="One moment…">{t.booth} is right<span className="sr-only">: {t.name}</span></SubmitButton></ActionForm>}
      {t.lost && <p className="mt-1.5 rounded-lg bg-reserved-bg px-3 py-2 font-semibold text-reserved-fg wrap-anywhere">{t.lost}</p>}
      {t.mine ? <p className="mt-1 text-sm text-muted">Your own table</p> : (
        <details open={open}>
          <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">Change<span className="sr-only"> {t.name}</span></summary>
          <ActionForm action={fixBoothAction.bind(null, t.id, t.booth)} className="flex flex-wrap items-end gap-3 pb-3">
            <Input label="Booth number" name="booth" defaultValue={t.booth} maxLength={20} required autoComplete="off" autoCapitalize="characters" className="max-w-40" />
            <SubmitButton variant="secondary" pendingLabel="Changing…">Change the number</SubmitButton>
          </ActionForm>
          {live && t.away !== "break" && (
            <ActionForm action={notHereAction.bind(null, t.id, t.away === "today")} className="pb-2">
              {!t.away && <p className="mb-2 text-sm text-muted">Nobody at this table? Visitors then read “Not at the table today”, and walks leave it out. Its cards and holds stay. It ends when the vendor says they are here.</p>}
              <SubmitButton variant="secondary" pendingLabel="One moment…">{t.away ? "They are here after all" : "Not here today"}</SubmitButton>
            </ActionForm>
          )}
          <details className="pb-2">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">Take off this show<span className="sr-only">: {t.name}</span></summary>
            <ActionForm action={offShowAction.bind(null, t.id, false)} className="rounded-lg border border-line p-3">
              <p className="mb-3 wrap-anywhere">{t.name}’s table and cards go off every page of this show, and people waiting in its line lose their number. {t.name} reads that you did it. Their cards, holds and messages stay with them. They cannot join again until you let them back, and nobody else can use this name or number until you free it. You can do both here.</p>
              <SubmitButton variant="danger" pendingLabel="One moment…">Take {t.name} off this show</SubmitButton>
            </ActionForm>
          </details>
        </details>
      )}
    </li>
  );
}

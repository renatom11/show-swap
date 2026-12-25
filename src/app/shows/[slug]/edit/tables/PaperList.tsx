import { headers } from "next/headers";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Panel, SubmitButton, Textarea } from "@/components/ui";
import { PAPER_KEPT_DAYS, paperOf, wantedHere, type OffTable, type Paper } from "@/lib/data";
import { formatDateRange } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { inviteRest } from "@/lib/tables/words";
import type { Show } from "@/lib/types";
import { dropPaperAction, lastPaperAction, paperAction } from "./actions";
import { lineOf, sameName, shopOn, twiceOn } from "@/lib/paper-list";
import { PaperLines, type Listed } from "./PaperLines";

const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";

/** The organizer's own list next to who has signed up. One folded line until there is one. Only on the page of whoever runs the show. */
export async function PaperList({ show, live, past = false, off = [] }: { show: Show; live: boolean; past?: boolean; off?: readonly OffTable[] }) {
  const p = paperOf(show.organizer_id, show.id), base = `/shows/${show.slug}`;
  if (!p.total) {
    return past ? null : p.offer ? (
      <Panel title="Your own list" className="mb-6">
        <p className="wrap-anywhere">Start with your list of last time? It has {plural(p.offer, "line")}, from {p.from}. Only you see it.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <ActionForm action={lastPaperAction.bind(null, show.id, true)}><SubmitButton pendingLabel="Saving…">Use last time’s list</SubmitButton></ActionForm>
          <ActionForm action={lastPaperAction.bind(null, show.id, false)}><SubmitButton variant="secondary" pendingLabel="One moment…">No thanks</SubmitButton></ActionForm>
        </div>
        <details>
          <summary className={FOLD}>Look at it and change it first</summary>
          <Write show={show} p={p} />
        </details>
      </Panel>
    ) : (
      <details className="mb-4">
        <summary className={FOLD}>Compare with your own list</summary>
        <Panel><Write show={show} p={p} /></Panel>
      </details>
    );
  }
  const seen = new Map<string, number>(), lines = ([
    ...p.missing.map((l) => ({ ...l, group: "missing" as const })), ...p.nameless.map((booth) => ({ booth, name: "", on: null, by: "" as const, sameBooth: false, group: "nameless" as const })),
    ...p.off.map((l) => ({ ...l, group: "off" as const })), ...p.bare.map((l) => ({ ...l, group: "bare" as const })), ...p.ready.map((l) => ({ ...l, group: "ready" as const })),
  ]).map((l): Listed => { const same = `${l.booth}\t${l.name}`, n = (seen.get(same) ?? 0) + 1; seen.set(same, n); return { ...l, key: `${same}\t${n}` }; });
  twiceOn(lines).forEach((others, i) => { if (others.length) lines[i].also = others.map((k) => `${lineOf(lines[k])} (${lines[k].booth})`).join(" and "); });
  const origin = past || show.called_off || !p.missing.length ? null : siteOrigin(await headers()), phase = live ? "live" : "upcoming";
  const invite = origin ? { url: `${origin}/my-shows/${show.slug}/quick`, rest: inviteRest({ show: show.name, when: formatDateRange(show.starts_on, show.ends_on), most: wantedHere(show.organizer_id, show), phase }) } : null;
  return (
    <Panel title="Your own list" className="mb-6">
      <PaperLines showId={show.id} base={base} lines={lines} extra={p.extra} off={off.filter((t) => t.id > 0 && !p.off.some((l) => sameName(shopOn(l), t.name) || sameName(l.name, t.name) || !l.name && l.booth === t.booth)).map(({ id, name, booth }) => ({ id, name, booth }))} open={!live && !past} past={past} invite={invite} />
      <details className="border-t border-line">
        <summary className={FOLD}>Change or delete this list</summary>
        {!past && <Write show={show} p={p} />}
        <ActionForm action={dropPaperAction.bind(null, show.id)} className="mt-6 pb-2">
          <p className="mb-2 text-sm text-muted">Deleting removes the list for good. Nobody’s table changes.</p>
          <SubmitButton variant="danger" pendingLabel="Deleting…">Delete this list</SubmitButton>
        </ActionForm>
      </details>
    </Panel>
  );
}

function Write({ show, p }: { show: Show; p: Paper }) {
  return (
    <ActionForm action={paperAction.bind(null, show.id)} className="space-y-3">
      {p.from && <p>These are the lines of your list for {p.from}. They count here once you save them.</p>}
      <Textarea key={p.text} name="list" label="Booth and name, one table on each line" rows={8} defaultValue={p.text} placeholder={"17 Dot’s Cards\n18, 19 Motor City Slabs"} autoComplete="off" spellCheck={false} required />
      <p className="text-sm text-muted">
        Paste it from a note or a spreadsheet. You then read who has joined and who has not. Only you see the list. Phone numbers and emails are left out. It is deleted {PAPER_KEPT_DAYS} days after the show.
      </p>
      <SubmitButton variant="secondary" pendingLabel="Saving…">Save the list</SubmitButton>
    </ActionForm>
  );
}

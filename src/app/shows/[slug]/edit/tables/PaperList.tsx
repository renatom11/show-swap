import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Panel, SubmitButton, Textarea } from "@/components/ui";
import { PAPER_KEPT_DAYS, paperOf, type Paper } from "@/lib/data";
import { sameName, type Compared } from "@/lib/paper-list";
import type { Show } from "@/lib/types";
import { dropPaperAction, lastPaperAction, paperAction } from "./actions";

const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";

/** The organizer's own list next to who has signed up. One folded line until there is one. Only on the page of whoever runs the show. */
export function PaperList({ show, live, past = false }: { show: Show; live: boolean; past?: boolean }) {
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
  return (
    <Panel title="Your own list" className="mb-6">
      <p className="mb-3 text-muted">Only you see this. {plural(p.total, "line")}.</p>
      <Group title="Not joined" lines={p.missing} base={base} open={!live && !past}>
        {!past && !show.called_off && <p><Link href={`${base}#invite`} className={LINK}>The message with the link to send them</Link></p>}
      </Group>
      {p.nameless.length > 0 && (
        <details className="border-t border-line">
          <summary className={FOLD}>{plural(p.nameless.length, "table")} without a name</summary>
          <p className="pb-3 wrap-anywhere">On your list with only a number: {p.nameless.join(", ")}.</p>
        </details>
      )}
      {p.off.length > 0 && <Group title="Taken off your show" lines={p.off} base={base} />}
      <Group title="Joined, without cards" lines={p.bare} base={base} fix={!past} />
      <Group title="Joined, with cards" lines={p.ready} base={base} fix={!past} />
      {p.extra.length > 0 && (
        <details className="border-t border-line">
          <summary className={FOLD}>Joined, but not on your list: {p.extra.length}</summary>
          <p className="pb-3 wrap-anywhere">{p.extra.map((v) => (v.booth ? `${v.name} (${v.booth})` : v.name)).join(", ")}</p>
        </details>
      )}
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
      <Textarea key={p.text} name="list" label="Booth and name, one table on each line" rows={8} defaultValue={p.text} placeholder={"17 Dot’s Cards\n18 Motor City Slabs"} autoComplete="off" spellCheck={false} required />
      <p className="text-sm text-muted">
        Paste it from a note or a spreadsheet. You then read who has joined and who has not. Only you see the list. Phone numbers and emails are left out. It is deleted {PAPER_KEPT_DAYS} days after the show.
      </p>
      <SubmitButton variant="secondary" pendingLabel="Saving…">Save the list</SubmitButton>
    </ActionForm>
  );
}

function Group({ title, lines, base, open = false, fix = false, children }: { title: string; lines: readonly Compared[]; base: string; open?: boolean; fix?: boolean; children?: React.ReactNode }) {
  if (!lines.length) return <p className="flex min-h-11 items-center border-t border-line font-bold">{title}: 0</p>;
  return (
    <details open={open} className="border-t border-line">
      <summary className={FOLD}>{title}: {lines.length}</summary>
      <ul className="divide-y divide-line">
        {lines.map((l, i) => (
          <li key={i} className="py-2 wrap-anywhere">
            <span className="font-bold">{l.booth || "No number"}</span> {l.name}
            {l.on && <Note l={l} on={l.on} base={base} fix={fix} />}
          </li>
        ))}
      </ul>
      {children}
    </details>
  );
}
/** Where the list and ShowSwap do not say the same. */
function Note({ l, on, base, fix }: { l: Compared; on: NonNullable<Compared["on"]>; base: string; fix: boolean }) {
  if (l.by === "booth") return <span className="block text-sm">{l.name ? `Booth ${on.booth} is ${on.name} on ShowSwap. The same vendor?` : `${on.name} on ShowSwap`}</span>;
  const other = l.booth && !l.sameBooth;
  return (
    <>
      {!sameName(l.name, on.name) && <span className="block text-sm text-muted">{on.name} on ShowSwap</span>}
      {other && <span className="block text-sm font-semibold text-reserved-fg">{on.booth ? `They typed booth ${on.booth}.` : "They typed no booth number."}</span>}
      {other && fix && <Link href={`${base}/edit/tables?table=${on.id}#table-${on.id}`} className={LINK}>Put the number right<span className="sr-only"> of {on.name}</span></Link>}
    </>
  );
}

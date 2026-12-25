"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CopyList } from "@/app/sets/_components/CopyList";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { Input, SubmitButton } from "@/components/ui";
import { finds, inviteTo, isThatYou, sameName, shopOn, shortBooth, type Compared, type Extra } from "@/lib/paper-list";
import { SendInvite } from "../../_components/SendInvite";
import { lineAction } from "./actions";

const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";
/** In the order they stand in. */
const GROUPS = { missing: "Not joined", nameless: "Without a name", off: "Taken off your show", bare: "Joined, without cards", ready: "Joined, with cards" };

export type Listed = Compared & { /** Two lines can say the same. */ key: string; group: keyof typeof GROUPS };
interface About { showId: number; base: string; past: boolean; /** Null: nobody can join now. */ invite: { url: string; rest: string } | null }

/** The organizer's lines, with one field above them. A line opens to be changed by itself. Only on the page of whoever runs the show. */
export function PaperLines({ lines, extra, open, ...about }: About & { lines: readonly Listed[]; extra: readonly Extra[]; /** The ones to go after, before the show. */ open: boolean }) {
  const [typed, setTyped] = useState(""), q = typed.trim(), found = q ? lines.filter((l) => finds(l, q)) : lines, joined = lines.filter((l) => l.on).length, missing = lines.filter((l) => l.group === "missing");
  const { invite } = about;
  return (
    <>
      <p className="mb-3">
        <span className="text-muted">Only you see this. </span>
        {plural(lines.length, "line")}: {joined} joined, {missing.length} not joined{extra.length > 0 && `. ${extra.length} on ShowSwap ${extra.length === 1 ? "is" : "are"} not on your list`}.
      </p>
      <Input label="Find a line" type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, booth, or not paid" autoComplete="off" spellCheck={false} />
      <p id="paper-count" role="status" className="my-2 font-bold">{q && (found.length ? plural(found.length, "line") : "No line has that")}</p>
      {q ? <ul className="divide-y divide-line border-t border-line">{found.map((l) => <Line key={l.key} l={l} {...about} say />)}</ul> : (
        <>
          {extra.length > 0 && (
            <details open={extra.some((v) => v.at || v.like.length)} className="border-t border-line">
              <summary className={FOLD}>Not on your list: {extra.length}</summary>
              <ul className="divide-y divide-line">{extra.map((v) => <Stranger key={v.id} v={v} {...about} />)}</ul>
            </details>
          )}
          {(Object.keys(GROUPS) as Listed["group"][]).map((g) => {
            const own = lines.filter((l) => l.group === g);
            if (!own.length) return g === "nameless" || g === "off" ? null : <p key={g} className="flex min-h-11 items-center border-t border-line font-bold">{GROUPS[g]}: 0</p>;
            return (
              <details key={g} open={g === "missing" && open} className="border-t border-line">
                <summary className={FOLD}>{GROUPS[g]}: {own.length}</summary>
                {g === "missing" && invite && (
                  <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <CopyList label="Copy all" variant="secondary" text={["Booth\tName\tLink", ...missing.map((l) => [l.booth, shopOn(l), inviteTo(invite.url, l)].join("\t"))].join("\n")} />
                    <p className="min-w-0 flex-1 basis-48 text-sm text-muted">Booth, name and link of each, for your own mailing. No contact names and none of your notes. For one message, tap a line.</p>
                  </div>
                )}
                <ul className="divide-y divide-line">{own.map((l) => <Line key={l.key} l={l} {...about} />)}</ul>
              </details>
            );
          })}
        </>
      )}
    </>
  );
}

function Line({ l, say, showId, base, past, invite }: About & { l: Listed; /** Which group it is of, where no heading says it. */ say?: boolean }) {
  // Three hundred closed lines hold no forms.
  const [open, setOpen] = useState(false), act = lineAction.bind(null, showId, l.booth, l.name), on = l.on;
  const other = on && l.booth && !l.sameBooth, ask = isThatYou(shortBooth(l.booth), shopOn(l));
  return (
    <li>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 py-2">
          <span className="min-w-0 flex-1 wrap-anywhere"><b>{l.booth || "No number"}</b> {l.name}</span>
          <span aria-hidden="true" className="text-sm underline underline-offset-4">{open ? "Close" : "Open"}</span>
          {say && <span className="w-full text-sm text-muted">{GROUPS[l.group]}</span>}
        </summary>
        {open && (
          <div className="space-y-3 pb-4">
            {l.group === "missing" && invite && ask && (
              <div>
                <p className="mb-2 border-l-4 border-line-strong pl-3 wrap-anywhere">{ask} {invite.rest} {inviteTo(invite.url, l)}</p>
                <div className="flex flex-wrap gap-3"><SendInvite text={`${ask} ${invite.rest} ${inviteTo(invite.url, l)}`} /></div>
              </div>
            )}
            <ActionForm action={act} className="space-y-3">
              <Input label="Booth, or several" name="booth" defaultValue={l.booth} maxLength={100} autoComplete="off" autoCapitalize="characters" className="max-w-52" />
              <Input label="Name, then your own notes" name="name" defaultValue={l.name} maxLength={200} autoComplete="off" />
              <div className="flex flex-wrap gap-3">
                <SubmitButton variant="secondary" name="op" value="save" pendingLabel="Saving…">Save this line</SubmitButton>
                <SubmitButton variant="danger" name="op" value="remove" pendingLabel="Removing…">Remove this line</SubmitButton>
              </div>
            </ActionForm>
          </div>
        )}
      </details>
      {on && (
        <div className="-mt-1 pb-2 text-sm wrap-anywhere">
          {(l.by === "said" || !sameName(l.name, on.name) && !sameName(shopOn(l), on.name)) && <p className="text-muted">{l.used ? `${on.name} joined with your invitation` : l.by === "said" ? `You said this is ${on.name}` : `${on.name} on ShowSwap`}</p>}
          {other && <p className="font-semibold text-reserved-fg">{on.moved ? `You moved them to booth ${on.booth}.` : on.booth ? `They typed booth ${on.booth}.` : "They typed no booth number."}</p>}
          {other && !on.moved && !past && <Link href={`${base}/edit/tables?table=${on.id}#table-${on.id}`} className={LINK}>Put the number right<span className="sr-only"> of {on.name}</span></Link>}
          {l.by === "said" && !past && <ActionForm action={act}><SubmitButton variant="ghost" name="op" value="is 0" pendingLabel="One moment…">Not the same vendor</SubmitButton></ActionForm>}
        </div>
      )}
    </li>
  );
}

/** Signed up, and on no line for sure. Whose number it is, and which line it could be, is the organizer's to say. */
function Stranger({ v, showId, base, past }: About & { v: Extra }) {
  const at = v.at && !v.like.some((l) => l === v.at) ? v.at : null, which = v.like.length > 0 ? v.like : at ? [at] : [];
  const whose = at && (shopOn(at) || "somebody else");
  return (
    <li className="py-2 wrap-anywhere">
      {at ? <p>{v.moved ? <>You moved <b>{v.name}</b> to {v.booth}</> : <><b>{v.name}</b> typed {v.booth}</>}, which is {whose} on your list.</p>
        : <p><b>{v.name}</b>{v.booth && ` (${v.booth})`}{which.length > 0 && ". Which of these is it?"}</p>}
      {!past && which.map((l) => (
        <ActionForm key={`${l.booth} ${l.name}`} action={lineAction.bind(null, showId, l.booth, l.name)} className="mt-2">
          <SubmitButton variant="secondary" name="op" value={`is ${v.id}`} pendingLabel="One moment…" className="h-auto whitespace-normal py-2 text-left">{at && which.length === 1 && l === at ? "It is the same vendor" : `It is ${[l.booth, l.name].filter(Boolean).join(" ")}`}<span className="sr-only">: {v.name}</span></SubmitButton>
        </ActionForm>
      ))}
      {!past && at && <Link href={`${base}/edit/tables?table=${v.id}#table-${v.id}`} className={LINK}>Somebody else: change the number<span className="sr-only"> of {v.name}</span></Link>}
    </li>
  );
}

"use client";

import { createContext, use, useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CopyList } from "@/app/sets/_components/CopyList";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { Input, Notice, SubmitButton } from "@/components/ui";
import { asksWho, finds, inviteTo, lineOf, isThatYou, sameName, shopOn, shortBooth, type Compared, type Extra, type PaperLine } from "@/lib/paper-list";
import type { FormState } from "@/app/cards/_lib/options";
import { SendInvite } from "../../_components/SendInvite";
import { addLineAction, lineAction, offShowAction } from "./actions";
import { TakeOff } from "./TakeOff";

const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";
/** In the order they stand in. */
const GROUPS = { missing: "Not joined", nameless: "Without a name", off: "Taken off your show", bare: "Joined, without cards", ready: "Joined, with cards" };

export type Listed = Compared & { /** Two lines can say the same. */ key: string; group: keyof typeof GROUPS; /** Who else is at that booth on the list. */ also?: string };
/** What the last tap did stands above the list: the line it was tapped on may be somewhere else by now, or gone. */
interface Said { text: string; /** Taken off the list, and the tap that puts it back. */ gone?: { line: Compared; op: string }; /** The line that has a new invitation: it stands right there. */ fresh?: PaperLine & Partial<Compared>; /** Taken off the show from here. */ off?: OffHere }
const Tell = createContext<(s: Said | null) => void>(() => {});
type Act = (prev: FormState, form: FormData) => Promise<FormState>;
/** One tap on a line, and its answer goes to the top. */
function useLine(showId: number, l: PaperLine & Partial<Compared>): Act {
  const tell = use(Tell);
  return async (prev, form) => {
    const r = await lineAction(showId, l.booth, l.name, prev, form);
    if (r.error) return r;
    tell({ text: r.message ?? "", ...(r.way?.op === "new" ? { fresh: l } : r.way && { gone: { line: l as Compared, op: r.way.op } }) });
    return { said: r.message, at: r.at };
  };
}
interface OffHere { id: number; name: string; booth: string }
/** The same for something that is done to a table. */
function useSaysSo(act: Act, more: Omit<Said, "text"> = {}): Act {
  const tell = use(Tell);
  return async (prev, form) => {
    const r = await act(prev, form);
    if (r.error) return r;
    tell({ text: r.message ?? "", ...more });
    return { said: r.message, at: "paper-count" };
  };
}
interface About { showId: number; base: string; past: boolean; /** Null: nobody can join now. */ invite: { url: string; rest: string } | null }

/** The organizer's lines, with one field above them. A line opens to be changed by itself. Only on the page of whoever runs the show. */
export function PaperLines({ lines, extra, off, open, ...about }: About & { lines: readonly Listed[]; extra: readonly Extra[]; /** Taken off the show, and on no line. */ off: readonly OffHere[]; /** The ones to go after, before the show. */ open: boolean }) {
  const [said, setSaid] = useState<Said | null>(null), twice = lines.filter((l) => l.also), twiceAt = [...new Set(twice.map((l) => l.booth))];
  const [typed, setTyped] = useState(""), q = typed.trim(), found = q ? lines.filter((l) => finds(l, q)) : lines, joined = lines.filter((l) => l.on).length, missing = lines.filter((l) => l.group === "missing");
  const { invite } = about, who = about.past ? [] : lines.filter((l) => l.on && asksWho(l, l.on.name)), fresh = said?.fresh && lines.find((l) => l.code && l.group === "missing" && l.booth === said.fresh!.booth && l.name === said.fresh!.name);
  // "No, not them" says who they are not. Whether they are coming is asked right there, and doing nothing changes nothing.
  const asked = said?.fresh?.on && !about.past && extra.find((v) => v.id === said.fresh!.on!.id);
  return (
    <Tell value={setSaid}>
      {who.length > 0 && <ul id="paper-who" className="mb-4 scroll-mt-20 space-y-3">{who.map((l) => <Who key={l.key} l={l} showId={about.showId} />)}</ul>}
      <p className="mb-3">
        <span className="text-muted">Only you see this. </span>
        {plural(lines.length, "line")}: {joined} joined, {missing.length} not joined{extra.length > 0 && `. ${extra.length} on ShowSwap ${extra.length === 1 ? "is" : "are"} not on your list`}.
      </p>
      <Input label="Find a line" type="search" value={typed} onChange={(e) => { setTyped(e.target.value); setSaid(null); }} placeholder="Name, booth, or not paid" autoComplete="off" spellCheck={false} />
      <div id="paper-count" className="my-2 space-y-2">
        {said && <Notice tone="success" quiet>{said.text}{said.gone && <PutBack key={said.gone.op} showId={about.showId} {...said.gone} />}{fresh && invite && <div className="mt-2 font-normal"><p className="mb-2 font-bold wrap-anywhere">The new invitation for {lineOf(fresh)}</p><Invite l={fresh} invite={invite} /></div>}{said.off && <LetBack v={said.off} />}</Notice>}
        {asked && <div className="rounded-lg border border-line px-3 py-2" data-coming><p className="font-bold wrap-anywhere">Is {asked.name} coming at all?</p><Choices v={asked} {...about} /></div>}
        <p role="status" className="font-bold">{q && (found.length ? plural(found.length, "line") : "No line has that")}</p>
      </div>
      {q ? <ul className="divide-y divide-line border-t border-line">{found.map((l) => <Line key={l.key} l={l} {...about} say />)}</ul> : (
        <>
          {twice.length > 0 && (
            <details open className="border-t border-line" data-twice>
              <summary className={FOLD}>Same booth twice: {twiceAt.slice(0, 6).join(", ")}{twiceAt.length > 6 && ` and ${twiceAt.length - 6} more`}</summary>
              <ul className="divide-y divide-line">{twice.map((l) => <Line key={l.key} l={l} {...about} say />)}</ul>
            </details>
          )}
          {extra.length > 0 && (
            <details open={extra.some((v) => v.at || v.like.length)} className="border-t border-line">
              <summary className={FOLD}>Not on your list: {extra.length}</summary>
              <ul className="divide-y divide-line">{extra.map((v) => <Stranger key={v.id} v={v} {...about} />)}</ul>
            </details>
          )}
          {off.length > 0 && (
            <details className="border-t border-line">
              <summary className={FOLD}>Taken off, not on your list: {off.length}</summary>
              <ul className="divide-y divide-line">{off.map((v) => <li key={v.id} className="py-2 wrap-anywhere"><b>{v.name}</b>{v.booth && ` (${v.booth})`}{!about.past && <LetBack v={v} />}</li>)}</ul>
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
    </Tell>
  );
}

/** Whoever joined with an invitation under another name than the list has. Nothing waits for the answer: they have the booth meanwhile. */
function Who({ l, showId }: { l: Listed; showId: number }) {
  return (
    <li className="rounded-lg bg-reserved-bg px-3 py-2 text-reserved-fg" data-who-joined>
      <p className="font-bold wrap-anywhere">{l.on!.name} used the invitation for {lineOf(l)}{l.booth && `, ${l.booth}`}. Same vendor?</p>
      <ActionForm action={useLine(showId, l)} className="mt-2 flex flex-wrap gap-3">
        <SubmitButton variant="secondary" name="op" value="yes" pendingLabel="Saving…">Yes<span className="sr-only">, {l.on!.name} is {lineOf(l)}</span></SubmitButton>
        <SubmitButton variant="secondary" name="op" value="no" pendingLabel="One moment…">No, not them</SubmitButton>
      </ActionForm>
      <p className="mt-2 text-sm">After “No” they lose the booth, and you get a new invitation to send.</p>
    </li>
  );
}
function Invite({ l, invite }: { l: PaperLine; invite: { url: string; rest: string } }) {
  const text = `${isThatYou(shortBooth(l.booth), shopOn(l))} ${invite.rest} ${inviteTo(invite.url, l)}`;
  return (
    <div>
      <p className="mb-2 border-l-4 border-line-strong pl-3 wrap-anywhere">{text}</p>
      <div className="flex flex-wrap gap-3"><SendInvite text={text} /></div>
    </div>
  );
}

function PutBack({ line, op, showId }: { line: Compared; op: string; showId: number }) {
  return (
    <ActionForm action={useLine(showId, line)} className="mt-2 font-normal">
      <p className="mb-2 wrap-anywhere"><b>{line.booth || "No number"}</b> {line.name}</p>
      <SubmitButton variant="secondary" name="op" value={`${op} ${line.is ?? 0} ${line.used ?? 0} ${line.code ?? ""}`} pendingLabel="One moment…">Put it back</SubmitButton>
    </ActionForm>
  );
}

function Line({ l, say, showId, base, past, invite }: About & { l: Listed; /** Which group it is of, where no heading says it. */ say?: boolean }) {
  // Three hundred closed lines hold no forms.
  const [open, setOpen] = useState(false), act = useLine(showId, l), on = l.on;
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
            {l.group === "missing" && invite && ask && <Invite l={l} invite={invite} />}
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
      {l.also && <p className="-mt-1 pb-2 text-sm font-semibold text-reserved-fg wrap-anywhere">Also at this booth on your list: {l.also}</p>}
      {on && (
        <div className="-mt-1 pb-2 text-sm wrap-anywhere">
          {(l.by === "said" || !sameName(l.name, on.name) && !sameName(shopOn(l), on.name)) && <p className="text-muted">{l.used ? `${on.name} joined with your invitation` : l.by === "said" ? `You said this is ${on.name}` : `${on.name} on ShowSwap`}</p>}
          {other && <p className="font-semibold text-reserved-fg">{on.moved && on.booth ? `You moved them to booth ${on.booth}.` : on.booth ? `They typed booth ${on.booth}.` : "They have no booth number on ShowSwap."}</p>}
          {other && !on.moved && !past && <Link href={`${base}/edit/tables?table=${on.id}#table-${on.id}`} className={LINK}>Put the number right<span className="sr-only"> of {on.name}</span></Link>}
          {l.by === "said" && !past && <ActionForm action={act}><SubmitButton variant="ghost" name="op" value={l.used ? "no" : "is 0"} pendingLabel="One moment…">Not the same vendor</SubmitButton></ActionForm>}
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
      {!past && which.map((l) => <ItIs key={`${l.booth} ${l.name}`} l={l} v={v} showId={showId} same={which.length === 1 && l === at} />)}
      {!past && at && <Link href={`${base}/edit/tables?table=${v.id}#table-${v.id}`} className={LINK}>Somebody else: change the number<span className="sr-only"> of {v.name}</span></Link>}
      {!past && <Choices v={v} showId={showId} base={base} />}
    </li>
  );
}
/** Most of them are honest, and lists have mistakes: the list first, then a question, and the way off the show last, with its own question. */
function Choices({ v, showId }: Pick<About, "showId" | "base"> & { v: Extra }) {
  const [open, setOpen] = useState(false), add = useSaysSo(addLineAction.bind(null, showId, v.id)), off = useSaysSo(offShowAction.bind(null, v.id, false), { off: { id: v.id, name: v.name, booth: v.booth } });
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        <ActionForm action={add}><SubmitButton variant="secondary" pendingLabel="One moment…">Add to my list<span className="sr-only">: {v.name}</span></SubmitButton></ActionForm>
        <Link href={`/inbox/new?vendor=${v.user}&show=${showId}`} className={LINK}>Ask them<span className="sr-only">: {v.name}</span></Link>
      </div>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm underline underline-offset-4">Take off this show…<span className="sr-only"> {v.name}</span></summary>
        {open && <TakeOff name={v.name} action={off} />}
      </details>
    </>
  );
}
function LetBack({ v }: { v: OffHere }) {
  return <ActionForm action={useSaysSo(offShowAction.bind(null, v.id, true))} className="mt-2"><SubmitButton variant="secondary" pendingLabel="One moment…">Let them back<span className="sr-only">: {v.name}</span></SubmitButton></ActionForm>;
}
function ItIs({ l, v, showId, same }: { l: PaperLine; v: Extra; showId: number; same: boolean }) {
  return (
    <ActionForm action={useLine(showId, l)} className="mt-2">
      <SubmitButton variant="secondary" name="op" value={`is ${v.id}`} pendingLabel="One moment…" className="h-auto whitespace-normal py-2 text-left">{same ? "It is the same vendor" : `It is ${[l.booth, l.name].filter(Boolean).join(" ")}`}<span className="sr-only">: {v.name}</span></SubmitButton>
    </ActionForm>
  );
}

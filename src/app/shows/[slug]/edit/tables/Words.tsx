// A word to the vendors, or to everybody at the show (src/lib/data/organizer.ts). It says before and after what it is not: an alarm.
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Panel, Radio, Select, SubmitButton, Textarea } from "@/components/ui";
import { MAX_NOTE, MAX_NOTES, type OrganizerDesk } from "@/lib/data";
import type { Show } from "@/lib/types";
import { FEW_RING, MAX_WORD, MAX_WORDS, NOT_AN_ALARM, WORD_FOR } from "@/lib/word";
import { correctWordAction, noteAction, takeWordBackAction } from "./actions";

export function Words({ show, desk }: { show: Show; desk: OrganizerDesk }) {
  const vendors = desk.tables.some((t) => !t.mine), toAll = !desk.no_word && desk.left_all > 0, toVendors = vendors && desk.left > 0;
  if (!vendors && desk.no_word && !desk.notes.length) return null;
  return (
    <Panel title="A word to your vendors, or to everybody" className="mt-6">
      <div className="mb-3 space-y-1 text-muted">
        <p><b className="text-ink">Vendors:</b> it goes to the alerts of every vendor here. No phone rings: they read it when they open ShowSwap. For something urgent, walk over or call them. {MAX_NOTES} a day at most.</p>
        <p><b className="text-ink">Everybody at the show:</b> {desk.no_word ? `${desk.no_word}.` : `one line at the top of your show’s pages and on the big board, until the time you pick. It is on My case too, for vendors who have not turned your notes off. Two can stand there together; while one does, you are asked. ${MAX_WORDS} a day at most.`}</p>
      </div>
      {toAll || toVendors ? (
        <ActionForm action={noteAction.bind(null, show.id)} className="space-y-3 has-[[value=all]:checked]:[&>[data-until]]:block">
          <fieldset>
            <legend className="text-sm font-bold">Who reads it?</legend>
            <div className="flex flex-wrap gap-x-6">
              {vendors && <Radio name="who" value="vendors" label="Vendors" defaultChecked={toVendors} disabled={!toVendors} hint={toVendors ? undefined : `You have sent ${MAX_NOTES} today`} />}
              {!desk.no_word && <Radio name="who" value="all" label="Everybody at the show" defaultChecked={!toVendors} disabled={!toAll} hint={toAll ? undefined : `You have sent ${MAX_WORDS} today`} />}
            </div>
          </fieldset>
          <Textarea name="note" label="Your words" rows={2} maxLength={MAX_NOTE} placeholder={toVendors ? "Doors open at 9 tomorrow. Load in from the back." : "The raffle starts at 2:30 by the stage."} />
          <p className="text-sm font-bold" data-not-alarm>{NOT_AN_ALARM}</p>
          {toAll && (
            <div data-until className="hidden space-y-1">
              <p className="text-sm font-bold">{FEW_RING}</p>
              <Select name="for" label="How long does it stand there?" defaultValue="1" options={WORD_FOR.map(([value, label]) => ({ value, label }))} hint={`To everybody: ${MAX_WORD} characters, no prices, no links, and not about one table.`} />
            </div>
          )}
          <SubmitButton variant="secondary" pendingLabel="Sending…">Send</SubmitButton>
        </ActionForm>
      ) : <p className="font-bold">You have sent all you can today. The next one can go out tomorrow.{desk.notes.some((n) => n.fix) && " You can still correct the last one below."}</p>}
      {desk.notes.length > 0 && (
        <ul className="mt-4 space-y-2">
          {desk.notes.map((n) => (
            <li key={n.id} className={`wrap-anywhere ${n.until ? "" : "text-muted"}`}>
              <b>{n.time}, {n.all ? "to everybody" : "to the vendors"}{n.corrected && ", corrected"}:</b> “{n.text}”
              {n.became && <> <b className="text-ink">{n.became}.</b></>}
              {n.until && <p>It is on your show’s pages until {n.until}.</p>}
              {(n.until || n.fix) && (
                <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-2 text-ink">
                  {n.until && <ActionForm action={takeWordBackAction.bind(null, n.id)}><SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">Take it back</SubmitButton></ActionForm>}
                  {n.fix && (
                    <details className="group open:basis-full">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Correct it</summary>
                      <ActionForm action={correctWordAction.bind(null, n.id)} className="space-y-3 pt-1">
                        <Textarea name="note" label="The right words" rows={2} maxLength={MAX_WORD} defaultValue={n.text} hint={`They take its place, marked “corrected”, also for whoever pressed OK. This is none of your ${MAX_WORDS}. ${desk.left_fixes === 1 ? "It is the last correction today." : `${desk.left_fixes} corrections are left today.`}`} />
                        <p className="text-sm font-bold">{NOT_AN_ALARM}</p>
                        <SubmitButton variant="secondary" pendingLabel="Sending…">Put it in its place</SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

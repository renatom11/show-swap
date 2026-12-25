"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { LocationBadge } from "@/components/badges";
import { HowMany } from "@/components/HowMany";
import { NotWho } from "@/components/NotWho";
import type { MarketValueData } from "@/components/MarketValue";
import { BlockPerson, Report } from "@/components/Report";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { senderTag } from "@/components/sender";
import { SubmitButton } from "@/components/ui";
import type { ReservationView } from "@/lib/data";
import { answerTogetherAction } from "../actions";
import { MessageButton } from "./ReservationActions";

/** One person asks for several cards at once: one request with a tick for each, and one answer. After that each card is a hold like any other. */
export function Together({ requests, not, reported }: { /** Their name sounds like the organizer’s, and they are not. */ not?: string; reported?: boolean; requests: readonly { r: ReservationView; heldFor?: string; /** They ask for several of it: what the list says, and how many one tap keeps. */ many?: { says: string; offer: number }; value?: MarketValueData | null }[] }) {
  const [out, setOut] = useState<number[]>([]);
  const [{ r: first }] = requests, name = first.requester_name, all = requests.length, on = requests.filter(({ r }) => !out.includes(r.id)).length;
  return (
    <section className="rounded-xl border-2 border-line-strong bg-surface p-3 md:p-4" data-together>
      <h3 className="type-title text-lg wrap-anywhere">{name} ({senderTag(first.requester_booth)}) asks you to hold {all} cards</h3>
      {not && <NotWho text={not} className="mt-1 w-fit" />}
      <p className="text-sm text-muted">{first.show_name}. Untick what you can’t hold.</p>
      <ActionForm action={answerTogetherAction.bind(null, requests.map(({ r }) => r.id))}>
        <ul className="my-2 divide-y divide-line">
          {requests.map(({ r, heldFor, value, many }) => {
            const ticked = !out.includes(r.id);
            return (
              <li key={r.id}>
                <label className="flex cursor-pointer items-start gap-3 py-3 has-focus-visible:outline-3 has-focus-visible:outline-focus">
                  <input type="checkbox" name="hold" value={r.id} checked={ticked} onChange={() => setOut(ticked ? [...out, r.id] : out.filter((x) => x !== r.id))} className="mt-2 size-6 shrink-0 accent-primary outline-none" />
                  <span className="min-w-0 flex-1">
                    <TradeCardRow card={r} value={value}>
                      <span className="mt-1 block text-sm"><LocationBadge location={r.location} /></span>
                      {heldFor && <span className="mt-1 block text-sm font-bold wrap-anywhere">You are also holding this card for {heldFor}.</span>}
                    </TradeCardRow>
                  </span>
                </label>
                {many && ticked && <div className="pb-3 pl-9"><p className="mb-1 text-sm font-bold wrap-anywhere">{many.says}</p><HowMany label={`How many ${r.name} do you hold?`} name={`copies-${r.id}`} defaultValue={String(many.offer)} className="max-w-56" /></div>}
              </li>
            );
          })}
        </ul>
        <SubmitButton block data-about={name} variant={on ? "primary" : "secondary"} pendingLabel="One moment…">{on === all ? `Hold all ${all}` : on ? `Hold ${on}, say no to ${all - on}` : `Say no to all ${all}`}</SubmitButton>
      </ActionForm>
      <div className="mt-2 flex flex-wrap items-center gap-x-6">
        <MessageButton reservationId={first.id} label={`Message ${name}`} />
        <Report kind="hold_note" id={first.id} label="Report this request" reported={reported} />
        <BlockPerson id={first.requester_id} name={name} blocked={false} hall={hallHelp({ ...first, slug: first.show_slug })} />
      </div>
    </section>
  );
}

import type { ReactNode } from "react";
import { senderTag } from "@/components/sender";
import { NotWho } from "@/components/NotWho";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BlockPerson } from "@/components/Report";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { SubmitButton } from "@/components/ui";
import type { ReservationView } from "@/lib/data";
import { declineAllAction } from "../actions";
import { holdNot } from "./ReservationCard";

/** Up to this many the cards are open: two requests are a customer, not a flood. */
const FEW = 3;
const LINK = "flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4";

/** Several requests of one person, to answer one by one (`children`) or all at once. */
export function FromOne({ requests, children }: { requests: readonly ReservationView[]; children: ReactNode }) {
  const { requester_id, requester_name: name, requester_booth } = requests[0], n = requests.length, not = n > FEW && !requests[0].requester_runs && requests.map(holdNot).find(Boolean);
  return (
    <section className="rounded-xl border-2 border-line-strong p-3 md:p-4">
      <h3 className="type-title text-lg wrap-anywhere">{name} ({senderTag(requester_booth)}) asks for {n} cards</h3>
      {/* The cards say it themselves while they are open. */}
      {not && <NotWho text={not} className="mt-1 w-fit" />}
      <details open={n <= FEW}>
        <summary className={`${LINK} font-bold`}>Answer one by one</summary>
        <div className="pt-1 pb-2">{children}</div>
      </details>
      {n > FEW && <p className="text-sm text-muted wrap-anywhere">{requests.map((r) => r.name).join(", ")}</p>}
      <div className="mt-1 flex flex-wrap items-start gap-x-6">
        <details className="max-w-md text-sm">
          <summary className={LINK}>No to all {n}</summary>
          <ActionForm action={declineAllAction.bind(null, requests.map((r) => r.id))} className="pb-3">
            <p className="mb-3 wrap-anywhere">{name} reads that you can’t hold these {n} cards. What you hold for them already stays on hold.</p>
            <SubmitButton variant="danger" size="sm" data-about={name} pendingLabel="One moment…">Say no to all {n}</SubmitButton>
          </ActionForm>
        </details>
        <BlockPerson id={requester_id} name={name} blocked={false} hall={hallHelp({ ...requests[0], slug: requests[0].show_slug })} />
      </div>
    </section>
  );
}

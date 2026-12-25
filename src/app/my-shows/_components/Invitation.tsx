import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BlockPerson } from "@/components/Report";
import { ROUTES } from "@/components/routes";
import { Panel, SubmitButton } from "@/components/ui";
import { acceptInviteAction, declineInviteAction } from "../invite-actions";

/** On the page of a show this vendor has not joined: who asks, why, and two answers. */
export function Invitation({ showId, from, lines }: { showId: number; from: { id: number; name: string }; lines: readonly string[] }) {
  return (
    <Panel title="You are invited" className="mb-6">
      <p className="mb-3 wrap-anywhere"><b>{from.name}</b> runs this show and would like you to bring a table.</p>
      {lines.map((l) => <p key={l} className="mb-3">{l}</p>)}
      <div className="mt-4 flex flex-wrap gap-3">
        <ActionForm action={acceptInviteAction.bind(null, showId)}><SubmitButton pendingLabel="Signing you up…">Sign me up</SubmitButton></ActionForm>
        <ActionForm action={declineInviteAction.bind(null, showId)}><SubmitButton variant="secondary" pendingLabel="One moment…">No thanks</SubmitButton></ActionForm>
      </div>
      <p className="mt-3 text-sm text-muted">Signing up puts you on the show’s page. It does not book a table in the hall: settle that with the organizer. Your booth number and your cards can follow later.</p>
      <p className="text-sm"><Link href={`${ROUTES.account}#invitations`} className="inline-flex min-h-11 items-center underline underline-offset-4">Stop all invitations</Link></p>
      <BlockPerson id={from.id} name={from.name} blocked={false} hall={null} />
    </Panel>
  );
}

import type { Metadata } from "next";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BlockPerson } from "@/components/Report";
import { ROUTES } from "@/components/routes";
import { Button, buttonClass, Input, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { countWaiting, invitesOff, isDemoAccount, isOwner, listBlocked, listMyShows, pauseOf, showsLeftBehind } from "@/lib/data";
import { setInvitesAction } from "../my-shows/invite-actions";
import { deleteAccountAction, signOutAction } from "./actions";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser(ROUTES.account);
  const pause = pauseOf(user.id);
  const waiting = isOwner(user.id) ? countWaiting(user.id) : null;
  const blocked = listBlocked(user.id);
  const noInvites = invitesOff(user.id);
  const left = showsLeftBehind(user.id);
  return (
    <div className="page-narrow">
      <PageHeader title="Account" subtitle={<>Signed in as <b className="break-all text-ink">{user.email}</b></>} />
      <div className="space-y-4">
        {pause && (
          <Panel title="Your account is paused">
            <div className="space-y-3">
              <p>The people who run ShowSwap paused it. You can’t post, message, publish or ask for anything until they end the pause.</p>
              {pause.note && <blockquote className="rounded-xl bg-sunken p-4 wrap-anywhere">“{pause.note}”</blockquote>}
              <p>You can still sign in, read your messages, say no to a hold or a trade, and download your cards. Your cards and your case are still there.</p>
            </div>
          </Panel>
        )}
        {waiting !== null && (
          <Panel title="Owner’s desk">
            <p className="mb-4 text-muted">{waiting === 0 ? "Nothing is waiting." : `${waiting === 1 ? "One report is" : `${waiting} reports are`} waiting for you.`}</p>
            <Button href={ROUTES.desk} variant={waiting ? "primary" : "secondary"}>Open the desk</Button>
          </Panel>
        )}
        <Panel title="Profile">
          <ProfileForm name={user.name} bio={user.bio} />
        </Panel>
        <Panel title="Your stuff">
          <div className="flex flex-wrap gap-3">
            <Button href={ROUTES.myCards} variant="secondary">My cards</Button>
            <Button href={ROUTES.myShows} variant="secondary">My table</Button>
            <Button href={ROUTES.newShow} variant="secondary">List a show</Button>
            <Button href={ROUTES.eyes} variant="secondary">Second looks</Button>
            <Button href={ROUTES.taste} variant="secondary">What ShowSwap thinks you like</Button>
          </div>
        </Panel>
        <Panel title="Download my cards">
          <p className="mb-4 text-muted">Every card on your list as a CSV file, with what you wrote about it. A spreadsheet opens it, and ShowSwap’s own import reads it, for example into a new account. Importing it into this account can add cards a second time.</p>
          <a href={ROUTES.myCardsCsv} download className={buttonClass({ variant: "secondary" })}>Download my cards</a>
        </Panel>
        {(noInvites || listMyShows(user.id).length > 0) && (
          <div id="invitations" className="scroll-mt-20"><Panel title="Invitations to shows">
            <p className="mb-4 text-muted">{noInvites ? "They are off. No organizer can invite you to a show." : "When people want the kind of cards you showed at one show, the organizer of another can invite you to it. That happens at most a few times a month."}</p>
            <ActionForm action={setInvitesAction.bind(null, noInvites)}>
              <SubmitButton variant="secondary" pendingLabel="One moment…">{noInvites ? "Allow invitations" : "Stop all invitations"}</SubmitButton>
            </ActionForm>
          </Panel></div>
        )}
        {blocked.length > 0 && (
          <Panel title="People you blocked">
            <ul className="divide-y divide-line">
              {blocked.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="min-w-0 font-bold wrap-anywhere">{p.name}</span>
                  <BlockPerson id={p.id} name={p.name} blocked />
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Sign out">
          <p className="mb-4 text-muted">You’ll need your email and password to get back in.</p>
          <form action={signOutAction}>
            <SubmitButton variant="secondary" pendingLabel="Signing out…">Sign out</SubmitButton>
          </form>
        </Panel>
        <Panel title="Delete my account">
          {isDemoAccount(user.email) ? <p className="text-muted">This is a demo account that visitors share, so it can’t be deleted.</p> : (
            <details>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">What happens, and how</summary>
              <div className="space-y-3 pb-3">
                <p>Your name, email, cards, photos, want list, messages and cases are deleted at once. Open holds and trades end, and the other person is told. This can’t be undone, so download your cards first if you want to keep the list.</p>
                <p>A trade or hold that was completed stays in the other person’s records, without your name. In a card’s history you are “a collector”, as before.</p>
                {left.length > 0 && <p>These shows have other vendors in them, so they stay up without anybody to change them: <b className="wrap-anywhere">{left.join(", ")}</b>. Your other shows are deleted.</p>}
              </div>
              <ActionForm action={deleteAccountAction} className="space-y-4">
                <Input name="password" type="password" label="Your password" autoComplete="current-password" required maxLength={200} />
                <SubmitButton variant="danger" pendingLabel="Deleting…">Delete my account</SubmitButton>
              </ActionForm>
            </details>
          )}
        </Panel>
      </div>
    </div>
  );
}

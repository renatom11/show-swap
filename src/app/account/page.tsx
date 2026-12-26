import type { Metadata } from "next";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BlockPerson } from "@/components/Report";
import { FirstFromForm, RestToday } from "@/components/FirstFrom";
import { ROUTES } from "@/components/routes";
import { Button, buttonClass, Input, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { CHANNEL_SITES } from "@/lib/channel";
import { MIN_PASSWORD_LENGTH, atDesk, requireUser, sessionToken } from "@/lib/auth";
import { canBeWrittenTo, channelOf, countWaiting, firstFrom, hasSpareKey, otherDevices, invitesOff, isDemoAccount, isOwner, listBlocked, listMyShows, pauseOf, showsLeftBehind, unsettled } from "@/lib/data";
import { setInvitesAction } from "../my-shows/invite-actions";
import { SignOut } from "@/components/told/Forget";
import { withWord } from "@/components/word/with-word";
import { deleteAccountAction, signOutAction } from "./actions";
import { GettingIn } from "./GettingIn";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "Account" };

async function AccountPage() {
  const user = await requireUser(ROUTES.account);
  const pause = pauseOf(user.id);
  const owner = isOwner(user.id), waiting = owner && (await atDesk()) ? countWaiting(user.id) : null, demo = isDemoAccount(user.email);
  const blocked = listBlocked(user.id);
  const noInvites = invitesOff(user.id);
  const left = showsLeftBehind(user.id);
  const { trades, loops } = unsettled(user.id), open = trades.length + loops.length;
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
        {owner && waiting === null && (
          <Panel title="Owner’s desk">
            <p className="mb-4 text-muted">You got in here without your password, so the desk asks for the owner’s key once more on this device.</p>
            <Button href="/desk/key" variant="secondary">Type the key</Button>
          </Panel>
        )}
        <Panel title="Profile">
          <ProfileForm name={user.name} bio={user.bio} channel={channelOf(user.id)} sites={CHANNEL_SITES} />
        </Panel>
        <Panel title="Your stuff">
          <div className="flex flex-wrap gap-3">
            <Button href={ROUTES.myCards} variant="secondary">My cards</Button>
            <Button href={ROUTES.myShows} variant="secondary">My table</Button>
            <Button href={ROUTES.newShow} variant="secondary">List a show</Button>
            <Button href={ROUTES.eyes} variant="secondary">Second looks</Button>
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
        {(canBeWrittenTo(user.id) || firstFrom(user.id) !== "") && (
          <div id="first" className="scroll-mt-20"><Panel title="Who can write to me first?"><FirstFromForm userId={user.id} /></Panel></div>
        )}
        {blocked.length > 0 && (
          <Panel title="People you blocked">
            <ul className="divide-y divide-line">
              {blocked.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="min-w-0 font-bold wrap-anywhere">{p.name}</span>
                  <BlockPerson id={p.id} name={p.name} blocked hall={null} />
                </li>
              ))}
            </ul>
            <RestToday userId={user.id} className="mt-3" />
          </Panel>
        )}
        <div id="devices" className="scroll-mt-20"><Panel title="Password and devices">
          {demo ? <p className="text-muted">This is a demo account that visitors share. Nobody can change its password, make a spare key for it or sign others out. With an account of your own you can.</p>
            : <GettingIn others={otherDevices(user.id, await sessionToken())} spareSince={hasSpareKey(user.id).slice(0, 10)} email={user.email} min={MIN_PASSWORD_LENGTH} />}
        </Panel></div>
        <Panel title="Sign out">
          <p className="mb-4 text-muted">You’ll need your email and password to get back in.</p>
          <SignOut action={signOutAction} />
        </Panel>
        <Panel title="Delete my account">
          {demo ? <p className="text-muted">This is a demo account that visitors share, so it can’t be deleted.</p> : (
            <details>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">What happens, and how</summary>
              <div className="space-y-3 pb-3">
                <p>Your name, email, cards, photos, want list, messages and cases are deleted at once. Open holds and trades end, and the other person is told. This can’t be undone, so download your cards first if you want to keep the list.</p>
                <p>A trade or hold that was completed stays in the other person’s records, without your name. In a card’s history you are “a collector”, as before.</p>
                {left.length > 0 && <p>These shows have other vendors in them, so they stay up without anybody to change them: <b className="wrap-anywhere">{left.join(", ")}</b>. Your other shows are deleted.</p>}
                {open > 0 && (
                  <div className="rounded-xl border-2 border-line-strong p-4" data-unsettled>
                    <p><b>{open === 1 ? "A trade is not settled." : `${open} trades are not settled.`}</b> After you delete your account you can’t open {open === 1 ? "its page" : "their pages"} any more, with the cards, the cert numbers and who said what. Keep a copy first if you may need it.</p>
                    <p className="mt-3"><Button href="/trades/copy" variant="secondary">Print or save a copy</Button></p>
                  </div>
                )}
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

export default withWord(AccountPage);

"use client";
// "Password and devices" on the account page: one button and three folded lines.
import { useActionState } from "react";
import { SpareKey } from "@/app/in/SpareKey";
import { full } from "@/app/in/ask";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, Input, Notice, SubmitButton } from "@/components/ui";
import { changePasswordAction, signOutOthersAction, spareKeyAction, type GetInState } from "./actions";

const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4";
const LINK = "font-bold underline underline-offset-4";
const Said = ({ state }: { state: GetInState }) => <>{state.error && <Notice tone="error" className="mb-3">{full(state.error)}</Notice>}{state.message && <Notice tone="success" className="mb-3">{state.message}</Notice>}</>;

export function GettingIn({ others, spareSince, email, min }: { others: number; /** "2027-03-05", or "": there is none. */ spareSince: string; email: string; min: number }) {
  const [changed, change] = useActionState<GetInState, FormData>(changePasswordAction, {}), [spare, make] = useActionState<GetInState, FormData>(spareKeyAction, {}), [out, signOut] = useActionState<GetInState>(signOutOthersAction, {});
  return (
    <div className="space-y-2">
      <p className="mb-3 text-muted">A new or borrowed phone at the show? Let it in from here.</p>
      <Button href={ROUTES.usePhone} variant="secondary">Use another phone</Button>
      <div id="spare" className="scroll-mt-20 pt-2">
        {spare.key ? <SpareKey value={spare.key} /> : (
          <details open={Boolean(spare.error)}>
            <summary className={FOLD}>{spareSince ? "Make a new spare key" : "Make a spare key"}</summary>
            <p className="mb-3">Sixteen characters to keep on paper. They get you back in when you forgot your password or lost your phone.{spareSince && ` You have one since ${spareSince}. A new one takes its place.`}</p>
            <Said state={spare} />
            <form action={make} className="space-y-4 pb-3">
              <Input name="password" type="password" label="Your password" autoComplete="current-password" required maxLength={200} />
              <SubmitButton variant="secondary" pendingLabel="One moment…">Show my spare key</SubmitButton>
            </form>
          </details>
        )}
      </div>
      {changed.message ? <><Said state={changed} />{changed.key && <><p className="mb-3">Your old spare key does not work any more. Here is a new one.</p><SpareKey value={changed.key} /></>}</> : (
        <details open={Boolean(changed.error)}>
          <summary className={FOLD}>Change my password</summary>
          <p className="mb-3">This signs out all your other devices{spareSince && ", and gives you a new spare key"}. Forgot the old one? <Link href={ROUTES.getIn} className={LINK}>Use your spare key</Link>.</p>
          <Said state={changed} />
          <form action={change} className="space-y-4 pb-3">
            {/* For password managers: whose password this is. */}
            <input type="text" name="email" autoComplete="username" value={email} readOnly hidden />
            <Input name="old" type="password" label="Old password" autoComplete="current-password" required maxLength={200} />
            <Input name="password" type="password" label="New password" autoComplete="new-password" required minLength={min} maxLength={200} hint={`At least ${min} characters.`} />
            <SubmitButton variant="secondary" pendingLabel="Saving…">Change my password</SubmitButton>
          </form>
        </details>
      )}
      <Said state={out} />
      {!out.message && (
        <form action={signOut} className="pt-1">
          <p className="mb-2">{others === 0 ? "No other device is signed in to your account." : `${others === 1 ? "One other device is" : `${others} other devices are`} signed in to your account.`}</p>
          <SubmitButton variant="secondary" pendingLabel="One moment…">Sign out my other devices</SubmitButton>
        </form>
      )}
    </div>
  );
}

"use client";
// Somebody is locked out and has asked the owner. Two steps on purpose: first whose account it is, then the link.
import { useActionState, useState } from "react";
import { full } from "@/app/in/ask";
import { ROUTES } from "@/components/routes";
import { QrCode } from "@/components/signs/QrCode";
import { Button, Input, Notice, SubmitButton } from "@/components/ui";
import { wayBackAction, type WayBackState } from "./actions";

const FOLD = "flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4";
export function WayBack() {
  const [state, action] = useActionState<WayBackState, FormData>(wayBackAction, {}), { who, link } = state, href = link && `${location.origin}${ROUTES.getIn}#${link}`;
  const [copied, setCopied] = useState(false);
  return (
    <details>
      <summary className={FOLD}>Let somebody back in</summary>
      <div className="mt-2 rounded-xl border border-line bg-surface p-4">
        {state.error && <Notice tone="error" className="mb-4">{full(state.error)}</Notice>}
        {href && who ? (
          <div data-way-back={href}>
            <p>With this link, <b className="wrap-anywhere">{who.name}</b> can set a new password. It works once, for one hour, and is not shown again. Let them scan it, or send it to nobody but them.</p>
            <QrCode value={href} label={`Link for ${who.name}`} className="my-4 w-full max-w-64 rounded-lg border border-line" />
            <p className="type-number rounded-lg bg-sunken p-3 text-sm break-all select-all" translate="no">{href}</p>
            <Button className="mt-3" variant="secondary" onClick={() => navigator.clipboard?.writeText(href).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy the link"}</Button>
          </div>
        ) : who ? (
          <form action={action} className="space-y-4" key="make">
            <input type="hidden" name="email" value={who.email} />
            <div>
              <p className="type-title text-lg wrap-anywhere">{who.name}</p>
              <p className="wrap-anywhere">{who.email}. Here since {who.joined}.{who.paused && " The account is paused, and stays paused."}</p>
              <p className="wrap-anywhere">{who.tables.length ? `Tables: ${who.tables.join("; ")}.` : "Never had a table at a show."}</p>
            </div>
            <p><b>Are you sure it is them?</b> Whoever gets the link gets the account. See them at their table, or ask something that only they know: what is in their case, whom they wrote to. A mail address proves nothing.</p>
            <p className="text-sm text-muted">They get an alert now, and another one when the link is used. It is written down below.</p>
            <Input name="password" type="password" label="Your own password" autoComplete="current-password" required maxLength={200} />
            <SubmitButton variant="danger" pendingLabel="One moment…">Make the link</SubmitButton>
          </form>
        ) : (
          <form action={action} className="space-y-4" key="who">
            <p>For somebody who has no device that is signed in, and no spare key.</p>
            <Input name="email" type="email" label="The email of their account" autoComplete="off" autoCapitalize="none" required maxLength={300} />
            <SubmitButton variant="secondary" pendingLabel="Looking…">Look it up</SubmitButton>
          </form>
        )}
      </div>
    </details>
  );
}

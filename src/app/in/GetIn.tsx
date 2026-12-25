"use client";
// "Can't get in?" on the phone that is outside: the three ways back, and what a scanned code or an opened link asks first. Opening the page changes nothing.
import { useActionState, useEffect, useId, useRef, useState } from "react";
import Link from "@/components/Link";
import { ROUTES } from "@/components/routes";
import { Button, Input, Notice, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { poll } from "@/lib/poll";
import { inFours, readFragment } from "@/lib/ways-in/words";
import { useAwake } from "@/components/awake";
import { getInAction, type NewWay } from "./actions";
import { NO_SIGNAL, askGo, full } from "./ask";
import { SpareKey } from "./SpareKey";

const LINK = "font-bold underline underline-offset-4";
const FOLD = "flex min-h-12 cursor-pointer items-center text-lg font-bold underline underline-offset-4";
type Step = { at: "ways"; error?: string; code?: string } | { at: "phone"; name: string; code: string; error?: string } | { at: "wait"; name: string; number: string; claim: string } | { at: "link"; name: string; link: string };

/** `as`: who is signed in here, or "". */
export function GetIn({ as, min, contact }: { as: string; min: number; /** Whom to ask, or "". */ contact: string }) {
  const [step, setStep] = useState<Step>({ at: "ways" }), [busy, setBusy] = useState(false);
  // One form state for both ways to a new password. It stays when the page behind it is drawn again for somebody who is signed in now.
  const [done, action] = useActionState<NewWay, FormData>(getInAction, {});
  const look = async (code: string) => {
    setBusy(true);
    const a = await askGo<{ name: string }>({ op: "look", code }, "name");
    setBusy(false);
    setStep("lost" in a ? { at: "ways", error: NO_SIGNAL, code } : a.error ? { at: "ways", error: full(a.error), code } : { at: "phone", name: a.name!, code });
  };
  useEffect(() => {
    const read = () => {
      const found = readFragment(location.hash);
      if (!found) return;
      // Out of the address bar and the history, before anybody looks over a shoulder or sends the page to a friend.
      history.replaceState(null, "", location.pathname);
      if ("phone" in found) void look(found.phone);
      else void askGo<{ name: string }>({ op: "link", link: found.link }, "name").then((a) => setStep("lost" in a ? { at: "ways", error: `${NO_SIGNAL} Then open the link again.` } : a.error ? { at: "ways", error: full(a.error) } : { at: "link", name: a.name!, link: found.link }));
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (done.key) {
    return (
      <>
        <PageHeader title="You are in" subtitle={<>Your new password works from now on. All other devices are signed out.</>} />
        <SpareKey value={done.key} />
        <p className="mt-3">This is a new one. A spare key you had before does not work any more.</p>
        <Button size="lg" className="mt-5" href="/">I have kept it</Button>
      </>
    );
  }
  if (step.at === "phone") return <Phone step={step} setStep={setStep} />;
  if (step.at === "wait") return <Wait step={step} setStep={setStep} />;
  if (step.at === "link") {
    return (
      <>
        <PageHeader title="Set a new password" subtitle={<>For the account of <b className="text-ink wrap-anywhere">{step.name}</b>. Is that not you? Close this page.</>} />
        <Panel>
          <form action={action} className="space-y-5">
            {done.error && <Notice tone="error">{full(done.error)}</Notice>}
            <input type="hidden" name="link" value={step.link} />
            <NewPassword min={min} />
            <SubmitButton size="lg" block pendingLabel="One moment…">Save it and sign in</SubmitButton>
          </form>
        </Panel>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Can’t get in?" subtitle="ShowSwap never sends email, so there is no “forgot password” message. There are three ways back." />
      {as && <Notice className="mb-4">You are signed in as <b className="wrap-anywhere">{as}</b> on this device. To let another phone in, go to <Link href={ROUTES.usePhone} className={LINK}>Use another phone</Link>. To get into another account here, <Link href={`${ROUTES.account}#devices`} className={LINK}>sign out</Link> first.</Notice>}
      {step.error && !as && <Notice tone="error" className="mb-4">{step.error}</Notice>}
      <div className="space-y-4">
        {!as && (
          <Panel title="1. Another device is still signed in">
            <p className="mb-4">Your phone, tablet or computer at home. On it, open <b>Account</b>, then <b>Use another phone</b>. Scan the code there with this phone’s camera, or type it here.</p>
            <CodeForm busy={busy} first={step.code ?? ""} key={step.code} send={look} />
          </Panel>
        )}
        <Panel title={as ? "Your spare key" : "2. You have a spare key"}>
          <p>The sixteen characters you printed, saved or photographed from your account page.</p>
          <details open={Boolean(done.error)}>
            <summary className={FOLD}>I have my spare key</summary>
            <form action={action} className="space-y-5 pt-2">
              {done.error && <Notice tone="error">{full(done.error)}</Notice>}
              <Input label="Email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" required maxLength={300} defaultValue={done.email} key={done.email} />
              <Input label="Spare key" name="key" required maxLength={40} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} hint="Spaces and small letters are fine." />
              <NewPassword min={min} />
              <SubmitButton size="lg" block pendingLabel="Checking…">Save it and sign in</SubmitButton>
            </form>
          </details>
        </Panel>
        <Panel title={as ? "Neither of them?" : "3. Neither of them?"}>
          {contact ? <p className="mb-3">Ask <b className="wrap-anywhere">{contact}</b>.</p>
            : <p className="mb-3">Only whoever runs this site can help you then, and they have not said here how to reach them. The person who told you about ShowSwap may know.</p>}
          <p>Tell them the email of your account and what you had at your table, so that they know it is you. They can make you a link that works once, for one hour. Nobody else can: not an organizer, not another vendor.</p>
          <p className="mt-3">Until then nothing is lost: visitors still see your case and your booth.</p>
        </Panel>
      </div>
      {!as && <p className="mt-6 text-center"><Link href={ROUTES.signIn} className={`${LINK} inline-flex min-h-11 items-center`}>Back to sign in</Link></p>}
    </>
  );
}
const NewPassword = ({ min }: { min: number }) => <Input label="New password" name="password" type="password" autoComplete="new-password" required minLength={min} maxLength={200} hint={`At least ${min} characters.`} />;

function CodeForm({ busy, first, send }: { busy: boolean; first: string; send: (code: string) => void }) {
  const [code, setCode] = useState(first ? inFours(first) : ""), id = useId();
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(code); }}>
      <label htmlFor={id} className="mb-1.5 block font-bold">The eight characters on the other device</label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id} value={code} onChange={(e) => setCode(e.target.value)} required maxLength={20} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" placeholder="K7Q4 XM9P"
          className="type-number h-14 min-w-0 flex-1 basis-48 rounded-lg border-2 border-line-strong bg-surface px-2.5 text-lg text-ink uppercase placeholder:text-muted placeholder:opacity-50 hover:border-ink"
        />
        <Button type="submit" size="lg" disabled={busy}>{busy ? "Checking…" : "Next"}</Button>
      </div>
    </form>
  );
}

/** Whose account it is, before anything happens. A code that somebody else made you scan stops here. */
function Phone({ step, setStep }: { step: Extract<Step, { at: "phone" }>; setStep: (s: Step) => void }) {
  const claim = useRef(""), [busy, setBusy] = useState(false);
  const go = async () => {
    // Its own word, kept in this page alone. The same one when the first answer got lost.
    claim.current ||= [...crypto.getRandomValues(new Uint8Array(24))].map((n) => n.toString(16).padStart(2, "0")).join("");
    setBusy(true);
    const a = await askGo<{ name: string; number: string }>({ op: "ask", code: step.code, claim: claim.current }, "number");
    setBusy(false);
    if ("lost" in a) setStep({ ...step, error: NO_SIGNAL });
    else if (a.error) setStep({ at: "ways", error: full(a.error) });
    else setStep({ at: "wait", name: a.name!, number: a.number!, claim: claim.current });
  };
  return (
    <>
      <PageHeader title={<>Sign in as <span className="wrap-anywhere">{step.name}</span>?</>} />
      <Panel>
        {step.error && <Notice tone="error" className="mb-4">{step.error}</Notice>}
        <p className="text-lg">Only if this is <b>your own account</b>, on your own other device. Did somebody else ask you to scan this? Then tap “No”: you would be putting your cards and messages into their account.</p>
        <div className="mt-5 flex flex-col gap-3">
          <Button size="lg" onClick={go} disabled={busy}>{busy ? "One moment…" : "Yes, it is mine"}</Button>
          <Button size="lg" variant="secondary" onClick={() => setStep({ at: "ways" })}>No</Button>
        </div>
      </Panel>
    </>
  );
}
function Wait({ step, setStep }: { step: Extract<Step, { at: "wait" }>; setStep: (s: Step) => void }) {
  const [lost, setLost] = useState(false), { claim } = step;
  useAwake();
  useEffect(() => {
    let over = false;
    const stop = poll(async () => {
      if (over) return;
      const a = await askGo<{ in: boolean }>({ op: "wait", claim }, "in");
      if (over) return;
      setLost("lost" in a);
      if ("lost" in a) return false;
      if (a.error) { over = true; setStep({ at: "ways", error: full(a.error) }); }
      // Loaded anew, with everything as the account sees it.
      else if (a.in) { over = true; location.replace("/"); }
    }, 2000);
    return () => { over = true; stop(); };
  }, [claim, setStep]);
  return (
    <>
      <PageHeader title="Type this number on your other device" />
      <Panel className="text-center">
        <p className="type-number text-[min(38vw,10rem)] leading-none" data-number>{step.number}</p>
        <p role="status" className="mt-4 text-lg">{lost ? "No signal. This goes on as soon as there is some." : <>Waiting for the device that showed the code. Then you are signed in as <b className="wrap-anywhere">{step.name}</b> here.</>}</p>
        <p className="mt-4 text-muted">Read this number to nobody else.</p>
      </Panel>
    </>
  );
}

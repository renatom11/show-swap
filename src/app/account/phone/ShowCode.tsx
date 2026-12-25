"use client";
// The phone that is signed in: shows a code, and types the number of the phone that used it. src/lib/data/ways-in.ts says why it is done this way.
import { useEffect, useRef, useState } from "react";
import { NO_SIGNAL, askGo, full } from "@/app/in/ask";
import { useAwake } from "@/components/awake";
import { ROUTES } from "@/components/routes";
import { QrCode } from "@/components/signs/QrCode";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Panel";
import type { PhoneNow } from "@/lib/data";
import { poll } from "@/lib/poll";
import { inFours } from "@/lib/ways-in/words";

type Step = { at: "start"; error?: string } | { at: "code"; code: string } | { at: "asked" } | { at: "yes" } | { at: "done" };

export function ShowCode() {
  const [step, setStep] = useState<Step>({ at: "start" }), [busy, setBusy] = useState(false);
  const show = async () => {
    setBusy(true);
    const a = await askGo<{ code: string }>({ op: "show" }, "code");
    setBusy(false);
    setStep("lost" in a ? { at: "start", error: NO_SIGNAL } : a.error ? { at: "start", error: full(a.error) } : { at: "code", code: a.code! });
  };
  const waits = step.at === "code" || step.at === "asked" || step.at === "yes";
  useEffect(() => {
    if (!waits) return;
    let over = false;
    const stop = poll(async () => {
      const a = await askGo<PhoneNow>({ op: "now" }, "state");
      if (over) return;
      if ("lost" in a) return false;
      if (a.error) return setStep({ at: "start", error: full(a.error) });
      setStep((s) => (s.at === "start" || s.at === "done" ? s
        : a.state === "none" ? { at: "start", error: s.at === "code" ? "Two minutes are over, so that code does not work any more." : "That took too long. Nobody was let in." }
          : a.state === "asked" && s.at === "code" ? { at: "asked" } : a.state === "done" ? { at: "done" } : s));
    }, 2000);
    return () => { over = true; stop(); };
  }, [waits]);

  if (step.at === "done") {
    return (
      <>
        <Notice tone="success">Done. The other phone is signed in as you.</Notice>
        <p className="mt-4">Borrowed? Sign out on it when you give it back. Forgot? “Sign out my other devices” on your account page does it from here.</p>
      </>
    );
  }
  if (step.at === "yes") return <p role="status" className="text-lg">That is the right number. The other phone signs in now…</p>;
  if (step.at === "asked") return <Asked setStep={setStep} />;
  if (step.at === "code") return <Code code={step.code} stop={() => { void askGo<PhoneNow>({ op: "say", number: "" }, "state"); setStep({ at: "start" }); }} />;
  return (
    <>
      {step.error && <Notice tone="error" className="mb-4">{step.error}</Notice>}
      <ol className="list-decimal space-y-1 pl-5">
        <li>Tap “Show the code” and scan it with the other phone.</li>
        <li>The other phone shows a number. Type it here.</li>
      </ol>
      <p className="mt-3"><b>Only for a phone in your own hand.</b> Whoever gets in this way can do everything you can: your cards, your case, your messages. Nobody from ShowSwap, a show or a table ever needs this code. Somebody helps at your table? Use “Someone helping today?” on My case, not this.</p>
      <Button size="lg" block className="mt-5" onClick={show} disabled={busy}>{busy ? "One moment…" : "Show the code"}</Button>
    </>
  );
}
function Code({ code, stop }: { code: string; stop: () => void }) {
  useAwake();
  return (
    <div className="text-center" data-code={code}>
      <p className="mb-3 text-lg font-bold">Scan this with the other phone’s camera</p>
      <QrCode value={`${location.origin}${ROUTES.getIn}#${code}`} label="Code to scan with the other phone" className="mx-auto w-full max-w-64 rounded-lg border border-line" />
      <p className="mt-4">No camera? Open <b className="wrap-anywhere">{location.host}<wbr />{ROUTES.getIn}</b> on it and type</p>
      <p className="type-number my-1 text-3xl tracking-[0.06em]" translate="no">{inFours(code)}</p>
      <p className="text-muted">It works for two minutes, for one phone.</p>
      <Button variant="secondary" className="mt-4" onClick={stop}>Stop</Button>
    </div>
  );
}
function Asked({ setStep }: { setStep: (s: Step) => void }) {
  const [number, setNumber] = useState(""), [busy, setBusy] = useState(false), [lost, setLost] = useState(false), field = useRef<HTMLInputElement>(null);
  useAwake();
  useEffect(() => { field.current?.focus(); }, []);
  const say = async (n: string) => {
    setBusy(true);
    const a = await askGo<PhoneNow>({ op: "say", number: n }, "state");
    setBusy(false);
    if ("lost" in a) return setLost(true);
    if (!n) return setStep({ at: "start", error: "Nobody was let in. If it was not your phone, somebody may have seen the code: turn your screen away from others and show a new one." });
    setStep(a.error ? { at: "start", error: full(a.error) } : { at: "yes" });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void say(number); }}>
      <p role="alert" className="type-title mb-3 text-xl">A phone wants to sign in as you</p>
      {lost && <Notice tone="error" className="mb-4">{NO_SIGNAL}</Notice>}
      <Input ref={field} label="The number on the phone in your hand" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" autoComplete="off" required pattern="[0-9]{2}" className="max-w-60" hint="Two digits. Does your phone show no number? Then it is somebody else’s phone: tap “No”." />
      <div className="mt-5 flex flex-col gap-3">
        <Button type="submit" size="lg" disabled={busy || number.length < 2}>{busy ? "One moment…" : "Let it in"}</Button>
        <Button size="lg" variant="secondary" onClick={() => say("")} disabled={busy}>No, that is not me</Button>
      </div>
    </form>
  );
}

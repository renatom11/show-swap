"use client";

import Link from "@/components/Link";
import { useRouter } from "next/navigation";
import { useRef, useState, type SyntheticEvent } from "react";
import { Button, Input, Notice } from "@/components/ui";
import { OffMap, offMap } from "../../_components/BoothField";
import { isThatYou, sameName } from "@/lib/paper-list";
import { startAction, type Start, type Started } from "./actions";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

/** Booth number, and for somebody without an account the three things an account needs. Nothing typed here is lost when the signal goes. */
export function StartForm({ slug, signedIn, minPassword, labels, given = { booth: "", name: "" }, booth = "", invite = "", me }: { /** The name of the account they are signed in with. */ me?: string; slug: string; signedIn: boolean; minPassword: number; /** On the show's map. */ labels?: string[]; /** What the invitation says: asked with one question, and to be changed. */ given?: { booth: string; name: string }; /** What the field for the number starts with. */ booth?: string; /** The code of that invitation. */ invite?: string }) {
  const router = useRouter();
  const [v, setV] = useState<Start>({ ...given, booth: given.booth || booth, invite, email: "", password: "" });
  const [told, setTold] = useState<Started>({}), [pending, setPending] = useState(false);
  // Another table has their name: from then on what stands in the field is the name they take.
  const [renames, setRenames] = useState(false), ask = isThatYou(given.booth, given.name), [other, setOther] = useState(false), busy = useRef(false);
  const field = (name: Exclude<keyof Start, "rename" | "invite">) => ({ name, value: v[name], onChange: (e: { target: { value: string } }) => setV((was) => ({ ...was, [name]: e.target.value })), error: told.field === name ? told.error : undefined });
  const go = async (input: Start) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setTold({});
    try {
      const r = await startAction(slug, renames ? { ...input, rename: true } : input);
      if (r.ok) { scrollTo(0, 0); return router.refresh(); }
      setTold(r);
      if (r.field === "name") setRenames(true);
    } catch {
      setTold({ error: "No signal. What you typed is still here: try again in a moment." });
    }
    busy.current = false;
    setPending(false);
  };
  // What the invitation did not say, what they want to change, and what was refused.
  const showBooth = other || !given.booth || told.field === "booth" || v.booth !== given.booth, showName = signedIn ? renames : other || !given.name || renames || told.field === "name";
  const as = signedIn && !renames ? me ?? "" : v.name;
  return (
    <form onSubmit={(e: SyntheticEvent) => { e.preventDefault(); void go(v); }} className="space-y-4">
      {told.error && !told.field && <Notice tone="error">{told.error}</Notice>}
      {ask && !other && (
        <div>
          <p className="type-title text-xl wrap-anywhere">{ask}</p>
          <button type="button" className={`${LINK} text-left`} onClick={() => setOther(true)}>No, or something is different</button>
        </div>
      )}
      {showBooth && <div>
        <Input label="Booth or table number" {...field("booth")} maxLength={20} placeholder="B14" autoCapitalize="characters" autoComplete="off" />
        <OffMap typed={offMap(v.booth, labels)} go="You can go on anyway." />
        {told.field === "booth" && (told.taken || told.free) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-4">
            <button type="button" className={LINK} disabled={pending} onClick={() => { const next = { ...v, booth: "" }; setV(next); void go(next); }}>Go on without a number</button>
            {told.taken && <Link href={told.taken} className={LINK}>See their table</Link>}
            {told.organizer && <Link href={`/inbox/new?organizer=${told.organizer}`} className={LINK}>Write to the organizer</Link>}
          </p>
        )}
      </div>}
      {showName && (
        <div>
          <Input label="Your name or your shop’s" {...field("name")} autoComplete="organization" required maxLength={80} hint={signedIn ? "This becomes your name on ShowSwap. You can change it under Account." : "It does not have to be your full name."} />
          {told.field === "name" && told.taken && <Link href={told.taken} className={LINK}>See their table</Link>}
          {told.field === "name" && told.organizer && <Link href={`/inbox/new?organizer=${told.organizer}`} className={LINK}>Write to the organizer</Link>}
        </div>
      )}
      {!signedIn && (
        <>
          <Input label="Email" {...field("email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required />
          <Input label="Password" {...field("password")} type="password" autoComplete="new-password" required minLength={minPassword} hint={`At least ${minPassword} characters. ShowSwap sends no email, so nobody can mail you a new password. You can write down a spare key afterwards, on your account page.`} />
        </>
      )}
      {invite && given.name && as.trim() && !sameName(given.name, as) && <p className="font-semibold wrap-anywhere" data-other-name>This invitation is for {given.name}. The organizer sees that you used it.</p>}
      <Button type="submit" block size="lg" disabled={pending} aria-busy={pending}>{pending ? "One moment…" : "Next: your cards"}</Button>
    </form>
  );
}

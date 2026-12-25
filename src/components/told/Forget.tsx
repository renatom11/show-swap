"use client";
// The two ways out of an account that are not in the menu. What they were told waits for them after signing out, and goes with a deleted account.
import { useEffect, useState } from "react";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { SubmitButton } from "@/components/ui";
import { forgetTold, notCopied } from "./kept";

export type Left = ReturnType<typeof notCopied>;
/** After the first tap on "Sign out", while amounts are on this phone and nowhere else. The second tap signs out. */
export function CopyFirst({ left, onClick, className }: { left: NonNullable<Left>; onClick?: () => void; className?: string }) {
  return (
    <p role="alert" className={className} data-copy-first>
      <b>{plural(left.count, "amount")} {left.count === 1 ? "is" : "are"} only on this phone.</b>{" "}
      <Link href={`/shows/${left.slug}/told`} onClick={onClick} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Copy the list</Link> first. {left.count === 1 ? "It waits" : "They wait"} here until you sign in again, but {left.count === 1 ? "goes" : "go"} if somebody else signs in on this phone.
    </p>
  );
}
export function SignOut({ action }: { action: () => Promise<void> }) {
  const [left, setLeft] = useState<Left>(null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const now = left ? null : notCopied();
        if (now) { e.preventDefault(); setLeft(now); }
      }}
    >
      {left && <CopyFirst left={left} className="mb-3" />}
      <SubmitButton variant="secondary" pendingLabel="Signing out…">{left ? "Sign out anyway" : "Sign out"}</SubmitButton>
    </form>
  );
}
export function Forget() {
  useEffect(() => forgetTold(), []);
  return null;
}

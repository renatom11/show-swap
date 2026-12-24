"use client";
// The two ways out of an account that are not in the menu: what they were told goes with them.
import { useEffect } from "react";
import { SubmitButton } from "@/components/ui";
import { forgetTold } from "./kept";

export function SignOut({ action }: { action: () => Promise<void> }) {
  return (
    <form action={action} onSubmit={() => { if (navigator.onLine) forgetTold(); }}>
      <SubmitButton variant="secondary" pendingLabel="Signing out…">Sign out</SubmitButton>
    </form>
  );
}
export function Forget() {
  useEffect(() => forgetTold(), []);
  return null;
}

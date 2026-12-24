"use client";

import { useActionState } from "react";
import { Input, Notice, SubmitButton } from "@/components/ui";
import { signInAction, type SignInState } from "./actions";

export function SignInForm({ next, email, instead }: { next: string; /** Filled in already, for the demo accounts. */ email?: string; /** Somebody is signed in and has been told that this ends it. */ instead?: boolean }) {
  const [state, action] = useActionState<SignInState, FormData>(signInAction, {});
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      {instead && <input type="hidden" name="instead" value="1" />}
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <Input
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        required
        defaultValue={state.values?.email ?? email}
        error={state.errors?.email}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state.errors?.password}
      />
      <SubmitButton block size="lg" pendingLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

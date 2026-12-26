"use client";

import { useActionState } from "react";
import { Input, Notice, SubmitButton } from "@/components/ui";
import { signUpAction, type SignUpState } from "./actions";

export function SignUpForm({ next, minPassword }: { next: string; minPassword: number }) {
  const [state, action] = useActionState<SignUpState, FormData>(signUpAction, {});
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      {state.message && <Notice tone="error">{state.message}</Notice>}
      <Input
        label="Name"
        name="name"
        autoComplete="name"
        required
        maxLength={80}
        hint="Your name, or your shop’s name if you vend. It does not have to be your full name."
        defaultValue={state.values?.name}
        error={state.errors?.name}
      />
      <Input
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        required
        hint="Vendors, organizers and visitors never see it."
        defaultValue={state.values?.email}
        error={state.errors?.email}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={minPassword}
        hint={`At least ${minPassword} characters. ShowSwap sends no email, so nobody can mail you a new password. You can write down a spare key afterwards, on your account page.`}
        // It is never sent back, so the field is empty now: said, and not left to be found out.
        error={state.errors?.password ?? (state.values ? "Type your password again. We don’t keep what you typed" : undefined)}
      />
      <SubmitButton block size="lg" pendingLabel="Creating your account…">Create account</SubmitButton>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Button, Input, Notice, SubmitButton, Textarea } from "@/components/ui";
import { updateProfileAction, type ProfileState } from "./actions";

export function ProfileForm({ name, bio }: { name: string; bio: string }) {
  const [state, action] = useActionState<ProfileState, FormData>(updateProfileAction, {});
  const v = state.values ?? { name, bio };
  return (
    <form action={action} className="space-y-5">
      {state.message && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
      {state.organizer && <Button href={`/inbox/new?organizer=${state.organizer}`} variant="secondary">Write to the organizer</Button>}
      <Input
        label="Name"
        name="name"
        defaultValue={v.name}
        required
        maxLength={80}
        autoComplete="name"
        hint="Your name or your shop’s name. It’s on your case and your messages."
        error={state.errors?.name}
      />
      <Textarea
        label="About you"
        optional
        name="bio"
        defaultValue={v.bio}
        maxLength={500}
        rows={4}
        hint="What you sell or collect. Vendors: this shows on your case."
        error={state.errors?.bio}
      />
      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
    </form>
  );
}

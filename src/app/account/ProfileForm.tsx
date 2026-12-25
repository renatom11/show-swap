"use client";

import { useActionState } from "react";
import { Button, Input, Notice, SubmitButton, Textarea } from "@/components/ui";
import { updateProfileAction, type ProfileState } from "./actions";

export function ProfileForm({ name, bio, channel, sites }: { name: string; bio: string; /** Null: they have no table to show it at. */ channel: string | null; /** Where a channel may be. */ sites: string }) {
  const [state, action] = useActionState<ProfileState, FormData>(updateProfileAction, {});
  const v = state.values ?? { name, bio, channel: channel ?? "" };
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
      {channel !== null && (
        <Input
          label="Your channel" optional name="channel" type="text" inputMode="url" defaultValue={v.channel ?? ""} maxLength={300} autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="whatnot.com/user/yourname" hint={`One link on your case: ${sites}.`} error={state.errors?.channel}
        />
      )}
      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
    </form>
  );
}

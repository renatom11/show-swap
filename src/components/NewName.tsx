import { ActionForm } from "@/app/cards/_components/ActionForm";
import { newNameAction } from "@/app/my-shows/[slug]/organizer-actions";
import { Input, SubmitButton } from "@/components/ui";
import type { NameAsk } from "@/lib/data";

/** The owner of a table whose name is from before the rules: why, and a field for another one. Nothing else at their table changes. */
export const NewName = ({ ask, name }: { ask: NameAsk; name: string }) => (
  <section aria-label="Your name" className="mb-4 rounded-xl border-2 border-line-strong p-4" data-new-name>
    <h2 className="type-title text-lg">{ask.off ? "Please choose another name" : "Is this name right?"}</h2>
    <p className="mt-1 mb-3 wrap-anywhere">{ask.text}. {ask.hidden ? "Until your table has a booth number or cards, or another name, it is not in the list that visitors read." : ask.off ? "Your cards, holds and messages are as they were." : "Until you change it, it stays as it is."}</p>
    <ActionForm action={newNameAction} className="space-y-3">
      <Input label="Your name or your shop’s" name="name" defaultValue={name} required maxLength={80} autoComplete="off" />
      <SubmitButton pendingLabel="Saving…">Save the name</SubmitButton>
    </ActionForm>
  </section>
);

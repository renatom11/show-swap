import { ActionForm } from "@/app/cards/_components/ActionForm";
import { missingListAction } from "@/app/sets/actions";
import { Input, SubmitButton, Textarea } from "@/components/ui";

/** For a set ShowSwap knows nothing about: what somebody is missing, in their own numbers. */
export function MissingList({ name, className }: { name?: string; className?: string }) {
  return (
    <ActionForm action={missingListAction} className={className ?? "space-y-4"}>
      <Input label="Set" name="name" required maxLength={80} defaultValue={name} placeholder="Evolving Skies" autoComplete="off" />
      <Textarea label="Numbers you are missing" name="numbers" required rows={2} maxLength={20_000} placeholder="4, 17, 23-30" hint="Type them, or paste your list." />
      <SubmitButton pendingLabel="Saving…">Save my list</SubmitButton>
    </ActionForm>
  );
}

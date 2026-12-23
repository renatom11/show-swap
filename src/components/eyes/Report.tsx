import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { FormState } from "@/app/cards/_lib/options";
import { SubmitButton } from "@/components/ui";

/** "Report this", with one more tap before anything disappears. */
export function Report({ action, what, label = "Report this" }: { label?: string; action: (prev: FormState, form: FormData) => Promise<FormState>; what: string }) {
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 w-fit items-center text-muted underline underline-offset-4">{label}</summary>
      <p className="mb-2">{what} disappears for everybody at once. It cannot be undone.</p>
      <ActionForm action={action}><SubmitButton variant="danger" size="sm" pendingLabel="Hiding it…">Report and hide it</SubmitButton></ActionForm>
    </details>
  );
}

import { Input, SubmitButton, Textarea } from "@/components/ui";
import { ActionForm } from "../../cards/_components/ActionForm";
import { joinShowAction } from "../actions";

export interface JoinFormProps {
  showId: number;
  showName: string;
}
export function JoinForm({ showId, showName }: JoinFormProps) {
  return (
    <ActionForm action={joinShowAction.bind(null, showId)} className="space-y-4">
      <Input
        label="Booth or table number" name="booth" optional maxLength={20} placeholder="B14" autoCapitalize="characters" autoComplete="off"
        hint="Leave it empty if you do not have one yet. It shows as “TBA” and you can add it later."
      />
      <Textarea
        label="What you are bringing" name="blurb" optional maxLength={300} rows={2}
        placeholder="Vintage Pokemon, modern basketball slabs. Always buying collections."
        hint="One or two lines people see next to your name."
      />
      <SubmitButton pendingLabel="Joining…">Join {showName} as a vendor</SubmitButton>
    </ActionForm>
  );
}

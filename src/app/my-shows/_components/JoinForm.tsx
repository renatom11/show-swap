import { SubmitButton, Textarea } from "@/components/ui";
import { getShowMap } from "@/lib/data";
import { ActionForm } from "../../cards/_components/ActionForm";
import { joinShowAction } from "../actions";
import { BoothField } from "./BoothField";

export interface JoinFormProps {
  showId: number;
  showName: string;
}
export function JoinForm({ showId, showName }: JoinFormProps) {
  return (
    <ActionForm action={joinShowAction.bind(null, showId)} className="space-y-4">
      <BoothField
        labels={getShowMap(showId)?.booths.map((b) => b.label)}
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

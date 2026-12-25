import { SubmitButton } from "@/components/ui";
import { getShowMap } from "@/lib/data";
import { ActionForm } from "../../cards/_components/ActionForm";
import { joinShowAction } from "../actions";
import { BoothField } from "./BoothField";
import { LineField } from "./LineField";

export interface JoinFormProps {
  showId: number;
}
export function JoinForm({ showId }: JoinFormProps) {
  return (
    <ActionForm action={joinShowAction.bind(null, showId)} className="space-y-4">
      <BoothField
        labels={getShowMap(showId)?.booths.map((b) => b.label)}
        hint="Leave it empty if you do not have one yet. It shows as “TBA” and you can add it later."
      />
      <LineField hint="One line next to your name. It can come later." />
      <SubmitButton pendingLabel="Joining…" block>Join the show</SubmitButton>
    </ActionForm>
  );
}

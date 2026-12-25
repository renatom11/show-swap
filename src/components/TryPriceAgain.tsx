import { ActionForm } from "@/app/cards/_components/ActionForm";
import { tryPriceAgain } from "@/app/_lib/price-again";
import { SubmitButton } from "@/components/ui";

/** Next to "has not answered yet". One of the two says which card: theirs, or one in a case that everybody can see. */
export const TryPriceAgain = ({ cardId = 0, showCardId = 0 }: { cardId?: number; showCardId?: number }) => (
  <ActionForm action={tryPriceAgain.bind(null, cardId, showCardId)} className="mt-2">
    <SubmitButton variant="secondary" size="sm" pendingLabel="Asking…">Try again</SubmitButton>
  </ActionForm>
);

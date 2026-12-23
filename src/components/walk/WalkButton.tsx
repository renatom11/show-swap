import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { saveToWalkAction } from "@/app/shows/[slug]/walk/actions";
import { SubmitButton } from "@/components/ui";

export interface WalkButtonProps {
  showCardId: number;
  /** For screen readers, who hear a page full of these. */
  name: string;
  slug: string;
  /** From walkOverview: added by hand, on the walk for another reason, or not on it. */
  on?: "saved" | "listed";
  className?: string;
}

/** "Add to my walk". A card that is on it anyway, from the want list or a reservation, says so instead. */
export function WalkButton({ showCardId, name, slug, on, className }: WalkButtonProps) {
  if (on === "listed") {
    return <Link href={`/shows/${slug}/walk`} className="inline-flex min-h-10 items-center text-sm font-bold underline decoration-2 underline-offset-4">On my walk</Link>;
  }
  return (
    <ActionForm action={saveToWalkAction.bind(null, showCardId, on !== "saved")} className={className}>
      <SubmitButton variant={on ? "ghost" : "secondary"} size="sm" pendingLabel={on ? "Taking it off…" : "Adding…"} className={on ? "px-0!" : ""}>
        {on ? "On my walk: take off" : "Add to my walk"}<span className="sr-only">: {name}</span>
      </SubmitButton>
    </ActionForm>
  );
}

import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { putOutAction } from "@/app/handover/actions";
import { SubmitButton } from "@/components/ui";
import type { PutOutPlace } from "@/lib/data";

/** For somebody with a table at the show where they got it: one tap and it is in their case. `of`: their card, or a deal whose card they have not added yet. */
export function PutOut({ place, of, name, lead, className }: { place: PutOutPlace; of: number | string; name: string; lead?: string; className?: string }) {
  if (place.out === "gone") return null;
  if (place.out) {
    return (
      <p className={className}>
        {place.out === "on_floor" ? "It is out on your table." : place.out === "behind_case" ? "It is in your case, behind the table." : "It is in your case, as not at the show."}{" "}
        <Link href={`/my-shows/${place.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Open my case</Link>
      </p>
    );
  }
  return (
    <ActionForm action={putOutAction.bind(null, of)} className={className}>
      <p className="font-bold wrap-anywhere">{lead ?? `Put it out at ${place.show_name}`}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <SubmitButton name="location" value="on_floor" pendingLabel="Putting it out…">On the floor<span className="sr-only">: {name}</span></SubmitButton>
        <SubmitButton name="location" value="behind_case" variant="secondary" pendingLabel="Putting it out…">Behind the case<span className="sr-only">: {name}</span></SubmitButton>
      </div>
      {place.pc && <p className="mt-2 text-sm text-muted">You marked it as not for sale. It will say so in your case until you change that.</p>}
    </ActionForm>
  );
}

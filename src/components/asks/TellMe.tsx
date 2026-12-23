import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { tellMeAction } from "@/app/wants/tell";
import { ROUTES } from "@/components/routes";
import { Button, SubmitButton } from "@/components/ui";
import { watchedAsk } from "@/lib/data";
import type { User } from "@/lib/types";

export interface TellMeProps {
  q: string;
  user: User | null;
  /** Only this show, or null for any show. */
  showId: number | null;
  /** This page with the search in it: where signing in returns to. */
  here: string;
}
/** The one thing to do about a search nobody can answer. It is a want list entry; this is its short form. */
export function TellMe({ q, user, showId, here }: TellMeProps) {
  if (!user) return <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(here)}`}>Sign in to be told if one turns up</Button>;
  const want = watchedAsk(user.id, q, showId);
  if (want) {
    return (
      <p role="status" className="w-full rounded-lg bg-sale-bg px-4 py-3 font-semibold text-sale-fg">
        We’ll tell you, with the booth number, when a vendor puts one out.{" "}
        <Link href={`${ROUTES.wants}?edit=${want.id}#want-${want.id}`} className="underline underline-offset-4">Set a grade or stop it on your want list</Link>
      </p>
    );
  }
  return (
    <ActionForm action={tellMeAction.bind(null, q, showId)}>
      <SubmitButton pendingLabel="Saving…">Tell me if one turns up</SubmitButton>
    </ActionForm>
  );
}

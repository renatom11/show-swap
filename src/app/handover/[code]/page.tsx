import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { withWordAlong } from "@/components/word/with-word";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { MissingNote } from "@/components/missing/MissingNote";
import { Passport } from "@/components/passport/Passport";
import { ROUTES } from "@/components/routes";
import { Button, Notice, SubmitButton } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { publicPassport, noticesForCards, readHandover, sawMissing } from "@/lib/data";
import { takeCardAction } from "../actions";
import { HandoverCodeForm } from "../HandoverCodeForm";
import { KeepCards } from "../KeepCards";
import { waitingHolds } from "../holds";

type Props = { params: Promise<{ code: string }> };

// The address holds a code for one card, for a few minutes.
export const metadata: Metadata = { title: "A card for you", robots: { index: false }, referrer: "no-referrer" };

async function TakeCardPage({ params }: Props) {
  const { code } = await params;
  const user = await getCurrentUser();
  const r = readHandover(code, { userId: user?.id ?? null, holds: (await waitingHolds()).map((h) => h.hold) });
  if (!r.ok) {
    return (
      <div className="page-narrow">
        <h1 className="type-display text-heading">{r.why === "taken" ? "Already picked up" : r.why === "own" ? "Your own code" : r.why === "off" ? "Not handed over" : "That code does not work"}</h1>
        <Notice className="mt-4 mb-6">{r.message}</Notice>
        {r.why === "own" ? <Button href={ROUTES.myShows}>My table</Button> : r.why !== "wait" && <HandoverCodeForm />}
      </div>
    );
  }
  if (r.state === "yours") redirect(`/cards/${r.card_id}/arrived`);
  const { entry, from } = r.offer;
  const next = `?next=${encodeURIComponent(`${ROUTES.handover}/${r.offer.code}`)}`;
  const passport = publicPassport(entry.id, undefined, entry.lent > 0);
  const notice = noticesForCards(user?.id ?? 0, [entry.id]).get(entry.id);
  if (notice && user) sawMissing(user.id, [notice.id]);
  return (
    <div className="page-narrow">
      <p className="font-bold wrap-anywhere">{r.state === "kept" ? "Kept for you" : `${from}${entry.booth && `, booth ${entry.booth}`}, is handing you this card`}</p>
      <h1 className="type-display mt-1 text-4xl wrap-anywhere">{entry.name}</h1>
      <p className="mt-1.5 text-muted wrap-anywhere">{[cardGradeLine(entry), cardSetLine(entry)].filter(Boolean).join(" · ")}</p>
      <div className="felt mt-5 rounded-xl border-4 border-line-strong p-5"><div className="mx-auto max-w-44"><CardFace card={entry} /></div></div>
      {notice && <MissingNote notice={notice} noLink={!user} className="mt-5" />}
      <div className="mt-5">
        {r.state === "kept" ? (
          user ? <KeepCards /> : (
            <>
              <p className="text-lg">It is kept for you for 24 hours. Your cards need a home first:</p>
              <div className="mt-4 grid gap-3">
                <Button href={ROUTES.signUp + next} size="lg" block>Create an account</Button>
                <Button href={ROUTES.signIn + next} size="lg" variant="secondary" block>I have one, sign in</Button>
              </div>
            </>
          )
        ) : (
          <ActionForm action={takeCardAction.bind(null, r.offer.code)}>
            <SubmitButton size="lg" block pendingLabel="Adding…">{user ? "Add it to my cards" : "Get this card"}</SubmitButton>
            <p className="mt-3 text-sm text-muted">
              {user ? "Nothing to type: the set, number, grade, cert and photo come along." : "It is kept for you on this phone while you sign in or make an account. The set, number, grade, cert and photo come along."}
            </p>
          </ActionForm>
        )}
      </div>
      {passport && passport.pages.length > 0 && <Passport passport={passport} className="mt-8" />}
    </div>
  );
}

export default withWordAlong(TakeCardPage);

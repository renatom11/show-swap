import Link from "next/link";
import { giveBackAction, nameInPassportsAction, undoHandoverAction } from "@/app/handover/actions";
import { Passport } from "@/components/passport/Passport";
import { Notice, SubmitButton } from "@/components/ui";
import { backMarks, cardJourney, getPassport, returnAsk } from "@/lib/data";
import type { Card } from "@/lib/types";
import { ActionForm } from "./ActionForm";

const LINK = "inline min-h-11! px-0! font-bold underline decoration-2 underline-offset-4 text-[#22241f]! hover:bg-transparent!";

/** The owner's view: the public passport, their own name in it, and giving a card back. */
export function PassportPanel({ card, userId, className }: { card: Card; userId: number; className?: string }) {
  const passport = getPassport(card.id);
  if (!passport) return card.quantity > 1 ? <p className={`text-sm text-muted ${className ?? ""}`}>A passport belongs to one card. This entry stands for {card.quantity}, so each copy gets its own when you hand it over.</p> : null;
  const { from, named } = cardJourney(userId, card.id), deal = from ? returnAsk(userId, card.id) : null;
  const gave = deal?.gave.join(" and "), many = (deal?.gave.length ?? 0) > 1;
  return (
    <Passport passport={passport} className={className}>
      <div className="mt-4 space-y-1 border-t border-current/15 pt-3 text-sm">
        <p>Anyone who opens this card at a show can read this. It never says what was paid.</p>
        <ActionForm action={nameInPassportsAction.bind(null, !named)}>
          <span>You are {named ? "named in every passport you are part of." : "“a collector” in it."} </span>
          <SubmitButton variant="ghost" size="sm" className={LINK} pendingLabel="Saving…">{named ? "Take my name out" : "Put my name in"}</SubmitButton>
        </ActionForm>
        {deal?.said ? <p className="font-bold">You say that you gave this card back. {deal.left ? "Nobody can answer any more." : `${deal.who} is asked whether they have it again.`}</p> : from?.can_give_back && (
          <ActionForm action={giveBackAction.bind(null, card.id)}>
            <span>{from.name[0].toUpperCase() + from.name.slice(1)} handed you this{from.show_name && ` at ${from.show_name}`}. Not yours after all? </span>
            {/* What they gave for it does not come back with it, so that is said first. Opened without a script too. */}
            {deal ? (
              <details data-give-back>
                <summary className="min-h-11 w-fit cursor-pointer py-2.5 font-bold underline decoration-2 underline-offset-4">Give it back</summary>
                <p className="wrap-anywhere"><b>Only when {deal.who} has the card in their hands again.</b> {deal.left ? "This person has left ShowSwap and cannot answer. It is marked as given back in My cards, and nobody can sell it." : `${deal.who} is asked whether they have it again. Only their yes makes it theirs. Until then nobody can sell it.`}</p>
                <p className="mt-2 wrap-anywhere">
                  {gave && <b>Your {gave} {many ? "do" : "does"} not come back with this. </b>}Everybody in the trade reads on its page what you say here, and when.
                </p>
                <SubmitButton variant="secondary" size="sm" className="mt-3" pendingLabel="Giving it back…">Yes, I gave it back</SubmitButton>
              </details>
            ) : <SubmitButton variant="ghost" size="sm" className={LINK} pendingLabel="Giving it back…">Give it back</SubmitButton>}
          </ActionForm>
        )}
      </div>
    </Passport>
  );
}

/** Instead of the edit form, for a card that went to somebody else. */
export function HandedOver({ card, userId }: { card: Card; userId: number }) {
  const { gone } = cardJourney(userId, card.id);
  const passport = getPassport(card.id), asked = backMarks(userId, [card.id]).get(card.id); // then it is answered on the trade
  if (!gone) return null;
  return (
    <>
      <p className="text-lg">You handed this card over{gone.show_name && ` at ${gone.show_name}`}. It is in its new owner’s collection now, and this is your record of it. It is left out when you import again.</p>
      {asked ? <Notice className="mt-4"><b>{asked.words}.</b> Nobody can sell it until you say whether you have it again. <Link href={asked.href} className="font-bold underline underline-offset-4">Open the trade</Link></Notice> : <ActionForm action={undoHandoverAction.bind(null, gone.handover_id, gone.can_take_back ? "back" : "again")} className="mt-4">
        <SubmitButton variant="secondary" pendingLabel="Saving…">{gone.can_take_back ? "That was a mistake, take it back" : "I have it again"}</SubmitButton>
      </ActionForm>}
      {passport && <Passport passport={passport} className="mt-6" />}
    </>
  );
}

import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { finishWantsAction } from "@/app/handover/actions";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Passport } from "@/components/passport/Passport";
import { ROUTES } from "@/components/routes";
import { Button, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { addCardsAction } from "@/app/my-shows/actions";
import { arrival, caseForArrival, getCard, getPassport } from "@/lib/data";
import { ActionForm } from "../../_components/ActionForm";
import { toId, type RouteProps } from "../../_lib/options";

export const metadata: Metadata = { title: "Now in your cards" };

export default async function ArrivedPage({ params, searchParams }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/cards/${id}/arrived`);
  const card = getCard(toId(id) ?? 0);
  if (!card || card.owner_id !== user.id || card.quantity < 1) notFound();
  const { fills, wants, others } = arrival(user.id, card.id);
  const passport = getPassport(card.id), table = caseForArrival(user.id, card.id);
  return (
    <div className="page-narrow">
      <h1 className="type-display text-4xl">Now in your cards</h1>
      <div className="felt mt-5 flex flex-wrap items-center gap-4 rounded-xl border-4 border-line-strong p-4">
        <div className="stamp-land w-24 shrink-0"><CardFace card={card} compact /></div>
        <div className="min-w-0 flex-1 basis-40">
          <p className="type-title text-2xl wrap-anywhere">{card.name}</p>
          <p className="mt-1 text-sm wrap-anywhere">{[cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {table && (
        <ActionForm action={addCardsAction.bind(null, table.id)} className="mt-5">
          <input type="hidden" name="card" value={card.id} /><input type="hidden" name="location" value="on_floor" />
          <SubmitButton size="lg" className="w-full" pendingLabel="Putting it in…">Put it in my case at {table.name}</SubmitButton>
        </ActionForm>
      )}
      <div className="mt-5 space-y-3">
        {fills.map((f) => (
          <Link key={f.set_id} href={`${ROUTES.sets}/${f.set_id}`} className="block rounded-xl border-2 border-ink bg-surface p-4 hover:bg-sunken">
            <span className="type-title block text-xl wrap-anywhere">It fills #{f.number} in your {f.name}</span>
            <span className="mt-0.5 block text-muted">{f.missing ? `${plural(f.missing, "card")} to go. See the set.` : "That was the last one. The set is complete."}</span>
          </Link>
        ))}
        {wants.length > 0 && (
          <ActionForm action={finishWantsAction.bind(null, card.id, wants.map((w) => w.id))} className="rounded-xl border border-line bg-surface p-4">
            <p className="font-bold wrap-anywhere">You were looking for {wants.map((w) => `“${w.query}”`).join(" and ")}. Found it?</p>
            <SubmitButton variant="secondary" className="mt-3" pendingLabel="Taking it off…">Take {wants.length === 1 ? "it" : "them"} off my want list</SubmitButton>
          </ActionForm>
        )}
        {(await searchParams).found && !wants.length && <p role="status" className="rounded-xl bg-sale-bg p-4 font-bold text-sale-fg">Off your want list. No more alerts for it.</p>}
        {others > 0 && (
          <p className="rounded-xl border border-line bg-surface p-4">
            You had {others === 1 ? "one of these" : `${others} of these`} already. This one is listed on its own, because its passport belongs to this copy.
          </p>
        )}
      </div>
      {passport && <Passport passport={passport} className="mt-6" />}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button href={ROUTES.myCards} variant={table ? "secondary" : undefined}>My cards</Button>
        <Button href={`/cards/${card.id}`} variant="secondary">Open this card</Button>
      </div>
    </div>
  );
}

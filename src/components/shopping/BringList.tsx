import { HallForm } from "./HallForm";
import { bringNextAction } from "@/app/my-shows/[slug]/buy/actions";
import { CardRow } from "@/components/CardTile";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { Notice, Panel, SubmitButton } from "@/components/ui";
import { getMyCard, type Find, type OwnFind } from "@/lib/data";
import type { Show } from "@/lib/types";
import { whyText } from "./words";

export interface BringListProps { finds: readonly Find<OwnFind>[]; room: Show; next: Show; page: "buy" | "recap" }
/** The vendor's own cards that the next crowd wants and that are not in that case yet: one tap each. */
export function BringList({ finds, room, next, page }: BringListProps) {
  const button = (c: OwnFind, small: boolean) => (
    <HallForm action={bringNextAction.bind(null, room.id, next.id, c.id, page)}>
      <SubmitButton size="sm" variant={small ? "secondary" : "primary"} pendingLabel="Adding…">Bring it<span className="sr-only">: {[c.name, cardGradeLine(c)].filter(Boolean).join(" ")} to {next.name}</span></SubmitButton>
    </HallForm>
  );
  return (
    <Panel padded={false} className="overflow-hidden">
      <ul className="divide-y divide-line">
        {finds.map((f) => (
          <li key={f.pick.card.id}>
            <CardRow card={f.pick.card} value={f.pick.value} href={`/cards/${f.pick.card.id}`} actions={button(f.pick.card, false)} className="pb-2" />
            <p className="px-3 pb-3 text-sm md:px-4 md:pl-19">
              <b>{f.people} people are after {f.pick.card.show_card_id ? "it" : "one"}.</b>{" "}
              <span className="text-muted">{whyText(f.ways)} {f.pick.card.show_card_id ? `Your case for ${next.name} says it stays home.` : "It isn’t in your case for that show."}</span>
            </p>
            {f.others.length > 0 && (
              <details className="border-t border-line">
                <summary className="flex min-h-11 items-center px-3 text-sm font-bold md:px-4 md:pl-19">Or bring another of yours</summary>
                <ul className="divide-y divide-line border-t border-line">
                  {f.others.map((o) => (
                    <li key={o.card.id} className="flex items-center gap-3 px-3 py-2 md:px-4 md:pl-19">
                      <span className="min-w-0 flex-1 text-sm"><b>{o.card.name}</b> <span className="text-muted">{[cardGradeLine(o.card), cardSetLine(o.card)].filter(Boolean).join(" · ")}. {o.people} people.</span></span>
                      {button(o.card, true)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Says what the last tap on "Bring it" did. */
export function BroughtNotice({ userId, cardId, told, next }: { userId: number; cardId: number | undefined; told: number; next: Show | null }) {
  if (!cardId || !next) return null;
  let name: string;
  try {
    name = getMyCard(userId, cardId).name;
  } catch {
    return null;
  }
  return (
    <Notice tone="success" className="mb-6">
      {name} is in your case for {next.name}.{told > 0 && ` ${told} people who want one have an alert about it.`}
    </Notice>
  );
}

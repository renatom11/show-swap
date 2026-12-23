import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CardFace } from "@/components/CardFace";
import { Report } from "@/components/Report";
import { Badge, Button, Panel, SubmitButton } from "@/components/ui";
import type { NightTableCard, Tablemate } from "@/lib/data";
import { blockMateAction, emptyAction, foundAction, goneAction } from "./actions";

const TINY = "min-h-11 cursor-pointer px-1 text-sm font-bold underline underline-offset-4";
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cards that matter between the two, one line each. */
function Cards({ title, cards, showId, own }: { title: string; cards: NightTableCard[]; showId: number; own?: boolean }) {
  if (!cards.length) return null;
  const line = (c: NightTableCard) => (own
    ? { want: "On their want list", set: "Fills a hole in a set of theirs", near: "Close to something on their want list" }[c.why]
    : { want: `You want “${c.mine}”`, set: `Missing from your ${c.mine}`, near: `Close to your want “${c.mine}”` }[c.why]);
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-sm font-bold text-muted">{title}</h4>
      <ul className="space-y-2">
        {cards.slice(0, 6).map((c) => (
          <li key={c.card_id} className="flex min-w-0 flex-wrap items-start gap-x-3">
            <span className="w-9 shrink-0"><CardFace card={c.face} compact /></span>
            <span className="min-w-0 flex-1 basis-24 leading-snug">
              <span className="block font-bold wrap-anywhere">{c.title}</span>
              <span className="block text-sm text-muted wrap-anywhere">{line(c)}</span>
            </span>
            {own ? <ActionForm action={goneAction.bind(null, showId, c.card_id)}><button type="submit" className={TINY} aria-label={`${c.title} is gone, take it off tonight’s list`}>It’s gone</button></ActionForm>
              : c.want_id !== null && c.why === "want" && <ActionForm action={foundAction.bind(null, c.want_id)}><button type="submit" className={TINY} aria-label={`I have got one. Pause my want “${c.mine}”`}>Got one</button></ActionForm>}
          </li>
        ))}
      </ul>
      {cards.length > 6 && <p className="mt-1 text-sm text-muted">And {cards.length - 6} more. Ask to see the binder.</p>}
    </div>
  );
}

export function Tablemates({ mates, showId }: { mates: Tablemate[]; showId: number }) {
  return (
    <ul className="space-y-3">
      {mates.map((m) => (
        <Panel as="li" key={m.person_id}>
          <h3 className="type-title text-xl wrap-anywhere">{m.name}{m.guests > 0 && <span className="text-base font-normal text-muted"> and {m.guests === 1 ? "a friend" : `${m.guests} friends`}</span>}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-2">
            {m.level === 3 && !m.friend && <Badge tone="trade">A trade both ways</Badge>}
            {m.friend && <Badge>You came together</Badge>}
            {m.met && !m.friend && <Badge>You have met tonight</Badge>}
          </p>
          <p className="mt-1">{m.reason ? `${upper(m.reason)}.` : m.friend ? "" : "Nothing on your lists matches. Ask to see the binder."}</p>
          {(m.theirs.length > 0 || m.mine.length > 0) && (
            <div className="mt-3 grid gap-4 border-t border-line pt-3 md:grid-cols-2">
              <Cards title="In their binder" cards={m.theirs} showId={showId} />
              <Cards title="In yours" cards={m.mine} showId={showId} own />
            </div>
          )}
          {m.deal && <Button href={m.deal} variant="secondary" size="sm" className="mt-3">Propose a trade in ShowSwap</Button>}
          {!m.friend && (
            <details className="mt-2 text-sm">
              <summary className="flex min-h-11 w-fit cursor-pointer items-center text-muted underline underline-offset-4">Something is not right</summary>
              <ActionForm action={emptyAction.bind(null, showId, m.person_id)} className="mb-3"><SubmitButton size="sm" variant="secondary" pendingLabel="One moment…">This chair is empty</SubmitButton></ActionForm>
              <KeepAway id={m.person_id} name={m.name} />
            </details>
          )}
        </Panel>
      ))}
    </ul>
  );
}

/** Block and report, by the name of the evening. Also for a day afterwards. */
export function KeepAway({ id, name }: { id: number; name: string }) {
  return (
    <>
      <p className="mb-2">Blocked, you are never seated together again, and neither can write to the other or propose a trade. If you share a table now, you get another one if there is a chair. {name} is not told.</p>
      <ActionForm action={blockMateAction.bind(null, id)}><SubmitButton size="sm" variant="danger" pendingLabel="Blocking…">Block {name}</SubmitButton></ActionForm>
      <Report kind="night_person" id={id} label={`Report ${name}`} />
    </>
  );
}

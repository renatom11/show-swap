import Link from "@/components/Link";
import type { ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Notice, Select, SubmitButton } from "@/components/ui";
import type { LotCard, LotPage, MarketValues, SplitView } from "@/lib/data";
import { splitAction } from "../actions";
import { ShareValue } from "./ShareValue";

const TONE = { ask: "bg-reserved-bg text-reserved-fg", wait: "bg-sunken", on: "bg-sale-bg text-sale-fg", done: "bg-trade-bg text-trade-fg" };
const WORDS = ["", "One other person", "Two other people", "Three other people"];

function Frame({ tone, title, text, children }: { tone: keyof typeof TONE; title: ReactNode; text: ReactNode; children?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
      <div className={cx("px-4 py-3", TONE[tone])}>
        <h2 className="type-title text-xl wrap-anywhere">{title}</h2>
        <p className="font-semibold wrap-anywhere">{text}</p>
      </div>
      {children && <div className="p-4">{children}</div>}
    </section>
  );
}

/** The lot as one row of blocks: yours, theirs, nobody's. Numbers only: this is what is shown before everybody has said yes. */
function Blocks({ s }: { s: NonNullable<SplitView["counts"]> }) {
  const parts: [number, string, string][] = [
    [s.get, "bg-primary", "yours"],
    [s.size - s.get - s.left, "bg-ink", s.others === 1 ? "for the other person" : "for the others"],
    [s.left, "border-2 border-dashed border-line-strong", "nobody has claimed"],
  ];
  return (
    <div>
      <div aria-hidden="true" className="flex flex-wrap gap-1">
        {parts.flatMap(([n, look]) => Array.from({ length: n }, (_, i) => <span key={`${look}${i}`} className={cx("h-9 w-6.5 rounded-sm", look)} />))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.filter(([n]) => n > 0).map(([n, look, text]) => (
          <li key={text} className="flex items-center gap-1.5"><span aria-hidden="true" className={cx("h-4 w-3 rounded-[2px]", look)} /><b className="tabular-nums">{n}</b> {text}</li>
        ))}
      </ul>
    </div>
  );
}

export function SplitPanel({ page, split: s, values, times }: { page: LotPage; split: SplitView; values: MarketValues; times: { value: string; label: string }[] }) {
  const { lot, show } = page;
  const act = splitAction.bind(null, s.id);
  const c = s.counts!;

  if (s.status === "off") {
    return <Notice>Your group for this lot is off: {s.ended_text}.</Notice>;
  }
  if (s.status === "asking") {
    const waiting = s.my_answer === "yes";
    return (
      <Frame
        tone={waiting ? "wait" : "ask"}
        title={waiting ? `${s.yes} of ${s.size} have said yes` : "Want to split it?"}
        text={waiting ? `The others can answer until ${s.answer_by}. Nothing is held yet.` : `You want ${plural(c.want, "card")} of this lot. ${WORDS[c.others]} ${c.others === 1 ? "wants" : "want"} ${c.rest ? `${c.rest} of the rest` : "part of it too"}.`}
      >
        <Blocks s={c} />
        {c.get < c.want && <p className="mt-3 text-sm">You would get {c.get} of the {c.want} you want: somebody else wants the others too.</p>}
        <p className="mt-3 text-sm text-muted">
          Who the others are, and who gets which card, is shown once everybody has said yes. Until then nobody is told that it is you.
        </p>
        <ActionForm action={act} className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            {!waiting && <SubmitButton name="op" value="yes" className="flex-1" pendingLabel="Saying yes…">I’m in</SubmitButton>}
            <SubmitButton name="op" value="no" variant={waiting ? "ghost" : "secondary"} className={waiting ? "px-1!" : undefined}>{waiting ? "Take my yes back" : "Not for me"}</SubmitButton>
          </div>
          {!waiting && <p className="mt-2 text-sm text-muted">Answer by {s.answer_by}. A yes is not a purchase: you meet at the table and settle it there.</p>}
        </ActionForm>
      </Frame>
    );
  }

  const byId = new Map(lot.cards.map((x) => [x.id, x]));
  const cards = (ids: readonly number[]) => ids.flatMap((i) => byId.get(i) ?? []);
  const me = s.people.find((p) => p.me)!;
  const others = s.people.filter((p) => !p.me);
  const place = lot.booth ? `booth ${lot.booth}, ${lot.vendor_name}` : `${lot.vendor_name}’s table`;
  const done = s.status === "done";
  const asked = s.swaps.filter((x) => !others.every((o) => o.id !== x.from));
  const offered = s.swaps.find((x) => x.from === me.id);

  return (
    <Frame
      tone={done ? "done" : "on"}
      title={done ? "The lot is yours to share out" : `Everybody is in: ${s.when}`}
      text={done ? "Take your cards, and settle between you what is left." : `Meet at ${place}. ${s.status === "held" ? "The whole lot is held for you." : `${lot.vendor_name} has been asked to hold it.`}`}
    >
      {done && (s.to_add > 0 ? (
        <ActionForm action={act} className="mb-5"><SubmitButton name="op" value="claim" block pendingLabel="Adding…">Add my {plural(s.to_add, "card")} to my collection</SubmitButton></ActionForm>
      ) : s.added > 0 && <p className="mb-5 font-bold">Your {plural(s.added, "card")} {s.added === 1 ? "is" : "are"} in <Link href="/cards" className="underline decoration-2 underline-offset-4">your collection</Link>.</p>)}

      {asked.map((x) => (
        <div key={x.from} className="mb-4 rounded-lg border-2 border-ink p-3">
          <p><b>{x.from_name}</b> would swap <b className="wrap-anywhere">{byId.get(x.give)?.title}</b> for your <b className="wrap-anywhere">{byId.get(x.get)?.title}</b>.</p>
          <ActionForm action={act} className="mt-2">
            <input type="hidden" name="from" value={x.from} /><input type="hidden" name="give" value={x.give} /><input type="hidden" name="get" value={x.get} />
            <div className="flex flex-wrap gap-2"><SubmitButton size="sm" name="op" value="swap-yes">Swap</SubmitButton><SubmitButton size="sm" variant="secondary" name="op" value="swap-no">Keep mine</SubmitButton></div>
          </ActionForm>
        </div>
      ))}

      <h3 className="type-title text-lg">You get {me.cards.length ? plural(me.cards.length, "card") : "no card yet"}</h3>
      <ShareValue cards={cards(me.cards)} values={values} />
      <ul className="mt-2 divide-y divide-line">
        {cards(me.cards).map((card) => (
          <li key={card.id} className="py-2">
            <CardLine card={card} />
            {!done && (
              <details className="mt-1">
                <summary aria-label={`Pass or swap ${card.title}`} className="flex min-h-11 w-fit items-center text-sm font-bold underline decoration-line-strong decoration-2 underline-offset-4">Pass or swap</summary>
                <ActionForm action={act} className="pb-2">
                  <input type="hidden" name="card" value={card.id} />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select aria-label={`What to do with ${card.title}`} name="to" className="min-w-0 flex-1">
                      {others.map((o) => <option key={o.id} value={`give:${o.id}`}>Give it to {o.name}</option>)}
                      <option value="give:0">I don’t want it after all</option>
                      {others.filter((o) => o.cards.length).map((o) => (
                        <optgroup key={o.id} label={`Ask ${o.name} to swap for`}>
                          {cards(o.cards).map((t) => <option key={t.id} value={`swap:${t.id}`}>{t.title}</option>)}
                        </optgroup>
                      ))}
                    </Select>
                    <SubmitButton name="op" value="move" variant="secondary">Do it</SubmitButton>
                  </div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
      {offered && (
        <ActionForm action={act} className="mt-2 rounded-lg bg-sunken p-3">
          <p className="text-sm">You asked {offered.to_name} to swap {byId.get(offered.get)?.title} for your {byId.get(offered.give)?.title}. <SubmitButton size="sm" variant="ghost" name="op" value="swap-back" className="min-h-8! px-1!">Take it back</SubmitButton></p>
        </ActionForm>
      )}

      {others.map((o) => (
        <div key={o.id} className="mt-5 border-t border-line pt-4">
          <h3 className="type-title text-lg wrap-anywhere">{o.name} gets {o.cards.length ? plural(o.cards.length, "card") : "no card yet"}</h3>
          <ShareValue cards={cards(o.cards)} values={values} />
          <ul className="mt-2 space-y-2">{cards(o.cards).map((card) => <li key={card.id}><CardLine card={card} /></li>)}</ul>
        </div>
      ))}
      {s.left.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="type-title text-lg">{plural(s.left.length, "card")} nobody has claimed</h3>
          <p className="text-sm text-muted">{done ? "Settle at the table who takes them." : "Take one now, or decide at the table."}</p>
          <ul className="mt-2 space-y-2">
            {cards(s.left).map((card) => (
              <li key={card.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1"><CardLine card={card} /></div>
                {!done && <ActionForm action={act}><input type="hidden" name="card" value={card.id} /><SubmitButton size="sm" variant="secondary" name="op" value="take"><span>Take it<span className="sr-only">: {card.title}</span></span></SubmitButton></ActionForm>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-5 border-t border-line pt-4 text-sm text-muted">Market values are for reference. What the lot costs is asked at the table, and what each of you pays is settled there.</p>

      {!done && (
        <>
          <details className="mt-3">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Another time, or not coming</summary>
            <ActionForm action={act} className="mt-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Select label="Meet at" name="when" key={s.choice} defaultValue={times.some((t) => t.value === s.choice) ? s.choice : ""} className="min-w-0 flex-1">
                  {!times.some((t) => t.value === s.choice) && <option value="">{s.when}</option>}
                  {times.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </Select>
                <SubmitButton name="op" value="time" variant="secondary">Change it for everybody</SubmitButton>
              </div>
            </ActionForm>
            <ActionForm action={act} className="mt-4">
              <SubmitButton name="op" value="no" variant="danger" size="sm">I can’t make it</SubmitButton>
              <p className="mt-1.5 text-sm text-muted">The group ends for everybody and nothing stays on hold. ShowSwap looks for new people for the others.</p>
            </ActionForm>
          </details>
          <p className="mt-2"><Link href={`/shows/${show.slug}/walk`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">It is on your walk</Link></p>
        </>
      )}
    </Frame>
  );
}

export function CardLine({ card }: { card: LotCard }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {card.entry && <div className="w-10 shrink-0"><CardFace card={card.entry} compact /></div>}
      <p className="min-w-0 text-sm font-semibold wrap-anywhere">{card.title}</p>
    </div>
  );
}

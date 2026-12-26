import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cx } from "@/components/cx";
import { LoopRing, LoopSentence } from "@/components/loops/LoopRing";
import { MissingNote } from "@/components/missing/MissingNote";
import { SubmitButton } from "@/components/ui";
import { AddDealCard } from "@/components/passport/AddDealCard";
import { Cert } from "@/components/Cert";
import { Compare, SETTLED, WRONG_NO, WRONG_YES, notAgreed, wrongAsk } from "@/components/Compare";
import { Disagree } from "@/components/Disagree";
import type { DealCard, LoopView } from "@/lib/data";
import type { Show } from "@/lib/types";
import { NOT_COUNTED, NOT_SWAPPED, THEY_HAVE, YES_SWAPPED, askThem } from "@/app/trades/_lib/state";
import { EVEN_OUT } from "@/app/trades/_components/TradeSide";
import { loopAction } from "./actions";

const BAND = { asked: "bg-reserved-bg text-reserved-fg", agreed: "bg-sale-bg text-sale-fg", waiting: "bg-sunken", done: "bg-trade-bg text-trade-fg" };

/** One loop: what goes round, how fair it is, where it would meet, and the one or two things the viewer can do. */
export function LoopPanel({ loop: l, show, me, deals }: { loop: LoopView; show: Show; me: number; deals: DealCard[] }) {
  const { slug } = show, r = l.record, off = !r && l.status === "off" && l.certs.length > 0;
  // Agreed, and they have said that their card went. Or somebody else has, and they are asked.
  const said = l.status === "agreed" && !l.can_finish, asked = l.can_finish && l.says !== "";
  const size = l.people.length;
  const others = size - 1;
  const notice = l.people[others].gives.missing;
  const act = loopAction.bind(null, show.id, { id: l.id, key: l.key });
  const get = [{ name: l.people[others].gives.name, cert: l.certs[others]?.cert ?? null }];
  const table = l.meet && (l.meet.me ? "your table" : `${l.meet.booth ? `booth ${l.meet.booth}, ` : ""}${l.meet.vendor_name}`);
  const mine = l.people[0], cases = mine.booth !== null;
  const band =
    r ? { tone: BAND.waiting, title: r.split ? "Not counted" : r.answers.some((a) => a.said === "yes") ? "Not counted yet" : "Not swapped", text: r.split ? NOT_COUNTED : "" } :
    off ? { tone: BAND.waiting, title: "Stopped", text: l.ended_text } :
    said ? { tone: BAND.asked, title: "You say you swapped", text: l.left.length && !l.wrong.standing ? askThem(...l.left) : "" }
    : asked ? { tone: BAND.asked, title: `${l.says} says you swapped the cards`, text: "Is that right? You can answer below." }
    : l.status === "agreed" ? { tone: BAND.agreed, title: `Everyone is in${l.meet?.when ? `: ${l.meet.when}` : ""}`, text: table ? `Meet at ${table}.` : "" }
    : l.status === "open" && l.mine ? { tone: BAND.waiting, title: `${l.yes} of ${size} have said yes`, text: `The rest can answer until ${l.answer_by}. Nothing is held yet.` }
    : l.status === "open" ? { tone: BAND.asked, title: l.yes === others ? "Only your yes is missing" : `${l.yes} of ${size} have said yes`, text: `Answer by ${l.answer_by}.` }
    : null;
  return (
    <article id={l.id === null ? undefined : `loop-${l.id}`} className="min-w-0 overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
      {band && (
        <div className={cx("px-4 py-2.5", band.tone)}>
          <h3 className="type-title text-lg">{band.title}</h3>
          {band.text && <p className="text-sm font-semibold wrap-anywhere">{band.text}</p>}
        </div>
      )}
      <div className="p-4">
        {r && (
          <div className="mb-5">
            <Disagree people={size} show={show} me={me} answers={r.answers} left={l.gone} split={r.split} agreed={r.split && l.wrong.agreed} asked={!r.mine} graded={l.certs.some((c) => c.cert !== null)}
              still={r.still && { label: STILL, does: cases ? "your card is on sale again in your case." : "your card counts as yours again in My cards." }}>
              <Change loop={l} act={act} />
            </Disagree>
            {!r.split && <Change loop={l} act={act} className="mt-3" />}
          </div>
        )}
        {l.out.standing && (
          <div className="mb-5">
            <Disagree people={size} show={show} me={me} answers={l.outAnswers} split out={l.out} left={l.gone} graded={l.certs.some((c) => c.cert !== null)}>
              <Whose loop={l} act={act} />
            </Disagree>
          </div>
        )}
        {l.wrong.standing && (
          <div className="mb-5">
            <Disagree people={size} show={show} me={me} answers={l.wrongAnswers} split wrong={l.wrong} agreed={l.wrong.agreed} left={l.gone} graded={l.certs.some((c) => c.cert !== null)} back={l.back.standing ? <Back loop={l} /> : undefined} denied={l.back.denied}>
              <Wrong loop={l} get={get} act={act} />
            </Disagree>
          </div>
        )}
        {!band && <h3 className="sr-only">{size === 2 ? "Straight swap" : "Three-way trade"} for {l.people[others].gives.name}</h3>}
        <LoopRing people={l.people}>{size === 2 ? "Straight swap" : "Three-way trade"}</LoopRing>
        <LoopSentence people={l.people} titles={l.people.map((p) => p.gives.title)} className="mt-4 leading-snug wrap-anywhere" />
        {l.certs.some((c) => c.cert !== null) && (
          <ul className="mt-3 divide-y divide-line border-y border-line" aria-label="Cert numbers">
            {l.people.map((p, i) => (
              <li key={i} className="py-2.5">
                <span className="block font-bold wrap-anywhere">{p.gives.title}</span>
                <span className="block text-sm wrap-anywhere">{p.me ? "You give it" : `${p.name} gives it`} to {l.people[(i + 1) % size].me ? "you" : l.people[(i + 1) % size].name}</span>
                {l.certs[i]?.cert != null && <Cert grader={l.certs[i].grader} cert={l.certs[i].cert!} />}
              </li>
            ))}
          </ul>
        )}
        {!r && !off && <p className="mt-2 text-sm text-muted">
          {l.balance.lines.join(" ")}{!l.balance.even && ` ${EVEN_OUT}`}
        </p>}
        {!band && table && <p className="mt-2 text-sm text-muted">You would {size === 3 && "all "}meet at <b className="text-ink">{table}</b>{size === 3 && !l.meet!.me && ", who has the most valuable card in it"}.</p>}
        {l.status === "agreed" && !said && !asked && (
          <p className="mt-3 font-bold">
            Bring your {l.people[0].gives.name}.{" "}
            {l.meet && !l.meet.me && <Link href={`/shows/${slug}/walk`} className="underline decoration-2 underline-offset-4">It is on your walk</Link>}
          </p>
        )}
        {notice && l.status !== "done" && !r && !off && <MissingNote notice={notice} named className="mt-4" />}
        {(said || r) && <AddDealCard cards={deals} className="mt-4" />}
        {asked && <p className="mt-3 text-sm">Your {l.people[0].gives.name} counts as yours until you say yes.</p>}
        {off && !l.out.standing && <div className="mt-4"><Disagree people={size} show={show} me={me} answers={l.outAnswers} split={false} graded={false} /></div>}
        {off && !l.out.standing && l.out.ask && <Whose loop={l} act={act} />}
        {l.can_finish && <Compare get={get} className="mt-3 text-sm" />}
        {!said && !r && !off && <ActionForm action={act} className="mt-4">
          <div className="flex flex-wrap gap-2">
            {l.can_finish && <SubmitButton name="op" value="done" className="flex-1" pendingLabel="Marking…">{asked ? YES_SWAPPED : "Cards swapped"}</SubmitButton>}
            {(l.status === "found" || (l.status === "open" && !l.mine)) && <SubmitButton name="op" value="yes" className="flex-1" pendingLabel="Saying yes…">I’m in</SubmitButton>}
            {l.status === "agreed" ? <Sure label={asked ? NOT_SWAPPED : "Stop this trade"} text={asked ? "Say that you did not swap? Everybody in it hears it, and the trade ends." : "Stop this trade? Everybody in it hears it at once, and the cards are no longer held."} yes={asked ? "Yes, say so" : "Yes, stop it"} />
            : <SubmitButton name="op" value="no" variant={l.status === "found" || !l.mine ? "secondary" : "ghost"} className={l.status === "found" || !l.mine ? undefined : "px-1!"}>
              {l.status === "open" && l.mine ? "Take my yes back" : "Not for me"}
            </SubmitButton>}
          </div>
          {l.can_finish && !asked && <p className="mt-2 text-sm text-muted">Tap “Cards swapped” once everything has gone round. Your card is marked traded then, and the others are asked too.</p>}
        </ActionForm>}
        {!l.wrong.standing && l.wrongAnswers.length > 0 && <div className="mt-4"><Disagree people={size} show={show} me={me} answers={l.wrongAnswers} split={false} graded={false} /></div>}
        {!l.wrong.standing && l.wrong.ask && <Wrong loop={l} get={get} act={act} />}
      </div>
    </article>
  );
}

const STILL = "I still have it";
/** After somebody's no: each can still answer, or change their answer, for their own card. */
function Change({ loop: { record }, act, className }: { loop: LoopView; act: Parameters<typeof ActionForm>[0]["action"]; className?: string }) {
  if (!record) return null;
  const { mine, still } = record;
  return (
    <ActionForm action={act} className={className}>
      <div className="flex flex-wrap gap-2">
        {mine === "yes" ? <SubmitButton name="op" value="back" variant="secondary">{still ? STILL : "We did not swap"}</SubmitButton>
          : <SubmitButton name="op" value="did" variant="secondary">{mine ? "We did swap after all" : YES_SWAPPED}</SubmitButton>}
        {!mine && <SubmitButton name="op" value="did_not" variant="ghost">{NOT_SWAPPED}</SubmitButton>}
      </div>
      {mine !== "yes" && <p className="mt-1 text-sm text-muted">With a yes your card is marked traded.</p>}
    </ActionForm>
  );
}

/** After a stop: whose card is with whom. Each answers for their own card, and for the one that they were to get. */
function Whose({ loop: { out, people }, act }: { loop: LoopView; act: Parameters<typeof ActionForm>[0]["action"] }) {
  if (!out.mine && out.asked === null && !out.ask) return null;
  const giver = people[people.length - 1].name;
  return (
    <ActionForm action={act} className="space-y-3">
      {out.mine && <SubmitButton name="op" value="got_back" variant="secondary">I have it back</SubmitButton>}
      {out.asked !== null && (
        <div>
          {(out.mine || people.length > 2) && <p className="mb-1 text-sm">Do you have {giver}’s card?</p>}
          <div className="flex flex-wrap gap-2">
            {out.asked !== "yes" && <SubmitButton name="op" value="have_it" variant="secondary">Yes, I have it</SubmitButton>}
            {out.asked !== "no" && <SubmitButton name="op" value="have_not" variant="ghost">No, I do not have it</SubmitButton>}
          </div>
        </div>
      )}
      {out.ask && (
        <div data-they-have>
          <p className="mb-1 text-sm">{`Does ${people[1].name} have your card already?`}</p>
          <SubmitButton name="op" value="they_have" variant="secondary">{THEY_HAVE.one}</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

/** "I gave it back": whose it was is asked, and only their yes brings it home. */
function Back({ loop: { back: { mine, asked } } }: { loop: LoopView }) {
  return (
    <span className="block space-y-3">
      {asked && <span className="block"><b>{asked.who} says that your {asked.title} was given back. Do you have it again?</b> {asked.no ? "You said no. If that was wrong, or it is so by now, say yes here." : "Say yes only with it in your hand. Until then it stays marked traded, and nobody can sell it."}</span>}
      {mine && <span className="block"><b>You say that you gave {mine.title} back.</b> {mine.no ? `${mine.who} says no.` : mine.left ? "This person has left ShowSwap and cannot answer." : `${mine.who} is asked. Only their yes makes it so.`}</span>}
      {!asked && !mine && <span className="block">Somebody in this trade says that a card was given back. Whoever gave it is asked whether they have it again.</span>}
    </span>
  );
}

/** After a yes: each speaks of the card they got, and answers for the one they gave. */
function Wrong({ loop: { wrong, people, back }, get, act }: { loop: LoopView; get: { name: string; cert: string | null }[]; act: Parameters<typeof ActionForm>[0]["action"] }) {
  if (!wrong.mine && wrong.asked === null && !wrong.ask && !back.mine && !back.asked) return null;
  const sure = wrongAsk(get, people.slice(1).map((p) => p.name).join(" and "));
  return (
    <ActionForm action={act} className="space-y-3">
      {back.asked && (
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="op" value="have_again" variant="secondary">Yes, I have it again</SubmitButton>
          {!back.asked.no && <SubmitButton name="op" value="not_again" variant="ghost">No, I do not have it</SubmitButton>}
        </div>
      )}
      {back.mine && <SubmitButton name="op" value="claim_off" variant="secondary">Take back what I said</SubmitButton>}
      {wrong.mine && !back.mine && <SubmitButton name="op" value="settled" variant="secondary">{SETTLED}</SubmitButton>}
      {wrong.asked !== null && (
        <div>
          {(wrong.mine || people.length > 2) && <p className="mb-1 text-sm">{`Did you give ${people[1].name} another card?`}</p>}
          <div className="flex flex-wrap gap-2">
            {wrong.asked !== "yes" && <SubmitButton name="op" value="wrong_yes" variant="secondary">{WRONG_YES}</SubmitButton>}
            {wrong.asked !== "no" && <SubmitButton name="op" value="wrong_no" variant="ghost">{WRONG_NO}</SubmitButton>}
          </div>
        </div>
      )}
      {wrong.ask && <Sure label={notAgreed(get)} text={people.length > 2 ? sure.text.replace("hears it and can answer", "hear it and can answer") : sure.text} yes={sure.yes} op="wrong" />}
    </ActionForm>
  );
}

/** It ends something for everybody, and one tap can be a slip: opened first, also without a script. */
function Sure({ label, text, yes, op = "no" }: { label: string; text: string; yes: string; op?: string }) {
  return (
    <details className="w-full">
      <summary className="min-h-11 w-fit cursor-pointer py-2.5 font-bold underline decoration-2 underline-offset-4">{label}</summary>
      <p className="mb-3 mt-1 font-bold wrap-anywhere">{text}</p>
      <SubmitButton name="op" value={op} variant="secondary">{yes}</SubmitButton>
    </details>
  );
}

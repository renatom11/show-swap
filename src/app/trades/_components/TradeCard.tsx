import { Fragment, type ReactNode } from "react";
import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { YesNo } from "@/components/icons";
import { plural } from "@/components/format";
import { Badge, type BadgeTone } from "@/components/ui";
import { NotWho } from "@/components/NotWho";
import { AddDealCard } from "@/components/passport/AddDealCard";
import { Cert } from "@/components/Cert";
import { Compare, SETTLED, WRONG_NO, WRONG_YES, notAgreed, wrongAsk } from "@/components/Compare";
import { Disagree } from "@/components/Disagree";
import { MissingNote } from "@/components/missing/MissingNote";
import { getShow, handedOverIds, noticesForCards, saidEnough, sawMissing, wentOf, type DealCard, type MarketValues, type TradeCard as TradeCardData, type TradeView } from "@/lib/data";
import { timeAgo } from "@/app/inbox/_lib/time";
import { NOT_SWAPPED, THEY_HAVE, YES_SWAPPED, askThem, tradeState, waitsForYes } from "../_lib/state";
import { TradeActions, type TradeOp } from "./TradeActions";
import { GivesMore, ReferenceNote, SideTotal, TradeCardRow } from "./TradeSide";

const BAND: Record<BadgeTone, string> = {
  neutral: "bg-neutral-bg text-neutral-fg",
  sale: "bg-sale-bg text-sale-fg",
  trade: "bg-trade-bg text-trade-fg",
  both: "bg-both-bg text-both-fg",
  pc: "bg-pc-bg text-pc-fg",
  reserved: "bg-reserved-bg text-reserved-fg",
  sold: "bg-sold-bg text-sold-fg",
};

const stillHave = (n: number) => (n === 1 ? "I still have it" : "I still have them");
function opsFor(t: TradeView): TradeOp[] {
  if (t.status === "pending") {
    if (t.i_proposed) return [{ op: "withdraw", label: "Take this back", ask: { text: `Take this trade back? ${t.other_name} can no longer say yes to it.`, yes: "Yes, take it back", no: "No, leave it" } }];
    return [
      ...(t.blocker ? [] : [{ op: "accept", label: "Accept", variant: "primary" } as const]),
      { op: "decline", label: "Decline" },
    ];
  }
  const stop: TradeOp = { op: "cancel", label: "Stop this trade", variant: "ghost", ask: { text: `Stop this trade? ${t.other_name} hears it at once, and the cards are no longer held.`, yes: "Yes, stop it", no: "No, keep the trade" } };
  // The vendor said no to "We swapped the cards". Either can put it right.
  if (t.split && t.says !== "no") {
    if (t.i_am_vendor) return t.status === "accepted" ? [{ op: "complete", label: YES_SWAPPED }, stop] : [];
    return [{ op: "unsay", label: "We did not swap" }, ...(t.status !== "accepted" ? [] : saidEnough(t.id) ? [stop] : [{ op: "swapped", label: "We swapped the cards", variant: "ghost" } as const, stop])];
  }
  if (t.status === "accepted") {
    if (t.says === "yes") return t.i_am_vendor ? [{ op: "complete", label: YES_SWAPPED, variant: "primary" }, { op: "not_yet", label: NOT_SWAPPED, variant: "ghost" }] : [{ op: "unsay", label: "Take that back" }];
    return [
      // After the vendor's second no nobody is asked again.
      ...(t.i_am_vendor ? [{ op: "complete", label: "Trade done", variant: "primary" } as const] : saidEnough(t.id) ? [] : [{ op: "swapped", label: "We swapped the cards" } as const]),
      stop,
    ];
  }
  // The vendor alone said that it is done. The words are those of a hold ("That wasn’t me").
  const mine = t.give.length > 1, { out } = t;
  if (out.mine) return [{ op: "got_back", label: mine ? "I have them back" : "I have it back" }];
  if (out.asked !== null) {
    const it = t.get.length > 1 ? "them" : "it", yes: TradeOp = { op: "have_it", label: `Yes, I have ${it}` }, no: TradeOp = { op: "have_not", label: `No, I do not have ${it}`, variant: "ghost" };
    return out.asked === "yes" ? [no] : out.asked === "no" ? [yes] : [yes, no];
  }
  if (out.ask) return [{ op: "they_have", label: mine ? THEY_HAVE.many : THEY_HAVE.one }];
  if (t.i_am_vendor) return t.split ? [{ op: "back", label: t.still ? stillHave(t.still) : "We did not swap" }, ...(t.stands ? [] : [{ op: "stands", label: "We did swap", variant: "ghost" } as const])] : [];
  if (t.added || t.gave.any) return [];
  if (t.status === "completed") return [...(t.unsaid ? [{ op: "did", label: YES_SWAPPED, variant: "primary" } as const] : []), { op: "did_not", label: NOT_SWAPPED, variant: "ghost" }];
  return t.split ? [{ op: "did", label: "We did swap after all", variant: "ghost" }] : [];
}

/** After a yes, about the card they got. Beside the buttons of the trade: it changes nothing there. */
function wrongOps(t: TradeView): TradeOp[] {
  const { wrong, gave: g, get, give, other_name } = t, it = get.length > 1 ? "them" : "it", own = give.length > 1 ? "them" : "it";
  const yes: TradeOp = { op: "wrong_yes", label: WRONG_YES }, no: TradeOp = { op: "wrong_no", label: WRONG_NO };
  // What comes home by the yes, and what does not by saying that the other card went back.
  const theirs = g.out.theirs.length ? `${list(g.out.theirs)} then ${g.out.theirs.length > 1 ? "count" : "counts"} as ${other_name}’s again, not as yours, and the trade counts no more.` : "The trade then counts no more.";
  const swapped = !t.says && !t.i_am_vendor ? " With this you also say that you swapped the cards." : "", stays = g.out.mine.length ? ` Your ${list(g.out.mine)} ${g.out.mine.length > 1 ? "do" : "does"} not come back with this.` : "";
  const again: TradeOp | null = g.asked && (g.asked.kind === "both" ? { op: "have_again", label: "Yes, we both have our own", ask: { text: `Say that you both have your own cards again? ${theirs}`, yes: "Yes, we both have", no: "No, leave it" } } : { op: "have_again", label: `Yes, I have ${own} again` });
  return [
    ...(again ? [again] : []),
    ...(g.asked && !g.asked.no ? [{ op: "not_again", label: g.asked.kind === "both" ? "No, we do not" : `No, I do not have ${own}` } as const] : []),
    ...((wrong.mine && !g.mine && !g.asked) || g.can.settle ? [{ op: "settled", label: SETTLED } as const] : []),
    ...(g.can.own ? [{ op: "have_own", label: `I have my ${list(g.out.mine)} again` } as const] : []),
    ...(g.can.gave ? [{ op: "gave_back", label: `I gave ${it} back`, ask: { text: `Say that you gave ${list(g.out.theirs)} back?${t.left ? "" : ` ${other_name} is asked whether they have ${it} again.`} Until then nobody can sell ${it}.${stays}${swapped}`, yes: `Yes, I gave ${it} back`, no: "No, leave it" } } as const] : []),
    ...(g.can.both && !g.asked ? [{ op: "both_back", label: "We both have our own again", ask: { text: `Say that you both have your own cards again? ${other_name} is asked. Only with their yes the trade counts no more.${swapped}`, yes: "Yes, we both have", no: "No, leave it" } } as const] : []),
    ...(g.mine ? [{ op: "claim_off", label: "Take back what I said", variant: "ghost" } as const] : []),
    ...(wrong.asked === null || (g.any && wrong.asked) ? [] : wrong.asked === "yes" ? [no] : wrong.asked === "no" ? [yes] : [yes, no]),
    ...(wrong.ask ? [{ op: "wrong", label: notAgreed(get), variant: "ghost", ask: wrongAsk(get, other_name, wrong.last) } as const] : []),
  ];
}
const list = (names: readonly string[]) => names.join(" and ");
/** Whether the cards are back: who says what, and what is asked. Nothing here is a fact before the other one has said yes. */
function backText(t: TradeView): ReactNode {
  const { gave: g, other_name: who } = t, mine = list(g.out.mine), theirs = list(g.out.theirs), many = g.out.mine.length > 1, it = many ? "them" : "it";
  const stays = g.out.mine.length > 0 && !t.left && <> Your {mine} {many ? "stay" : "stays"} marked traded until {who} says that {many ? "they were" : "it was"} given back, and you say yes.</>;
  if (g.asked) {
    const cards = list(g.asked.cards), n = g.asked.cards.length;
    return (
      <>
        <b>{g.asked.kind === "gave" ? `${who} says that your ${cards} ${n > 1 ? "were" : "was"} given back.` : n || !g.home.mine ? `${who} says that you both have your own cards again.` : `${who} says that they have their ${theirs} again too.`} {n ? `Do you have your ${cards} again?` : "Is that right?"}</b>{" "}
        {g.asked.no ? "You said no. If that was wrong, or it is so by now, say yes here." : n > 0 ? `Say yes only with ${n > 1 ? "them" : "it"} in your hand. Until then ${n > 1 ? "they stay" : "it stays"} marked traded, and nobody can sell ${n > 1 ? "them" : "it"}.` : "Until you say yes the trade counts."}
      </>
    );
  }
  if (g.mine) return (
    <>
      <b>{g.mine.kind === "gave" ? `You say that you gave ${theirs} back.` : "You say that you both have your own cards again."}</b>{" "}
      {g.mine.no ? `${who} says no.` : t.left ? "This person has left ShowSwap and cannot answer." : `${who} is asked. Only their yes makes it so.`}{g.mine.kind === "gave" ? stays : !t.left && " Until then the trade counts."}
    </>
  );
  if (g.home.mine) return <><b>You have your own again.</b> {g.out.theirs.length > 0 && !t.left && <>Did you give {theirs} back too? Then say so here.</>}</>;
  return <><b>{who} has their own again.</b>{t.left ? "" : ` Do you have your ${mine} again? If you both have your own, say so here, and ${who} is asked.`}{t.left && g.out.mine.length > 0 && ` If you have your ${mine} again, say so here. Then ${it} ${many ? "count" : "counts"} as yours.`}</>;
}

export interface TradeCardProps {
  trade: TradeView;
  /** Whoever is looking. */
  me: number;
  values: MarketValues;
  /** Link to the conversation: for pages that list trades outside of it. Such a page says once where the values come from. */
  threadLink?: boolean;
  /** What a finished trade brought the viewer. */
  deals?: readonly DealCard[];
}
/** One version of a trade: its state, what each side gives, and what the viewer can do next. */
export function TradeCard({ trade: t, me, values, threadLink, deals = [] }: TradeCardProps) {
  const state = tradeState(t);
  // In its thread the card comes right under the name at the top, on the list of trades under a heading of its own.
  const level = threadLink ? "h3" : "h2";
  const ops = opsFor(t);
  const canCounter = t.status === "pending" && !t.i_proposed && !t.show_over;
  const given = t.status === "completed" && !t.i_am_vendor && !t.unsaid ? t.give.flatMap((c) => c.card_id ?? []) : [];
  // What went is marked at once. Trades from before that was so left the cards listed.
  const went = wentOf(me, given), gone = t.give.filter((c) => c.card_id !== null && went.get(c.card_id)?.as);
  const stillListed = given.length - handedOverIds(given).size - gone.length;
  const open = t.status === "pending" || t.status === "accepted";
  const coming = open ? t.get.flatMap((c) => c.card_id ?? []) : [];
  const notices = [...noticesForCards(me, coming).values()];
  sawMissing(me, notices.map((n) => n.id));
  const valueOf = (c: TradeCardData) => (c.card_id === null ? null : values[c.card_id]);
  const kind = t.version > 1 ? "Counter-offer" : "Trade proposal";
  const panel = t.split || t.out.standing;
  const graded = [...t.give, ...t.get].some((c) => c.cert !== null);
  const buttons = (ops.length > 0 || canCounter || threadLink) && (
    <TradeActions
      tradeId={t.id}
      ops={ops}
      counterHref={canCounter ? `/trades/new?counter=${t.id}` : undefined}
      threadHref={threadLink ? `/inbox/${t.thread_id}` : undefined}
      otherName={t.other_name}
      blocked={!!t.blocker}
    />
  );
  const back = t.gave.standing ? backText(t) : undefined;
  const wrongButtons = wrongOps(t).length > 0 && <TradeActions tradeId={t.id} ops={wrongOps(t)} otherName={t.other_name} blocked={false} />;
  const body = (
    <div className="@container space-y-4 p-4">
      {(panel || t.back) && (
        <Disagree people={2} show={t.show && getShow(t.show.id)} me={me} answers={t.answers} split={panel} out={t.out.standing ? t.out : undefined} graded={graded} level={level} left={t.left} agreed={t.split && t.wrong.agreed} still={t.still > 0 && { label: stillHave(t.still), does: `your ${t.still === 1 ? "card is" : "cards are"} on sale again in your case.` }}>{panel && buttons}</Disagree>
      )}
      {t.wrong.standing && <Disagree people={2} show={t.show && getShow(t.show.id)} me={me} answers={t.answers} split wrong={t.wrong} agreed={t.wrong.agreed} back={back} denied={!!(t.gave.mine?.no || t.gave.asked?.no)} left={t.left} graded={graded} level={level}>{wrongButtons}</Disagree>}
      <div className="grid gap-5 @xl:grid-cols-2 @xl:gap-6">
        <Side level={level} mine title="You give" cards={t.give} trade={t} values={values} />
        <Side level={level} title="You get" cards={t.get} trade={t} values={values} />
      </div>
      {t.taken_out.length > 0 && <p className="text-sm wrap-anywhere"><b>Taken out since the last version:</b> {t.taken_out.join(", ")}</p>}
      {t.note && (
        <div className="text-sm">
          <p className="font-bold">{t.i_proposed ? "Your note" : `Note from ${t.other_name}`}</p>
          <p className="whitespace-pre-line wrap-anywhere">{t.note}</p>
          {t.not && <NotWho text={t.not} className="mt-1 w-fit" />}
        </div>
      )}
      {open && <GivesMore give={t.give.map(valueOf)} get={t.get.map(valueOf)} />}
      {!threadLink && !open && <ReferenceNote values={[...t.give, ...t.get].map(valueOf)} />}
      {t.blocker && (
        <p className="rounded-lg bg-sold-bg px-3 py-2 text-sm font-semibold text-sold-fg wrap-anywhere">
          {t.blocker}.{" "}
          {t.show_over ? "This can’t be agreed any more."
            : t.i_proposed ? `Take this back to propose other cards, or wait for ${t.other_name} to send something back.`
            : "Send back different cards, or decline."}
        </p>
      )}
      {t.status === "pending" && !t.i_proposed && !t.blocker && (
        <p className="text-sm text-muted">
          {t.i_am_vendor ? `Accepting holds your ${t.give.length === 1 ? "card" : "cards"} for ${t.other_name}.` : `Accepting holds ${t.vendor_name}’s ${t.get.length === 1 ? "card" : "cards"} for you.`}
        </p>
      )}
      {t.status === "accepted" && t.i_am_vendor && !t.unsaid && !t.split && (
        <p className="text-sm text-muted">Tap “Trade done” once you have swapped the cards. It marks your {t.give.length === 1 ? "card" : "cards"} as traded.</p>
      )}
      {/* The answer comes first: adding the card would be one that nobody gave. */}
      {!t.unsaid && <AddDealCard cards={deals} />}
      {gone.length > 0 && (
        <p className="text-sm wrap-anywhere" data-gave-away>
          Marked traded in My cards: {gone.map((c, i) => <Fragment key={c.card_id}>{i > 0 && ", "}<Link href={`/cards/${c.card_id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{c.name}</Link></Fragment>)}. If you still have one, open it and tap “I still have it”.
        </p>
      )}
      {stillListed > 0 && (
        <p className="text-sm">
          {stillListed === 1 ? "A card" : `${stillListed} cards`} you gave {stillListed === 1 ? "is" : "are"} still listed in{" "}
          <Link href="/cards" className="font-bold underline underline-offset-4">My cards</Link>, until {t.vendor_name} adds {stillListed === 1 ? "it" : "them"} to theirs or you remove {stillListed === 1 ? "it" : "them"}.
        </p>
      )}
      {t.says === "no" && t.status === "cancelled" && !t.i_am_vendor && (
        <p className="text-sm">What you gave counts as yours again in <Link href="/cards" className="font-bold underline underline-offset-4">My cards</Link>.</p>
      )}
      {t.unsaid && (
        <div className="wrap-anywhere">
          <p className="font-bold">Did you swap the cards, as {t.other_name} says?</p>
          {t.give.length > 0 && <p className="text-sm">{t.i_am_vendor ? `Your ${t.give.length === 1 ? "card stays" : "cards stay"} on hold until you say yes.` : "What you gave stays yours in My cards until you say yes."}</p>}
        </div>
      )}
      {!t.split && (t.unsaid || (t.status === "accepted" && !t.says)) && <Compare get={t.get} className="text-sm" />}
      {/* Where the button was that they have just tapped. */}
      {waitsForYes(t) && !t.show_over && <p className="font-bold wrap-anywhere" data-ask-them>{askThem(t.other_name)}</p>}
      {t.i_am_vendor && t.status === "completed" && !t.says && !t.added && !t.left && t.get.length > 0 && <p className="text-sm wrap-anywhere">You can add {t.get.length === 1 ? t.get[0].name : "what you got"} to My cards once {t.other_name} has said so too.</p>}
      {t.left && t.i_am_vendor && t.status === "completed" && !t.says && <LeftDone trade={t} />}
      {notices.map((n) => <MissingNote key={n.id} notice={n} named />)}
      {/* A stop before anybody met stays what it was: a few small lines, and one question. */}
      {t.status === "cancelled" && !panel && !t.back && <Disagree people={2} show={t.show && getShow(t.show.id)} me={me} answers={t.answers} split={false} graded={graded} />}
      {t.answers.length > 0 && t.status !== "cancelled" && !panel && !t.back && !t.wrong.standing && <Disagree people={2} show={t.show && getShow(t.show.id)} me={me} answers={t.answers} split={false} graded={graded} />}
      {t.out.ask && <p className="mb-2 text-sm" data-they-have>{t.give.length > 1 ? THEY_HAVE.askMany : THEY_HAVE.ask}</p>}
      {!panel && buttons}
      {!t.wrong.standing && wrongButtons && <div data-not-agreed>{wrongButtons}</div>}
    </div>
  );
  const frame = "min-w-0 scroll-mt-56 overflow-hidden rounded-xl border border-line bg-surface";

  if (t.status === "countered") {
    return (
      <details id={`trade-${t.id}`} className={frame}>
        <summary className={cx("min-h-11 px-4 py-2.5", BAND[state.tone])}>
          <span className="type-title mr-2">{kind}: countered</span>
          <span className="text-sm font-semibold wrap-anywhere">{state.detail} Tap to see this version ({plural(t.give.length, "card")} for {t.get.length}).</span>
        </summary>
        {body}
      </details>
    );
  }
  return (
    <article id={`trade-${t.id}`} aria-label={`${kind}, ${state.label}`} className={frame}>
      <div className={cx("px-4 py-2.5", BAND[state.tone])}>
        <p className="type-title text-lg"><YesNo yes={state.yes} className="mr-2 inline-block align-text-bottom" />{state.label}</p>
        <p className="text-sm font-semibold wrap-anywhere">
          {state.detail} <span className="font-normal">{kind}{t.show && ` at ${t.show.name}`}, {timeAgo(t.created_at)}</span>
        </p>
      </div>
      {body}
    </article>
  );
}

/** The other one deleted their account: what whoever stays can do without them. */
function LeftDone({ trade: t }: { trade: TradeView }) {
  return (
    <p className="text-sm wrap-anywhere" data-left>
      <b>This person has left ShowSwap</b> and cannot answer any more. Your {t.give.length === 1 ? "card stays" : "cards stay"} marked as traded.{t.get.length > 0 && <> If you have {t.get.length === 1 ? t.get[0].name : "what you got"}, <Link href="/cards/new" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">add it to My cards</Link> yourself.</>}
    </p>
  );
}

function Side({ mine, level: Heading, title, cards, trade: t, values }: { mine?: boolean; level: "h2" | "h3"; title: string; cards: TradeCardData[]; trade: TradeView; values: MarketValues }) {
  const value = (c: TradeCardData) => (c.card_id === null ? null : values[c.card_id]);
  return (
    <section className="flex min-w-0 flex-col">
      <Heading className="type-title mb-2 text-lg">{title}</Heading>
      <ul className="flex-1 space-y-3">
        {cards.map((c, i) => (
          <li key={i}>
            <TradeCardRow card={c} value={value(c)} mine={mine} faded={!!c.gone}>
              {c.cert !== null && <Cert grader={c.grader} cert={c.cert} />}
              <Tags card={c} trade={t} />
            </TradeCardRow>
          </li>
        ))}
      </ul>
      <SideTotal values={cards.map(value)} mine={mine} />
    </section>
  );
}

function Tags({ card: c, trade: t }: { card: TradeCardData; trade: TradeView }) {
  const open = t.status === "pending" || t.status === "accepted";
  // An agreed trade whose hold was ended by hand, from the reservations page or the case.
  const holdEnded = t.status === "accepted" && c.location !== null && !c.gone && (c.hold === "none" || c.hold === "other");
  const tags = [
    c.added && <Badge key="new" tone="trade">New in this version</Badge>,
    open && c.gone && <Badge key="gone" tone="sold">{`This card ${c.gone}`}</Badge>,
    holdEnded && <Badge key="hold" tone="sold">No longer held for this trade</Badge>,
    t.status === "accepted" && c.hold === "done" && <Badge key="done" tone="trade">Handed over</Badge>,
    t.status === "pending" && c.hold === "other" && !c.gone && (
      <Badge key="other" tone="reserved">{t.i_am_vendor ? "You are holding it for someone else" : "On hold right now"}</Badge>
    ),
    open && c.location === "off_site" && !c.gone && <Badge key="off">Not at the show</Badge>,
  ].filter(Boolean);
  return tags.length > 0 && <span className="mt-1 flex flex-wrap gap-1.5">{tags}</span>;
}

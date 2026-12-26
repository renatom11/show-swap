import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { parseId } from "@/app/reservations/_lib/forms";
import { isOpen, reservationState } from "@/app/reservations/_lib/state";
import { LocationBadge, StatusBadge } from "@/components/badges";
import { SayAloud } from "@/components/aloud";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { senderTag } from "@/components/sender";
import { MarketValue } from "@/components/MarketValue";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { InView } from "@/components/OpensInView";
import { BlockPerson, InTheHall, Report } from "@/components/Report";
import { Badge, Button, SubmitButton } from "@/components/ui";
import { getCurrentUser, requireUser } from "@/lib/auth";
import {
  answersForNote, dealCards, earlierAnswers, hasBlocked, isGoneAccount, myOpenReports, pauseOf, REMOVED_MESSAGE, whyApart,
  canProposeIn, getCaseEntry, getMyOpenReservation, getRegistration, getShow, getThread, getVendor, shopMarksOf, listForRequester, listForVendor, MAX_MESSAGE_LENGTH, NotAllowedError, NotFoundError,
  threadTrades, unreadCount, type ThreadSummary, type TradeView, marketValues, ownValues,
  fixedAsk, whyNoWords,
  noneToday,
} from "@/lib/data";
import { NoNew, RestToday } from "@/components/FirstFrom";
import { whichOfMine } from "@/lib/booths";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { showPhase } from "@/lib/format";
import { lateAsk } from "@/lib/condition-ask";
import { noCards } from "@/lib/tables/none";
import type { Message } from "@/lib/types";
import { TradeCard } from "@/app/trades/_components/TradeCard";
import { tradeEventText, tradeState } from "@/app/trades/_lib/state";
import { YesNo } from "@/components/icons";
import { AutoRefresh } from "../_components/AutoRefresh";
import { RunsShow } from "../_components/RunsShow";
import { NotWho } from "@/components/NotWho";
import { aboutFees, notOrganizer, notWho } from "@/lib/look-alike";
import { timeAgo } from "../_lib/time";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { noAnswerAction } from "./actions";
import { NoteLine } from "./_components/NoteLine";
import { AskShape, Composer } from "./_components/Composer";
import { ScrollToLatest } from "./_components/ScrollToLatest";

/** Null when the thread does not exist or is not yours: the page must not tell the two apart. Marks it read. */
const load = cache((userId: number, threadId: string) => {
  const id = parseId(threadId);
  if (id === null) return null;
  try {
    const before = unreadCount(userId);
    const found = getThread(userId, id);
    return { ...found, justRead: unreadCount(userId) < before };
  } catch (err) {
    if (err instanceof NotFoundError || err instanceof NotAllowedError) return null;
    throw err;
  }
});

export async function generateMetadata({ params }: PageProps<"/inbox/[threadId]">): Promise<Metadata> {
  const { threadId } = await params;
  const user = await getCurrentUser();
  const found = user && load(user.id, threadId);
  if (!found) return { title: "Conversation" };
  const { thread } = found;
  return { title: thread.card_name ? `${thread.other_name}: ${thread.card_name}` : `Messages with ${thread.other_name}` };
}

async function ThreadPage({ params, searchParams }: PageProps<"/inbox/[threadId]">) {
  const { threadId } = await params;
  /** "Report or block": the page with those two on it. */
  const query = await searchParams, more = query.more !== undefined;
  const user = await requireUser(`/inbox/${threadId}`);
  const found = load(user.id, threadId);
  if (!found) notFound();
  const { thread, messages, justRead } = found, not = thread.runs_show ? "" : notWho(thread.other_name, thread.other_booth, thread.show_name);
  const last = messages.at(-1);
  const otherId = thread.vendor_id === user.id ? thread.starter_id : thread.vendor_id;
  const left = isGoneAccount(otherId);
  const closed = left ? "This account was deleted" : pauseOf(user.id) ? "Your account is paused, so you can’t write messages. Your account page says what still works" : whyApart(user.id, otherId);
  // Somebody new, and the other one takes no messages from new people: at most our own question about a raw card.
  const shut = closed ? null : whyNoWords(user.id, otherId, { showId: thread.show_id, showCardId: thread.show_card_id }), fixed = closed || showOver(thread.show_id) ? null : fixedAsk(user.id, thread);
  const reported = more ? myOpenReports(user.id, "message") : undefined, hall = more && thread.show_id !== null ? hallHelp(getShow(thread.show_id)) : null;
  // Messages that stand for a step of a trade. Read on every refresh, so an answer shows up on the other side by itself.
  const steps = threadTrades(user.id, thread.id);
  const trade = Object.values(steps).map((s) => s.trade).sort((a, b) => b.id - a.id)[0];
  const disputed = Object.values(steps).find((s) => s.trade.split || s.trade.out.standing || s.trade.wrong.standing)?.trade;
  const entry = thread.show_card_id === null ? null : getCaseEntry(thread.show_card_id);
  const kept = query.ask === "late" && entry && !thread.i_am_vendor ? getMyOpenReservation(user.id, entry.show_card_id) : null;
  // "I’ll be late": it is in the field every time, also in a conversation that has messages.
  const start = query.ask === "late" && entry && kept?.status === "confirmed" ? lateAsk(entry.name, kept.copies) : undefined;
  const notes = thread.i_am_vendor ? answersForNote(user.id, entry, messages.filter((m) => !steps[m.id])) : undefined;
  const at = thread.i_am_vendor && thread.show_id !== null && !closed && (!entry || entry.status === "available" || entry.status === "reserved") ? getShow(thread.show_id) : null;
  const waits = at !== null && showPhase(at) !== "past" && thread.asks !== 0 && messages.findLast((m) => !steps[m.id])?.sender_id === otherId;
  const deals = dealCards(user.id).filter((d) => d.kind === "trade");
  const tradeValues = ownValues(Object.values(steps).flatMap(({ trade }) => [...trade.give, ...trade.get]).flatMap((c) => c.card_id ?? []));

  // "Send proposal" has led here a moment ago.
  const sent = last?.sender_id === user.id && steps[last.id]?.event === "proposed" && momentAgo(last.created_at) ? steps[last.id].trade : null;

  // Before the first message: what the table says of itself, which may be the answer already.
  const table = messages.length || thread.i_am_vendor || thread.runs_show || thread.show_id === null || closed ? null : getVendor(getRegistration(thread.vendor_id, thread.show_id)?.id ?? 0);

  // With large text (the width holds fewer than 17rem) nothing stays put but the site's own two bars: the messages need the screen.
  return (
    <div className="@container mx-auto flex w-full max-w-3xl flex-col">
      {sent && <SayAloud at="trade-now" text={`Your ${sent.version > 1 ? "counter-offer" : "proposal"} is sent to ${thread.other_name}. You hear it here when they answer.`} />}
      <header className="sticky top-[calc(var(--top-h)+var(--call-h,0px)+var(--word-h,0px))] z-20 border-b border-line bg-surface px-4 pt-1 pb-3 md:rounded-b-xl md:border-x @max-[17rem]:static @max-[17rem]:px-3">
        <div className="flex items-center gap-3 @max-[17rem]:flex-wrap @max-[17rem]:gap-y-1">
          <Link href="/inbox" className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">Inbox</Link>
          <h1 className="type-title min-w-0 flex-1 truncate text-xl @max-[17rem]:w-full @max-[17rem]:flex-none @max-[17rem]:whitespace-normal @max-[17rem]:wrap-anywhere">{thread.other_name}</h1>
          {canProposeIn(user.id, thread) && <Button href={`/trades/new?thread=${thread.id}`} variant="secondary" size="sm" className="shrink-0">Propose a trade</Button>}
        </div>
        {thread.runs_show === 1 ? <p className="-mt-1 mb-1"><RunsShow /></p> : not ? <NotWho text={not} className="mb-1" /> : thread.i_am_vendor && thread.show_id !== null && <p className="-mt-1 mb-1 text-sm font-semibold first-letter:uppercase">{senderTag(thread.other_booth)}</p>}
        <Context thread={thread} me={user.id} trade={trade} />
      </header>

      <div role="log" aria-label={`Messages with ${thread.other_name}`} className="px-4 pt-5 pb-2 @max-[17rem]:px-3">
        {table && <TheySay name={thread.other_name} text={ownLines(table)} />}
        {messages.length === 0 && (
          <p className={cx("text-center text-muted", table && ownLines(table) ? "py-4" : "py-10")}>
            {shut ? "No messages yet." : noCards(table) ? `Ask ${thread.other_name} a question.` : "No messages yet. Ask about the card, a trade, or a good time to come by."}
          </p>
        )}
        <ol>
          {messages.map((m, i) => {
            const mine = m.sender_id === user.id;
            const step = steps[m.id];
            if (step?.event === "proposed") return <li key={m.id} className="mb-4"><TradeCard trade={step.trade} me={user.id} values={tradeValues} deals={deals.filter((d) => d.ref === step.trade.id)} />{reported && !mine && step.trade.note && <Report kind="message" id={m.id} label="Report the note" reported={reported.has(m.id)} hall={hall} />}</li>;
            if (step) {
              return (
                <li key={m.id} className="mb-4 text-center text-sm text-muted">
                  <b className="text-ink">{tradeEventText(step.event, mine ? "You" : thread.other_name)}</b> <time dateTime={m.created_at}>{timeAgo(m.created_at)}</time>
                </li>
              );
            }
            const next = messages[i + 1];
            return <Bubble key={m.id} message={m} mine={mine} reported={reported} hall={hall} otherName={thread.other_name} endsRun={next?.sender_id !== m.sender_id || !!steps[next.id]} note={notes?.get(m.id)} not={!mine && !thread.runs_show && !thread.i_run && aboutFees(m.body) ? notOrganizer(thread.show_name) : undefined} />;
          })}
        </ol>
        {waits && (
          <ActionForm action={noAnswerAction.bind(null, thread.id)} className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <p className="font-bold">Not answered yet.</p>
            <SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">No answer needed</SubmitButton>
          </ActionForm>
        )}
        {left ? null : more ? (
          <InView label="Report or block" className="mb-4 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm">To report something {thread.other_name} wrote, use “Report” under that message. Only that one message is shown to the people who run ShowSwap.</p>
            <p className="mt-2 text-sm" data-disagree-way>You do not agree about a trade? <Link href={disputed ? `/inbox/${thread.id}#trade-${disputed.id}` : "/trades"} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Open the trade</Link>{disputed ? ": it says what to do now." : " and answer there. Then it says what to do now."}</p>
            <BlockPerson id={otherId} name={thread.other_name} blocked={hasBlocked(user.id, otherId)} hall={null} className="mt-2" />
            {hasBlocked(user.id, otherId) && <RestToday userId={user.id} className="mt-2" />}
            <InTheHall at={hall} />
            <Link href={`/inbox/${thread.id}`} className="flex min-h-11 w-fit items-center text-sm font-bold underline underline-offset-4">Close this</Link>
          </InView>
        ) : (
          <Link href={`/inbox/${thread.id}?more`} className="flex min-h-11 w-fit items-center text-sm text-muted underline underline-offset-4">Report or block</Link>
        )}
        <ScrollToLatest lastId={last?.id ?? 0} lastIsMine={last?.sender_id === user.id} trade={last && steps[last.id]?.trade.id === disputed?.id ? disputed?.id : undefined} />
      </div>

      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-20 border-t border-line bg-bg px-4 py-3 md:bottom-0 @max-[17rem]:static @max-[17rem]:px-3">
        {closed ? <p className="py-2 text-muted">{closed}.</p> : shut ? <div className="space-y-3"><NoNew why={shut} />{fixed && <AskShape threadId={thread.id} text={fixed} />}</div> : <Composer key={thread.id} me={user.id} threadId={thread.id} otherName={thread.other_name} maxLength={MAX_MESSAGE_LENGTH} start={start} ready={fixed} earlier={earlierAnswers(user.id, thread)} box={query.ask === "box" && !thread.i_am_vendor ? thread.vendor_id : undefined} />}
      </div>
      <AutoRefresh everyMs={4000} now={justRead} />
    </div>
  );
}

const showOver = (id: number | null) => { const show = id === null ? null : getShow(id); return !show || showPhase(show) === "past"; };
const momentAgo = (at: string) => Date.now() - Date.parse(at) < 60_000;
/** The line at this show and "About you", as they stand on the table's page. */
const ownLines = ({ blurb, bio }: { blurb: string; bio: string }) => [blurb, bio === blurb ? "" : bio].map((s) => s.trim()).filter(Boolean).map((s, i, all) => (i < all.length - 1 && /[\p{L}\p{N})]$/u.test(s) ? `${s}.` : s)).join(" ");
/** Longer than this it is folded, so that the field to write in stays in sight on a small phone. */
const SAID_SHORT = 180;
function TheySay({ name, text }: { name: string; text: string }) {
  if (!text) return null;
  const said = <><b>{name} says:</b> {text}</>, box = "rounded-xl border border-line-strong bg-surface px-4 py-3 leading-snug wrap-anywhere";
  return text.length <= SAID_SHORT ? <p className={box} data-they-say>{said}</p> : (
    <details className={cx("group", box)} data-they-say>
      <summary className="list-none [&::-webkit-details-marker]:hidden"><span className="line-clamp-4 group-open:line-clamp-none">{said}</span><span className="flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4 group-open:hidden">Read all of it</span></summary>
    </details>
  );
}

function Bubble({ message: m, mine, otherName, endsRun, reported, hall, note, not }: { /** It is about a fee, and they do not run the show. */ not?: string; message: Message; mine: boolean; /** An answer about a raw card: is it in the note buyers see? */ note?: boolean; /** Given: say "Report" under theirs. */ reported?: Set<number>; hall?: string | null; otherName: string; endsRun: boolean }) {
  return (
    <li className={cx("flex flex-col", mine ? "items-end" : "items-start", endsRun ? "mb-4" : "mb-1.5")}>
      <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2.5 md:max-w-[75%]", mine ? "rounded-br-sm bg-primary text-on-primary" : "rounded-bl-sm border border-line bg-surface")}>
        <span className="sr-only">{mine ? "You" : otherName}: </span>
        <p className="whitespace-pre-wrap wrap-anywhere">{m.body}</p>
        {not && <NotWho text={not} className="mt-1.5" />}
      </div>
      {reported && !mine && m.body !== REMOVED_MESSAGE && <Report kind="message" id={m.id} reported={reported.has(m.id)} hall={hall} className="px-1" />}
      {note !== undefined && <NoteLine id={m.id} on={note} />}
      {endsRun && <time dateTime={m.created_at} className="mt-1 px-1 text-sm text-muted">{timeAgo(m.created_at)}</time>}
    </li>
  );
}

const STATE_LINE = "-mx-2 mt-1 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 py-1 text-sm hover:bg-sunken";
/** How the newest trade of this conversation stands. It is in sight wherever the conversation is scrolled to. */
function TradeNow({ trade: t }: { trade: TradeView }) {
  const state = tradeState(t);
  return (
    <a id="trade-now" href={`#trade-${t.id}`} className={STATE_LINE} data-trade-now>
      <Badge tone={state.tone} icon={<YesNo yes={state.yes} />}>{state.short ?? state.label}</Badge>
      <span className="underline decoration-line-strong underline-offset-4">Your trade</span>
    </a>
  );
}
/** What the conversation is about: the card and any reservation on it, or the vendor's case at the show. And the newest trade in it. */
function Context({ thread, me, trade }: { thread: ThreadSummary; me: number; trade?: TradeView }) {
  const entry = thread.show_card_id === null ? null : getCaseEntry(thread.show_card_id);
  if (entry && thread.show_slug) {
    const reservations = thread.i_am_vendor ? listForVendor(me, { showId: entry.show_id }) : listForRequester(me, { showId: entry.show_id });
    // Open ones come first in the list, so this is the one that matters now.
    const r = noneToday(reservations.filter((x) => x.show_card_id === entry.show_card_id && x.requester_id === thread.starter_id).slice(0, 1))[0] as ReturnType<typeof noneToday<(typeof reservations)[number]>>[number] | undefined;
    // An older hold that was refused is no answer to the trade. What became of it is on the page of holds. A hold asked for since is what matters now.
    const since = r && trade && trade.status !== "pending" && trade.status !== "accepted" && r.updated_at > trade.updated_at;
    const hold = r && (!trade || since || (isOpen(r) && trade.status !== "accepted"));
    const state = hold && reservationState(r, thread.i_am_vendor ? "vendor" : "requester");
    const gone = entry.status !== "available";
    // The customer reads none of this.
    const which = thread.i_am_vendor ? [thread.card_condition, whichOfMine(thread.card_booth ?? "", thread.at_table ?? "", shopMarksOf(me, [entry.id]).get(entry.id))].filter(Boolean).join(" · ") : "";
    return (
      <>
        <Link href={`/shows/${thread.show_slug}/cards/${entry.show_card_id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-sunken @max-[17rem]:flex-wrap">
          <span className="w-10 shrink-0"><CardFace card={entry} compact /></span>
          <span className="min-w-0 flex-1 @max-[17rem]:order-last @max-[17rem]:basis-full">
            <span className="line-clamp-2 leading-snug font-bold @max-[17rem]:line-clamp-none @max-[17rem]:wrap-anywhere">{entry.name}</span>
            <span className="line-clamp-2 text-sm @max-[17rem]:line-clamp-none @max-[17rem]:wrap-anywhere">{[cardSetLine(entry), cardGradeLine({ ...entry, condition: "" })].filter(Boolean).join(" · ")}</span>
            {which && <span className="block text-sm font-semibold wrap-anywhere">{which}</span>}
            <span className="block truncate text-sm text-muted @max-[17rem]:whitespace-normal">{thread.show_name}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <BoothTag card booth={entry.booth} />
              {gone ? <StatusBadge status={entry.status} mine={!thread.i_am_vendor && r?.status === "confirmed" ? "held" : undefined} /> : !r?.empty && <LocationBadge location={entry.location} />}
            </span>
          </span>
          <MarketValue value={marketValues([entry.id])[entry.id]} layout="stack" className="shrink-0 self-start @max-[17rem]:ml-auto" />
        </Link>
        {trade && !since && <TradeNow trade={trade} />}
        {r && state && (
          <Link
            href={thread.i_am_vendor ? "/reservations?tab=requests" : "/reservations"}
            className={STATE_LINE}
          >
            <Badge tone={state.tone}>{state.label}</Badge>
            <span className="underline decoration-line-strong underline-offset-4 wrap-anywhere">Hold{r.eta && `: ${r.eta}`}</span>
          </Link>
        )}
      </>
    );
  }
  if (!thread.show_slug || thread.show_id === null) return trade && <TradeNow trade={trade} />;
  const booth = getRegistration(thread.vendor_id, thread.show_id);
  return (
    <>
    <Link
      href={booth ? `/shows/${thread.show_slug}/vendors/${booth.id}` : `/shows/${thread.show_slug}`}
      className="flex min-h-11 w-fit max-w-full items-center gap-2.5 @max-[17rem]:mt-2 @max-[17rem]:flex-wrap"
    >
      {booth && <BoothTag booth={booth.booth} />}
      <span className="truncate underline @max-[17rem]:whitespace-normal decoration-line-strong underline-offset-4">{thread.show_name}</span>
    </Link>
    {trade && <TradeNow trade={trade} />}
    </>
  );
}

export default withWordAlong(ThreadPage);

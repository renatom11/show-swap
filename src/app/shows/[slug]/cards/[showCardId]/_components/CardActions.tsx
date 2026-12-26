import { isGone, noAnswer, reservationState } from "@/app/reservations/_lib/state";
import { KeptForYou } from "@/app/reservations/_components/KeptForYou";
import { ReservationActions } from "@/app/reservations/_components/ReservationActions";
import { SayBooth } from "@/app/reservations/_components/SayBooth";
import { otherHolder, ReservationCard } from "@/app/reservations/_components/ReservationCard";
import { SayLink } from "@/components/say/Say";
import { Ring } from "@/components/ring/Ask";
import Link from "@/components/Link";
import { Button, Notice, Panel } from "@/components/ui";
import { copiesLeft, copiesWanted, getMyOpenReservation, getReservation, getShowHours, isNewTo, listForVendor, otherWay, minuteAt, noNoteTo, type listThreads, type ReservationView, listBlocked, myOpenReports } from "@/lib/data";
import { emptyWords, isNotToday } from "@/lib/away";
import { cardTable } from "@/lib/booths";
import { isNoBooth } from "@/lib/floormap";
import { showPhase, showToday } from "@/lib/format";
import { tapHours } from "@/lib/route/tap-hours";
import { noNewWords } from "@/lib/strangers";
import type { CaseEntry, Show, User } from "@/lib/types";
import { showIsOver } from "../show-over";
import { ReserveForm } from "./ReserveForm";

export interface CardActionsProps {
  entry: CaseEntry;
  show: Show;
  user: User | null;
  /** The vendor said no, or it ended. */
  ended?: ReservationView | null;
  /** They may not ask again, and why (askedEnough). */
  enough?: string;
  /** The button for a hold is further up on the page. */
  askedAbove?: boolean;
  /** Nobody is at the table until about then. */
  back?: string;
  /** Their conversations, which the page has read. */
  threads: ReturnType<typeof listThreads> | null;
  /** "What do I say?" stands here, once they are on hold and can walk over. */
  say?: boolean;
  /** A raw card, and somebody at the show can be asked to look at it: that page. */
  look?: string;
  /** The vendor takes no messages from new people, and this may be one (src/lib/data/strangers.ts). */
  quiet?: boolean;
  /** The page says that there is more than one, or how many. */
  several?: boolean;
}

const HOW_LONG = "They decide how long to keep it. Late, or can’t come? Tell them with one tap.";
/** What the person looking at the card can do about it: reserve and message, or manage it when it is theirs. */
export function CardActions({ entry, show, user, ended = null, enough = "", askedAbove = false, back, threads, say, look, quiet, several = false }: CardActionsProps) {
  if (user?.id === entry.vendor_id) return <OwnerActions entry={entry} show={show} user={user} />;

  const here = `/shows/${show.slug}/cards/${entry.show_card_id}`;
  // Most people who get here signed out have no account. The sign-up page has a link for those who do.
  const join = (next: string) => `/signup?next=${encodeURIComponent(next)}`;
  const write = `/inbox/new?vendor=${entry.vendor_id}&show=${show.id}&card=${entry.show_card_id}`;
  const gone = entry.status === "sold" || entry.status === "traded";
  const over = showIsOver(show), live = showPhase(show) === "live";
  /** Nobody is there for the rest of the day: what stands there, and no hour of today to come at. */
  const empty = live && back && entry.location !== "off_site" && isNotToday({ about: back }) ? emptyWords(back) : undefined;
  const open = user && !gone && !over ? tapHours(show, getShowHours(show), showToday(show.timezone), minuteAt(show, new Date())) : null, later = open && empty ? open.days.filter((d) => d.word !== "Today") : open?.days;
  const hours = open && later?.length ? { ...open, days: later } : null;
  const openId = user && getMyOpenReservation(user.id, entry.show_card_id)?.id;
  const mine = openId ? getReservation(openId) : null;
  // Asked where the page says that there are several, or where they look for several. For one card the form stays as it is.
  const wanted = user && !gone && !over && !entry.cert_number && !entry.lent ? copiesWanted(user.id, entry.show_card_id) : 1;
  const many = mine ? (mine.status === "pending" && !entry.cert_number && (several || mine.asks > 1 || wanted > 1) ? mine.asks : undefined) : several || wanted > 1 ? wanted : undefined;
  const thread = threads?.find((t) => t.show_card_id === entry.show_card_id && t.vendor_id === entry.vendor_id);

  // Asked only where the last word was theirs.
  const noNote = user && !over && threads?.some((t) => t.other_id === entry.vendor_id && t.last_sender_id === user.id) && noNoteTo(user.id, entry.vendor_id) ? entry.vendor_name : undefined;

  const raw = !entry.grader && !gone && !over;
  // Never a button that leads nowhere: what is said in its place names the other way to go.
  const shut = quiet && (!user || isNewTo(user.id, entry.vendor_id)) ? noNewWords(entry.booth, otherWay(show, { ...entry, asked: Boolean(mine) }), showPhase(show) === "upcoming") : null;
  const caseLink = <Link href={`/shows/${show.slug}/vendors/${entry.show_vendor_id}`} className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">See what else they have</Link>;
  const message = (
    <>
    {shut && <p className="font-semibold wrap-anywhere" data-no-new>{shut}</p>}
    {shut && (gone || over) && caseLink}
    {(!shut || thread?.last_at) && <Button
      href={
        !user ? join(write)
        : thread ? `/inbox/${thread.id}`
        : write
      }
      // Opening a conversation creates it or marks it read, so it must not happen on prefetch.
      prefetch={false}
      variant="secondary"
      block
    >
      {!user ? "Message vendor about this card"
        : thread?.last_at ? `Open your conversation${thread.unread ? ` (${thread.unread} new)` : ""}`
        : "Message vendor about this card"}
    </Button>}
    {/* They take no messages from new people, but this one question. A graded card's label has said it. */}
    {shut && !thread?.last_at && raw && <Link href={thread ? `/inbox/${thread.id}` : user ? `${write}&ask=condition` : join(`${write}&ask=condition`)} prefetch={false} className="mt-1 flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4" data-ask-condition>Ask about corners, creases, centering and back</Link>}
    {raw && look && <Link href={look} prefetch={false} className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Ask for a second pair of eyes</Link>}
    </>
  );

  if (mine) {
    const state = reservationState({ ...mine, empty }, "requester");
    const waiting = mine.status === "pending" && !isGone(mine), kept = mine.status === "confirmed" && !isGone(mine) && !over;
    return (
      <Panel as="section" title={waiting ? "You asked for a hold" : "Your hold"}>
        <div id="my-hold"><Notice tone={isGone(mine) ? "error" : mine.status === "confirmed" ? "success" : "info"}>
          {/* Whoever sent it by accident has the way back right here. */}
          {waiting && <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4"><p>{mine.asks > 1 ? `You asked for ${mine.asks}. No answer yet.` : "Hold asked, not answered yet."}</p><ReservationActions reservationId={mine.id} ops={[{ op: "cancel", label: "Cancel", variant: "ghost" }]} /></div>}
          {waiting ? <><b>Not kept for you yet.</b> The answer shows here.{live && back && entry.location !== "off_site" && !empty && ` They are back at the table about ${back}.`} {shut ? empty && `${empty}.` : noAnswer({ ...entry, empty })}</> : <>{state.label}. {state.detail}</>}
        </Notice></div>
        {waiting && live && <Ring who={user!.id} why="hold" className="mt-3" />}
        {say && <p className="mt-1"><SayLink /></p>}
        {kept && <div className="mt-3"><KeptForYou hold={mine} /></div>}
        {(mine.eta || mine.note) && (
          <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
            {mine.eta && <><dt className="text-muted">Coming</dt><dd className="font-bold wrap-anywhere">{mine.eta}</dd></>}
            {mine.note && <><dt className="text-muted">Note</dt><dd className="whitespace-pre-line wrap-anywhere">{mine.note}</dd></>}
          </dl>
        )}
        {!isGone(mine) && !over && (
          <details className="mt-3">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">
              {many !== undefined ? "Change how many, or when" : shut ? "Change the time" : "Change the time or note"}
            </summary>
            <div className="pt-2 pb-3"><ReserveForm quiet={shut !== null} noNote={noNote} live={live} hours={hours} many={many} showCardId={entry.show_card_id} submitLabel="Save changes" current={mine} /></div>
          </details>
        )}
        <div className="mt-3 space-y-3">
          {message}
          {!waiting && !kept && <ReservationActions reservationId={mine.id} ops={[{ op: "cancel", label: "Cancel hold", variant: "ghost" }]} />}
        </div>
      </Panel>
    );
  }

  if (ended && user) {
    const left = gone && !over ? copiesLeft(entry, user.id) : [], before = ended.was === "" && ended.status === "declined";
    return (
      <Panel as="section" title={gone ? "It is gone" : `${entry.vendor_name} can’t hold this one`}>
        <p id="my-hold" tabIndex={-1} className="mb-4 outline-none">
          {gone && !before ? reservationState(ended, "requester").detail : gone ? `This card has been ${entry.status}.` : <b>Nobody is holding it for you.</b>}
          {gone && left.length > 0 && <b> {left.length} other {left.length === 1 ? "copy" : "copies"} here.</b>}
          {!gone && !over && live && !empty && entry.location !== "off_site" && ` You can still walk over${entry.booth ? ` to booth ${cardTable(entry.booth)}` : ""} and see it.`}
        </p>
        {left.length > 0 && (
          <ul className="mb-4">
            {left.slice(0, 4).map((c) => <li key={c.show_card_id}><Link href={`/shows/${show.slug}/cards/${c.show_card_id}`} className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4 wrap-anywhere">{[c.vendor_name, c.booth && `booth ${cardTable(c.booth)}`, c.grader ? `${c.grader} ${c.grade}` : c.condition].filter(Boolean).join(", ")}</Link></li>)}
          </ul>
        )}
        {message}
        {enough && <p className="mt-3 font-bold wrap-anywhere" data-enough>{enough}</p>}
        {!gone && !over && !enough && entry.intent !== "pc" && (
          <details className="mt-3">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Ask again</summary>
            <div className="pt-2 pb-3"><ReserveForm quiet={shut !== null} noNote={noNote} live={live} hours={hours} many={many} showCardId={entry.show_card_id} submitLabel="Ask them to hold it" /></div>
          </details>
        )}
      </Panel>
    );
  }

  if (gone || over) {
    return (
      <Panel as="section" title={gone ? `This card has been ${entry.status}` : "This show has ended"}>
        <p className="mb-4 text-muted">{shut ? "It can’t be held for you." : `It can’t be held for you, but you can still ask ${entry.vendor_name} about it.`}</p>
        {message}
      </Panel>
    );
  }

  // Asking for it to be brought (BringIt, above this) is the first thing to do here; a hold is for people who need more.
  if (entry.location === "off_site") {
    return (
      <div className="space-y-3">
        {message}
        {enough && <p className="font-bold wrap-anywhere" data-enough>{enough}</p>}
        {user && !enough && entry.intent !== "pc" && (
          <details className="rounded-xl border border-line bg-surface px-4">
            <summary className="flex min-h-12 items-center font-bold">Ask for a hold as well</summary>
            <div className="pt-1 pb-4">
              <p className="mb-4 text-muted">Only if you mean to come for it. {entry.vendor_name} has to say yes. It is free, and you still don’t have to buy it. {HOW_LONG}</p>
              <ReserveForm quiet={shut !== null} noNote={noNote} live={live} hours={hours} many={many} showCardId={entry.show_card_id} submitLabel="Ask them to hold it" />
            </div>
          </details>
        )}
      </div>
    );
  }

  // There is nothing to keep a card for that nobody can have. "Go and see it" is further up.
  if (askedAbove || entry.intent === "pc") return message;
  if (enough) return <Panel as="section" title="Go over and talk"><p className="mb-4 font-bold wrap-anywhere" data-enough>{enough}</p>{message}</Panel>;

  return (
    <Panel as="section" title={entry.status === "reserved" ? "Get in line for it" : "Ask them to hold it"}>
      <p className="mb-4 text-muted">
        {entry.status === "reserved" && "They are holding it for someone else, who may not show up. "}
        <b className="text-ink">Free, and you don’t have to {entry.intent === "for_trade" ? "trade for it" : "buy it"}.</b> {HOW_LONG}
      </p>
      <div className="space-y-3">
        {user ? <ReserveForm quiet={shut !== null} noNote={noNote} live={live} hours={hours} many={many} showCardId={entry.show_card_id} submitLabel="Ask them to hold it" /> : <><Button href={join(`${here}#hold`)} block>Ask them to hold it</Button><p className="text-sm text-muted">It takes a free account, so the vendor knows who is coming.</p></>}
        {message}
      </div>
    </Panel>
  );
}

function OwnerActions({ entry, show, user }: { entry: CaseEntry; show: Show; user: User }) {
  const reservations = listForVendor(user.id, { showId: show.id }).filter((r) => r.show_card_id === entry.show_card_id);
  const reported = myOpenReports(user.id, "hold_note"), blocked = new Set(listBlocked(user.id).map((b) => b.id));
  const people = reservations.map((r) => ({ reported: reported.has(r.id), blocked: blocked.delete(r.requester_id) }));
  return (
    <section className="space-y-4">
      <Panel title={entry.lent ? "This card is in your case" : "This is your card"}>
        <p className="mb-4 text-muted">Change where it is, or mark it sold or traded, from your case.</p>
        <Button href={`/my-shows/${show.slug}`} block>Manage it in your case</Button>
      </Panel>
      <h2 className="type-title text-xl">Holds on this card</h2>
      {reservations.length === 0 && <p className="text-muted">Nobody has asked to see it yet.</p>}
      <ul className="space-y-3">
        {reservations.map((r, i) => (
          <li key={r.id}><ReservationCard person={people[i]} reservation={r} side="vendor" heldFor={otherHolder(reservations, r)} hideCard /></li>
        ))}
      </ul>
      {reservations.some((r) => r.status === "pending" || r.status === "confirmed") && isNoBooth(entry.booth) && showPhase(show) === "live" && <SayBooth reg={entry.show_vendor_id} show={show} />}
    </section>
  );
}

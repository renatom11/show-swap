import type { Metadata } from "next";
import Link from "@/components/Link";
import { senderTag } from "@/components/sender";
import { cx } from "@/components/cx";
import { Ring } from "@/components/ring/Ask";
import { Button, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { closedTo, getShow, listThreads, offersOpen, shopMarksOf, tradesWaitingCount, type ThreadSummary } from "@/lib/data";
import { PendingRequestsBanner } from "@/app/reservations/_components/PendingRequestsBanner";
import { TradesButton } from "@/app/trades/_components/TradesButton";
import { AutoRefresh } from "./_components/AutoRefresh";
import { RunsShow } from "./_components/RunsShow";
import { NotWho } from "@/components/NotWho";
import { withWord } from "@/components/word/with-word";
import { aboutFees, notOrganizer, notWho } from "@/lib/look-alike";
import { whichOfMine } from "@/lib/booths";
import { showPhase } from "@/lib/format";
import { timeAgo } from "./_lib/time";

export const metadata: Metadata = { title: "Inbox" };

async function InboxPage() {
  const user = await requireUser("/inbox");
  // A conversation starts with its first message. One that was only opened is not worth a line.
  const threads = listThreads(user.id).filter((t) => t.last_at !== null);
  const fresh = threads.find((t) => t.unread > 0 && t.show_id !== null), at = fresh ? getShow(fresh.show_id!) : null;
  const mine = threads.filter((t) => t.i_am_vendor), marks = shopMarksOf(user.id, mine.flatMap((t) => t.card_id ?? []));
  // Read is not answered. Only as long as the show is not over, and not to somebody they can’t answer: the conversation says the same.
  const closed = closedTo(user.id), open = mine.filter((t) => !t.unread && !closed.has(t.other_id) && t.show_id !== null && (t.asks ?? (t.last_sender_id === t.starter_id ? 1 : 0)) > 0), on = new Set([...new Set(open.map((t) => t.show_id!))].filter((id) => { const s = getShow(id); return s && showPhase(s) !== "past"; }));
  const late = new Set(open.filter((t) => on.has(t.show_id!)).map((t) => t.id));
  return (
    <div className="page">
      <PageHeader title="Inbox" actions={<><TradesButton waiting={tradesWaitingCount(user.id)} /><Button href="/reservations" variant="secondary" size="sm">Holds</Button></>} />
      <PendingRequestsBanner userId={user.id} className="mb-6" />
      {at && offersOpen(at) && <Ring who={user.id} why="inbox" className="mb-6" />}
      {threads.length === 0 ? (
        <EmptyState title="No messages yet" action={<Button href="/shows">Browse shows</Button>}>
          Open a card at a show and message the vendor about a price, a trade or a time to meet.
        </EmptyState>
      ) : (
        <Panel padded={false}>
          <ul className="divide-y divide-line">
            {threads.map((t) => <li key={t.id}><ThreadRow thread={t} me={user.id} late={late.has(t.id)} which={t.i_am_vendor && t.card_id !== null ? [t.card_condition, whichOfMine(t.card_booth ?? "", t.at_table ?? "", marks.get(t.card_id))].filter(Boolean).join(" · ") : ""} /></li>)}
          </ul>
        </Panel>
      )}
      <AutoRefresh />
    </div>
  );
}

function ThreadRow({ thread: t, me, which, late }: { thread: ThreadSummary; me: number; /** Of a card of their own: which one. */ which: string; /** They have read it, and not answered. */ late: boolean }) {
  const unread = t.unread > 0;
  const not = t.runs_show ? "" : notWho(t.other_name, t.other_booth, t.show_name) || (!t.i_run && t.last_sender_id !== me && aboutFees(t.last_body ?? "") ? notOrganizer(t.show_name) : ""), about = t.card_title && (t.i_am_vendor ? `Your ${t.card_title}` : t.card_title);
  return (
    <Link
      href={`/inbox/${t.id}`}
      // Opening a conversation marks it read, so it must not happen on prefetch.
      prefetch={false}
      className="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-4 -outline-offset-3 hover:bg-sunken"
    >
      <span aria-hidden="true" className={cx("size-3 self-center rounded-full", unread && "bg-danger")} />
      {/* With large text the time goes below the name, so that the name is never cut to a letter. */}
      <span className="col-span-2 flex min-w-0 flex-wrap items-baseline gap-x-3">
        <span className="flex min-w-[min(100%,7rem)] flex-1 flex-wrap items-baseline gap-x-2"><span className="type-title min-w-0 text-lg wrap-break-word">{t.other_name}</span>{t.runs_show === 1 ? <RunsShow /> : !not && t.i_am_vendor && t.show_id !== null && <span className="text-sm text-muted">{senderTag(t.other_booth)}</span>}</span>
        <time dateTime={t.last_at!} className="text-sm text-muted">{timeAgo(t.last_at!)}</time>
      </span>
      {not && <NotWho text={not} className="col-span-2 col-start-2 w-fit" />}
      <span className="col-span-2 col-start-2 truncate text-sm text-muted">{[about, t.show_name].filter(Boolean).join(" · ") || "General"}</span>
      {which && <span className="col-span-2 col-start-2 text-sm font-semibold wrap-anywhere">{which}</span>}
      <span className={cx("col-start-2 mt-1 line-clamp-2 min-w-0 wrap-break-word", unread ? "font-bold" : "text-muted")}>
        {t.last_sender_id === me && "You: "}{t.last_body}
      </span>
      {late && <span className="col-span-2 col-start-2 mt-1 text-sm font-bold">Not answered yet</span>}
      {unread && (
        <span className="type-number min-w-6 justify-self-end rounded-full bg-danger px-1.5 text-center text-sm leading-6 text-on-danger">
          {t.unread}<span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );
}

export default withWord(InboxPage);

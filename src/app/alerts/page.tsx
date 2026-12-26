import type { Metadata } from "next";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { timeAgo } from "@/app/inbox/_lib/time";
import Link from "@/components/Link";
import { RingSwitch } from "@/components/ring/Ask";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { offlineEnabled } from "@/lib/pocket/worker";
import { correctMyWorth, holdWaits, isDemoAccount, listNotifications, unreadNotificationCount, unreadWords, wordAlerts } from "@/lib/data";
import { one } from "../_lib/form";
import { toId, type RouteProps } from "../cards/_lib/options";
import { AlertList, type AlertItem } from "./AlertList";

export const metadata: Metadata = { title: "Alerts" };

const PAGE = 50;
/** What each notification kind is called here. An unknown kind reads "Update". */
const KIND_LABEL: Record<string, string> = { want: "Want list", bring: "Bring it", loop: "Three-way trade", handover: "Hand it over", hold: "Hold", "not-coming": "Hold", trade: "Trade", "last-call": "Last call", eyes: "Second pair of eyes", photo: "Photo of a case", lot: "Share a lot", away: "Back in ten", desk: "ShowSwap", worth: "Worth the drive", missing: "Missing slab", sent: "Sent to a booth", night: "Trade night", sell: "Cards to sell", "got-away": "Got away", invite: "Invitation", along: "Sent along", helper: "At your table", line: "Take a number", lent: "Your card in a case", account: "Your account", meet: "Hunt together", organizer: "From the organizer", moved: "New booth number" };

async function AlertsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/alerts");
  const before = toId(one((await searchParams).before));
  // "Worth the drive" stands here only as long as it is.
  const waits = correctMyWorth(user.id);
  const found = listNotifications(user.id, { limit: PAGE + 1, before });
  const items = found.slice(0, PAGE);
  // What an organizer wrote to everybody today is no row of its own: it says how it is now, and is gone tomorrow (src/lib/data/word-ring.ts).
  const shown: AlertItem[] = items.map((n) => ({
    id: n.id, label: KIND_LABEL[n.kind] ?? "Update", text: n.text, href: n.href, when: timeAgo(n.created_at), unread: n.read_at === null, stays: n.read_at === null && holdWaits(n),
  }));
  // Newest first, each to its place among the rows.
  for (const w of before ? [] : wordAlerts(user.id)) {
    const i = items.findIndex((n) => n.created_at < w.at), under = i < 0 ? shown.length : shown.findIndex((x) => x.id === items[i].id);
    shown.splice(under, 0, { id: -w.id, label: KIND_LABEL.organizer, text: w.text, href: w.href, when: timeAgo(w.at), unread: w.unread, stays: false });
  }

  return (
    <div className="page max-w-4xl!">
      <PageHeader title="Alerts" subtitle="Newest first." actions={<Button href={ROUTES.wants} variant="secondary" size="sm">Want list</Button>} />
      {!before && offlineEnabled() && <RingSwitch who={user.id} demo={isDemoAccount(user.email)} />}
      {!before && waits.map((w) => <p key={w} className="mb-4 text-muted">{w} <Link href={`${ROUTES.wants}#gone`} className="font-bold underline underline-offset-4">What went</Link></p>)}
      {shown.length === 0 ? (
        <EmptyState title={before ? "No older alerts" : "No alerts yet"} action={<Button href={before ? ROUTES.alerts : ROUTES.wants}>{before ? "Newest alerts" : "Go to my want list"}</Button>}>
          {!before && "Put a card on your want list. You get an alert here when a vendor adds it to a case at a show."}
        </EmptyState>
      ) : (
        <AlertList
          key={before ?? 0}
          unreadTotal={unreadNotificationCount(user.id) + unreadWords(user.id)}
          items={shown}
        />
      )}
      {(before || found.length > PAGE) && (
        <nav aria-label="Pages" className="mt-6 flex justify-between gap-3">
          {before ? <Button href={ROUTES.alerts} variant="secondary">Newest</Button> : <span />}
          {found.length > PAGE && <Button href={`${ROUTES.alerts}?before=${items[items.length - 1].id}`} variant="secondary">Older</Button>}
        </nav>
      )}
      {!before && <AutoRefresh everyMs={30_000} />}
    </div>
  );
}

export default withWord(AlertsPage);

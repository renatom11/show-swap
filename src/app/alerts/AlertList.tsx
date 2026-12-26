"use client";

import Link from "@/components/Link";
import { startTransition, useEffect, useState } from "react";
import { YesNo } from "@/components/icons";
import { signsOf } from "@/lib/hold-words";
import { cx } from "@/components/cx";
import { isRead, readHolds, useNews } from "@/components/line/news";
import { Badge, Panel, SubmitButton } from "@/components/ui";
import { markAllReadAction, markSeenAction } from "./actions";

export interface AlertItem {
  /** Below zero: what an organizer wrote to everybody (src/lib/data/word-ring.ts). */
  id: number;
  label: string;
  text: string;
  href: string;
  when: string;
  unread: boolean;
  /** New until they press OK or open it (src/lib/data/news.ts). */
  stays: boolean;
}

/**
 * Opening the page marks what is on it as read, which clears the bell. The "New" marks stay until you leave or press
 * the button, so you can still tell which ones you had not seen. The answer to a hold stays new until it is opened or put away.
 */
export function AlertList({ items, unreadTotal }: { items: AlertItem[]; unreadTotal: number }) {
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  useNews(); // one may be put away in the line above
  const unread = items.filter((i) => i.unread && !i.stays).map((i) => i.id);
  if (unread.some((id) => !fresh.has(id))) setFresh(new Set([...fresh, ...unread]));

  const isNew = (i: AlertItem) => (i.stays ? i.unread && !isRead(i.id) : fresh.has(i.id));
  const key = unread.join(",");
  useEffect(() => {
    if (key) startTransition(() => markSeenAction(key.split(",").map(Number)));
  }, [key]);

  return (
    <>
      {(fresh.size > 0 || unreadTotal > 0) && (
        <form action={async () => { await markAllReadAction(); setFresh(new Set()); }} className="mb-4">
          <SubmitButton variant="secondary" size="sm" pendingLabel="Marking…">Mark all read</SubmitButton>
        </form>
      )}
      <Panel padded={false} className="overflow-hidden">
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className={cx("relative px-4 py-3.5", isNew(i) && "bg-sunken", i.href && "hover:bg-sunken has-[a:focus-visible]:outline-3 has-[a:focus-visible]:-outline-offset-3 has-[a:focus-visible]:outline-focus")}>
              <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                {isNew(i) && <Badge tone="trade">New</Badge>}
                <span>{i.label}</span>
                <span aria-hidden="true">·</span>
                <span>{i.when}</span>
              </p>
              <p className="flex items-start gap-2 font-semibold">
                <YesNo yes={signsOf(i.text)[0]?.yes} className="mt-0.5 shrink-0" />
                <span className="min-w-0 wrap-anywhere">
                {i.href ? <Link href={i.href} onClick={() => { if (i.stays && isNew(i)) readHolds([i.id]); }} className="outline-none after:absolute after:inset-0">{i.text}</Link> : i.text}
                </span>
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

"use client";

import Link from "@/components/Link";
import { startTransition, useEffect, useState } from "react";
import { cx } from "@/components/cx";
import { Badge, Panel, SubmitButton } from "@/components/ui";
import { markAllReadAction, markSeenAction } from "./actions";

export interface AlertItem {
  id: number;
  label: string;
  text: string;
  href: string;
  when: string;
  unread: boolean;
}

/**
 * Opening the page marks what is on it as read, which clears the bell. The "New" marks stay until you leave or press
 * the button, so you can still tell which ones you had not seen.
 */
export function AlertList({ items, unreadTotal }: { items: AlertItem[]; unreadTotal: number }) {
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const unread = items.filter((i) => i.unread).map((i) => i.id);
  if (unread.some((id) => !fresh.has(id))) setFresh(new Set([...fresh, ...unread]));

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
            <li key={i.id} className={cx("relative px-4 py-3.5", fresh.has(i.id) && "bg-sunken", i.href && "hover:bg-sunken has-[a:focus-visible]:outline-3 has-[a:focus-visible]:-outline-offset-3 has-[a:focus-visible]:outline-focus")}>
              <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                {fresh.has(i.id) && <Badge tone="trade">New</Badge>}
                <span>{i.label}</span>
                <span aria-hidden="true">·</span>
                <span>{i.when}</span>
              </p>
              <p className="font-semibold wrap-anywhere">
                {i.href ? <Link href={i.href} className="outline-none after:absolute after:inset-0">{i.text}</Link> : i.text}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

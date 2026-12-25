"use client";
// The two numbers in the header that change while a page is open (./news.ts). `first`: as the page was drawn.
import { UnreadCount } from "@/components/UnreadCount";
import { useNews } from "./news";

export function InboxCount({ first, className }: { first: number; className?: string }) {
  const n = useNews()?.unread ?? first;
  return n > 0 ? <span className={className}><UnreadCount n={n} of="unread" /></span> : null;
}
export function BellCount({ first }: { first: number }) {
  const n = useNews()?.alerts ?? first;
  return (
    <>
      <span className="sr-only">Alerts{n > 0 && `, ${n} unread`}</span>
      {n > 0 && <span aria-hidden="true" className="absolute top-[6px] right-[6px] size-[12px] rounded-full border-2 border-surface bg-danger" />}
    </>
  );
}

import Link from "@/components/Link";

/** For a table without a number. No promise: nobody but the organizer knows whether one was booked, and an own list of theirs is never mentioned. */
export function NoNumber({ show }: { show: number }) {
  return <>You have no booth number here yet. If you have booked a table, ask the organizer. <Link href={`/inbox/new?organizer=${show}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Ask the organizer</Link></>;
}

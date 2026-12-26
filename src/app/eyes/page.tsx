import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { timeAgo } from "@/app/inbox/_lib/time";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { eyesCount, myEyes, type MyEyes } from "@/lib/data";

export const metadata: Metadata = { title: "Second looks", robots: { index: false } };

function state(r: MyEyes): string {
  switch (r.status) {
    case "open": return r.answers ? "The vendor answered" : r.taken ? "Somebody is looking" : "Waiting";
    case "answered": return r.answers ? "Answered" : "Answer hidden";
    case "cancelled": return "You took it back";
    case "gone": return "The card has gone";
    case "declined": return "The vendor would rather not";
    case "closed": return r.answers ? "The vendor answered" : "The doors closed";
    case "hidden": return "Taken down";
  }
}

async function MyEyesPage() {
  const user = await requireUser(ROUTES.eyes);
  const { asked, looked } = myEyes(user.id);
  const times = eyesCount(user.id);
  return (
    <div className="page max-w-2xl!">
      <PageHeader title="Second looks" subtitle="When you can’t be at a show, somebody who is there can look at a card for you." />
      {times > 0 && <p className="felt mb-8 rounded-xl p-5 text-xl font-bold">You’ve been someone’s eyes {times === 1 ? "once" : plural(times, "time")}.</p>}
      {asked.length === 0 && looked.length === 0 ? (
        <EmptyState title="Nothing yet" action={<Button href={ROUTES.shows}>Browse shows</Button>}>
          Open a card at a show that is on right now and tap “Ask for a second pair of eyes”.
        </EmptyState>
      ) : (
        <>
          <List title="You asked" rows={asked.map((r) => ({ r, note: state(r) }))} />
          <List title="You looked" rows={looked.map((r) => ({ r, note: r.thanked ? "They said thank you" : "Sent" }))} />
        </>
      )}
    </div>
  );
}

function List({ title, rows }: { title: string; rows: { r: MyEyes; note: string }[] }) {
  if (!rows.length) return null;
  return (
    <section className="mb-8">
      <h2 className="type-title mb-2 text-xl">{title}</h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {rows.map(({ r, note }) => (
          <li key={r.id}>
            <Link href={`/eyes/${r.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-sunken">
              <span className="min-w-0"><span className="block font-bold wrap-anywhere">{r.title}</span><span className="block text-sm text-muted wrap-anywhere">{r.show_name}, {timeAgo(r.at)}</span></span>
              <span className="max-w-32 shrink-0 text-right text-sm font-bold">{note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default withWordAlong(MyEyesPage);

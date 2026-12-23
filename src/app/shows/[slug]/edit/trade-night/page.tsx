import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Button, EmptyState, Input, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getNightSetup, getShowBySlug, getShowHours, MAX_NIGHT_SEATS, MAX_NIGHT_TABLES, MIN_NIGHT_SEATS } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { timeValue } from "@/lib/hours";
import { longDay } from "@/lib/trade-night/words";
import { cancelAction, setUpAction } from "../../trade-night/actions";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Trade night", robots: { index: false } };

export default async function SetUpNightPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const user = await requireUser(`${base}/edit/trade-night`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Trade night</h1>
        <EmptyState title="Only the organizer can set this up" action={<Button href={`${base}/trade-night`}>To the trade night</Button>}>You’re signed in as {user.name}.</EmptyState>
      </div>
    );
  }
  const night = getNightSetup(user.id, show.id);
  const days = getShowHours(show);
  const again = night?.info.state === "over";
  // Right after the doors close, when that is known.
  const closes = days[0]?.closes ?? null;
  const starts = night?.starts ?? (closes !== null && closes < 22 * 60 ? closes : 18 * 60), ends = night?.ends ?? Math.min(starts + 120, 1439);
  const dayOf = (i: number) => longDay(new Date(Date.parse(show.starts_on) + i * 86_400_000).toISOString().slice(0, 10));
  return (
    <div className="page-narrow">
      <p className="mb-1"><Link href={night ? `${base}/trade-night` : `${base}/edit`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{night ? "Trade night" : "Edit show"}</Link></p>
      <PageHeader title="Trade night" subtitle={`Every ${night?.info.round_minutes ?? 25} minutes ShowSwap seats the room so that people meet somebody with a card they want. You need tables, chairs and this form.`} />
      {!night && showPhase(show) === "past" ? <EmptyState title="This show is over" action={<Button href={base}>Back to the show</Button>}>A trade night is part of a show that is still to come.</EmptyState> : (
        <Panel>
          {again && <p className="mb-4 font-bold">The last one is over. Pick another day or time for a new one.</p>}
          <ActionForm action={setUpAction.bind(null, show.id)} className="space-y-5">
            {days.length > 1 && <Select name="day" label="Day" defaultValue={String(night?.day_no ?? 0)} options={days.map((_, i) => ({ value: String(i), label: dayOf(i) }))} />}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-4">
              <Input name="starts" type="time" label="Start" defaultValue={timeValue(starts)} required />
              <Input name="ends" type="time" label="End" defaultValue={timeValue(ends)} required />
            </div>
            <Input name="place" label="Where" defaultValue={night?.place ?? ""} maxLength={80} placeholder="Hall B, next to the food" optional />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-4">
              <Input name="tables" type="number" inputMode="numeric" min={1} max={MAX_NIGHT_TABLES} label="Tables" defaultValue={night?.tables ?? 10} required />
              <Input name="seats" type="number" inputMode="numeric" min={MIN_NIGHT_SEATS} max={MAX_NIGHT_SEATS} label="Seats at each" defaultValue={night?.seats ?? 6} required />
            </div>
            <p className="text-sm text-muted">Put a number on every table, from 1. Unused tables stay empty until more people come.{night && night.people > 0 && !again && " Whoever is in gets an alert when the time or the place changes."}</p>
            <SubmitButton size="lg" pendingLabel="Saving…">{night && !again ? "Save changes" : "Switch it on"}</SubmitButton>
          </ActionForm>
        </Panel>
      )}
      {night && (
        <details className="mt-6">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center text-muted underline underline-offset-4">{again ? "Take it off the show" : "Cancel the trade night"}</summary>
          <p className="mb-3">It leaves the show page, and everything about it is deleted.{!again && night.people > 0 && " Everybody who is in gets an alert."}</p>
          <ActionForm action={cancelAction.bind(null, show.id)}><SubmitButton variant="danger" pendingLabel="One moment…">{again ? "Take it off" : "Cancel it"}</SubmitButton></ActionForm>
        </details>
      )}
    </div>
  );
}

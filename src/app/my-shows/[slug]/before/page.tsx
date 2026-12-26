import { clockAt } from "@/lib/clock";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { withWordAlong } from "@/components/word/with-word";
import { BeforeRound } from "@/components/before/BeforeRound";
import { formatDateRange, plural } from "@/components/format";
import Link from "@/components/Link";
import { PocketKeeper } from "@/components/pocket/PocketKeeper";
import { Input, Notice, PageHeader, Panel, Radio, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MAX_LINE } from "@/lib/before/round";
import { beforePage, getRegistration, getShowBySlug, glassGaps, isPocketable, type Before, type MyDoors } from "@/lib/data";
import { offlineEnabled } from "@/lib/pocket/worker";
import type { Show } from "@/lib/types";
import type { RouteProps } from "../../../cards/_lib/options";
import { beenAction, dealerDoorsAction } from "./actions";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Before the doors at ${show.name}` : "Show not found" };
}
const clock = (ms: number, show: Show) => clockAt(ms, show.timezone);
const day = (ms: number, show: Show) => new Date(ms).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: show.timezone });

async function BeforePage({ params }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/before`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const at = new Date(), page = beforePage(user.id, show.id, at);
  if (!page) redirect(`/my-shows/${show.slug}`);
  const { state, view, mine } = page;
  if (state.state === "open") redirect(`/my-shows/${show.slug}?doors=open`);
  // One line about their own table: what sold yesterday left room under the glass.
  const reg = getRegistration(user.id, show.id), gaps = reg && glassGaps(user.id, reg.id), glass = `/my-shows/${show.slug}/glass`;
  const until = `${clock(state.until, show)}${state.said ? "" : ", our guess: the organizer has not said when they open"}`;
  return (
    <div className="page max-w-5xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="Before the doors" subtitle={state.state === "on" && !state.example ? `The doors open at ${until}. Visitors see nothing of this page.` : "The tables worth a visit while everybody is still setting up. Visitors see nothing of this page."} className="mb-4! md:mb-5!" />
      {state.example && (
        <Notice className="mb-5">This is a demo. {show.name} is not on yet: this is the round as it would be at {clock(state.at, show)} on its first morning, {formatDateRange(state.day, state.day)}. At a real show it opens the evening before and closes when the doors open.</Notice>
      )}
      {reg && (gaps || (gaps === null && state.state !== "later")) && (
        <p className="mb-5 text-lg leading-snug" data-glass>{gaps ? <><b>{plural(gaps, "card")} left your glass.</b> <Link href={glass} className="font-bold underline underline-offset-4">See what goes in</Link></> : <Link href={glass} className="font-bold underline underline-offset-4">Lay out my case</Link>}</p>
      )}
      {state.state === "later"
        ? <p className="max-w-2xl text-lg leading-snug">Your round opens on {day(state.from, show)} at {clock(state.from, show)}, and closes when the doors open at {until}.</p>
        : view ? <BeforeRound slug={show.slug} view={view} served={at.getTime()} send={beenAction.bind(null, show.id)} />
          : <p className="max-w-2xl text-lg leading-snug">There is no round for you: your case is not on this show’s pages right now.</p>}
      <OwnTable show={show} mine={mine} state={state} />
      {view && offlineEnabled() && isPocketable(show) && <PocketKeeper slug={show.slug} who={user.id} />}
    </div>
  );
}

function OwnTable({ show, mine, state }: { show: Show; mine: MyDoors; state: Before }) {
  return (
    <Panel as="section" title="Other dealers at your table" className="mt-8 max-w-2xl">
      <ActionForm action={dealerDoorsAction.bind(null, show.id)} className="space-y-4">
        <fieldset>
          <legend className="sr-only">May other dealers come by before the doors open?</legend>
          <Radio name="welcome" value="" defaultChecked={mine.welcome === ""} label="Say nothing" hint="You can be on somebody’s round." />
          <Radio name="welcome" value="yes" defaultChecked={mine.welcome === "yes"} label="Dealers welcome before the doors" />
          <Radio name="welcome" value="no" defaultChecked={mine.welcome === "no"} label="Not before the doors, please" hint="Takes you off everybody’s round. Your own stays." />
        </fieldset>
        <Input label="A line for dealers who are welcome" optional name="line" defaultValue={mine.line} maxLength={MAX_LINE} placeholder={`Deal on lots until ${clock(state.until - 3_600_000, show).replace(/:00 [AP]M$/, "")}`} hint="No prices or percentages: you agree those at the table." autoComplete="off" />
        <SubmitButton variant="secondary" pendingLabel="Saving…">Save</SubmitButton>
      </ActionForm>
      <p className="mt-4 text-sm text-muted">Only vendors at this show see this. The organizer gets the number of tables that take part, from three up, and no names.</p>
    </Panel>
  );
}

export default withWordAlong(BeforePage);

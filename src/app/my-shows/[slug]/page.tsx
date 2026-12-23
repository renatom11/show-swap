import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import { PhasePill } from "@/components/ShowCard";
import { AtTable } from "@/components/table/AtTable";
import { TrailStrip } from "@/components/trail/TrailStrip";
import { Button, EmptyState, Notice, Panel, SubmitButton, Textarea } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { caseDemand, getCase, getRegistration, getShowBySlug, getShowMap, listForVendor, loopsWaitingCount, marketValues, packList, packProgress, vendorAsks } from "@/lib/data";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { formatDateRange, showPhase } from "@/lib/format";
import { ActionForm } from "../../cards/_components/ActionForm";
import { toId, type RouteProps } from "../../cards/_lib/options";
import { BoothField } from "../_components/BoothField";
import { JoinForm } from "../_components/JoinForm";
import { NO_HOLDS } from "../_lib/holdWords";
import { holdsFor } from "../_lib/holds";
import { leaveShowAction, updateBoothAction } from "../actions";
import { CaseManager, type CaseItem } from "./CaseManager";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  return { title: show ? `My case at ${show.name}` : "Show not found" };
}

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export default async function MyCasePage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const sp = await searchParams;
  const phase = showPhase(show);
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const reg = getRegistration(user.id, show.id);

  const heading = (
    <header className="mb-6">
      <p className="mb-3 text-sm"><Link href="/my-shows" className="font-bold underline underline-offset-4">My shows</Link></p>
      <div className="flex items-start gap-4">
        {reg && <BoothTag booth={reg.booth} size="lg" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="type-display min-w-0 text-2xl wrap-break-word md:text-4xl">{reg ? "My case" : "Join this show"}</h1>
            <PhasePill phase={phase} />
          </div>
          <p className="mt-1.5 font-semibold">
            <Link href={`/shows/${show.slug}`} className="underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{show.name}</Link>
          </p>
          <p className="text-sm text-muted">{[formatDateRange(show.starts_on, show.ends_on), place].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
    </header>
  );

  if (!reg) {
    return (
      <div className="page-narrow">
        {heading}
        {phase === "past" ? (
          <EmptyState title="This show is over" action={<Button href="/my-shows">See open shows</Button>}>You were not signed up as a vendor for it.</EmptyState>
        ) : (
          <Panel title="Sign up as a vendor">
            <p className="mb-4 text-muted">
              Once you join, you get a display case for this show. Fill it from your collection, say which cards are on the floor, behind the case or at home, and update it from your phone during the show.
            </p>
            <JoinForm showId={show.id} showName={show.name} />
          </Panel>
        )}
      </div>
    );
  }

  const boothLabels = getShowMap(show.id)?.booths.map((b) => b.label);
  const offMap = boothLabels !== undefined && !isNoBooth(reg.booth) && matchBooths(reg.booth, boothIndex(boothLabels)).length === 0;
  const inCase = getCase(reg.id);
  const holds = holdsFor(user.id, inCase.map((e) => ({ show_card_id: e.show_card_id, card_id: e.id, quantity: e.quantity })));
  const entries: CaseItem[] = inCase.map((e) => ({
    show_card_id: e.show_card_id, card_id: e.id, name: e.name, category: e.category, set_name: e.set_name, card_number: e.card_number,
    year: e.year, variant: e.variant, condition: e.condition, grader: e.grader, grade: e.grade,
    image_url: e.image_url, intent: e.intent, location: e.location, status: e.status, holds: holds.get(e.show_card_id) ?? NO_HOLDS,
  }));
  const values = marketValues(inCase.map((e) => e.id));
  const waiting = listForVendor(user.id, { showId: show.id, status: "pending" }).length;
  const loops = loopsWaitingCount(user.id, show.id);
  const demand = caseDemand(user.id, show.id);
  const asks = vendorAsks(user.id, show.id);
  const packing = packProgress(packList(user.id, show.id));
  const added = toId(first(sp.added)) ?? (first(sp.added) === "0" ? 0 : undefined);
  const skipped = toId(first(sp.skipped)) ?? 0;
  const soldElsewhere = toId(first(sp.sold)) ?? 0;

  return (
    <div className="page">
      {heading}
      {first(sp.joined) && <Notice tone="success" className="mb-4">You are in. Now put some cards in your case.</Notice>}
      {added !== undefined && (
        <Notice tone={added > 0 ? "success" : "info"} className="mb-4">
          {added > 0 ? `${plural(added, "card")} added to your case.` : "No new cards were added."}
          {skipped > 0 && ` ${plural(skipped, "card")} ${skipped === 1 ? "was" : "were"} already in it and ${skipped === 1 ? "was" : "were"} left alone.`}
          {soldElsewhere > 0 && ` ${plural(soldElsewhere, "card")} ${soldElsewhere === 1 ? "was" : "were"} left out because you already sold or traded ${soldElsewhere === 1 ? "it" : "them"} at another show.`}
        </Notice>
      )}
      {offMap && (
        <Notice className="mb-4">Booth {reg.booth} isn’t on the map; check with the organizer. People can still find your case by name and by card.</Notice>
      )}
      {waiting > 0 && (
        <Notice className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>{waiting === 1 ? "1 person is" : `${waiting} people are`} waiting to hear if you will hold a card.</span>
          <Link href="/reservations?tab=requests" className="underline underline-offset-4">Answer hold requests</Link>
        </Notice>
      )}

      <AtTable show={show} userId={user.id} />
      <TrailStrip show={show} userId={user.id} />

      <div className="mb-6 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-3">
        <Button href={`/my-shows/${show.slug}/add`} className="col-span-2">Add cards to the case</Button>
        <Button href={`/shows/${show.slug}/vendors/${reg.id}`} variant="secondary">See it as a buyer</Button>
        <Button href="/reservations?tab=requests" variant="secondary">Hold requests</Button>
        <Button href={`/my-shows/${show.slug}/sign`} variant="secondary">Print a booth sign</Button>
        <Button href={`/shows/${show.slug}/loops`} variant="secondary">
          Trade loops
          {loops > 0 && <span className="type-number min-w-6 rounded-full bg-danger px-1.5 text-center text-sm leading-6 text-on-danger">{loops}<span className="sr-only"> waiting for your answer</span></span>}
        </Button>
      </div>

      <Panel className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="min-w-0 basis-72 grow">
          {asks.canAnswer.length > 0 && phase !== "past" ? (
            <>
              <b>{asks.canAnswer.length === 1 ? "People are asking for a card" : `People are asking for ${asks.canAnswer.length} cards`} nobody has here, and you do.</b>{" "}
              <span className="text-muted">Most asked: {asks.canAnswer[0].label}, by {asks.canAnswer[0].people} people.</span>
            </>
          ) : (
            <><b>What people ask for</b> <span className="text-muted">Every card search at this show, next to what you own.</span></>
          )}
        </p>
        <Button href={`/my-shows/${show.slug}/asks`} variant="secondary">See what people ask for</Button>
      </Panel>

      <Link href={`/my-shows/${show.slug}/pack`} className="mb-6 flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface px-4 py-2.5 hover:border-ink">
        <span className="min-w-0">
          <b className="block">{phase === "past" ? "Pack up" : "Packing list"}</b>
          <span className="block text-sm text-muted">
            {phase === "past" ? "Check that everything unsold is back in the box."
              : [
                  `${packing.packed} of ${packing.total} packed`,
                  packing.promisesLeft > 0 && `${plural(packing.promisesLeft, "promise")} not in the box`,
                  packing.waiting > 0 && `${plural(packing.waiting, "person", "people")} waiting to hear if you bring a card`,
                ].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span aria-hidden="true" className="text-xl font-bold">→</span>
      </Link>

      {demand.wants > 0 && (
        <p className="mb-6">
          <b>People are looking for {demand.cards === 1 ? "1 card" : `${demand.cards.toLocaleString("en-US")} cards`} in your case.</b>{" "}
          <span className="text-muted">{demand.wants === 1 ? "1 want list entry matches" : `${demand.wants.toLocaleString("en-US")} want list entries match`}.</span>
        </p>
      )}

      {entries.length === 0 ? (
        <EmptyState
          title="Your case is empty"
          action={
            <>
              <Button href={`/my-shows/${show.slug}/add`}>Add cards</Button>
              <Button href="/cards/import" variant="secondary">Import your collection</Button>
            </>
          }
        >
          Pick cards from your collection, or drop in a whole list. You say where each one is: on the floor, behind the case or not at the show.
        </EmptyState>
      ) : (
        <CaseManager entries={entries} values={values} showId={show.id} showSlug={show.slug} />
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Panel title="Booth details">
          <ActionForm action={updateBoothAction.bind(null, reg.id)} className="space-y-4">
            <BoothField labels={boothLabels} defaultValue={reg.booth} key={`b-${reg.booth}`} hint="Empty shows as “TBA”." />
            <Textarea label="What you are bringing" name="blurb" defaultValue={reg.blurb} key={`t-${reg.blurb}`} optional maxLength={300} rows={2} hint="One or two lines people see next to your name." />
            <SubmitButton variant="secondary" pendingLabel="Saving…">Save booth details</SubmitButton>
          </ActionForm>
        </Panel>
        <Panel title="Leave this show">
          <details>
            <summary className="font-bold text-danger-text">I am not vending at this show any more</summary>
            <ActionForm action={leaveShowAction.bind(null, show.id)} className="mt-3 space-y-3">
              <p>
                Leaving takes down your case for {show.name}{entries.length > 0 ? ` (${plural(entries.length, "card")})` : ""} and drops any holds people have on those cards. Your collection and lists are not touched.
              </p>
              <SubmitButton variant="danger" pendingLabel="Leaving…">Yes, leave the show</SubmitButton>
            </ActionForm>
          </details>
        </Panel>
      </div>
    </div>
  );
}

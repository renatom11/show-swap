import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ROUTES } from "@/components/routes";
import { Button, EmptyState, Notice } from "@/components/ui";
import { MIN_PASSWORD_LENGTH, getCurrentUser } from "@/lib/auth";
import { boothHolder, getRegistration, invitedAs, joinedBy, getShowMap, getShowOnly, quickView, wishedHere, myDigBoxes, offByOrganizer } from "@/lib/data";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { showPhase } from "@/lib/format";
import { boothIn } from "@/lib/paper-list";
import { plainText } from "@/lib/plain-text";
import { one } from "../../../_lib/form";
import type { RouteProps } from "../../../cards/_lib/options";
import { SpareLine } from "../../../_home/SpareLine";
import { QuickTable } from "./QuickTable";
import { StartForm } from "./StartForm";
import { TickNote } from "../../_components/TickNote";
import { noCards } from "@/lib/tables/none";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowOnly((await params).slug);
  return { title: show ? `Your table at ${show.name}` : "Show not found" };
}

/** As many as somebody reads with a customer waiting, and some to follow. */
const WISHES = 12;

async function QuickPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const show = getShowOnly(slug);
  if (!show) notFound();
  const here = `/my-shows/${show.slug}/quick`, phase = showPhase(show);
  const user = await getCurrentUser();
  const reg = user && getRegistration(user.id, show.id);
  const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
  if (phase === "past") {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Your table at {show.name}</h1>
        <EmptyState title="This show is over" action={<Button href={reg ? `/my-shows/${show.slug}` : ROUTES.shows}>{reg ? "My case" : "See open shows"}</Button>}>
          {reg ? "Your case is kept as it was." : "Tables can be put up while a show is on or still to come."}
        </EmptyState>
      </div>
    );
  }
  // Before any field, and before there is an account for it.
  if (show.called_off && !reg) {
    return (
      <div className="page-narrow">
        <p className="text-sm"><Link href={`/shows/${show.slug}`} className={LINK}>{show.name}</Link></p>
        <h1 className="sr-only">Your table at {show.name}</h1>
        <EmptyState title="This show is called off" action={<Button href={ROUTES.shows}>See open shows</Button>}>Its organizer said so, and nobody can join it now.</EmptyState>
      </div>
    );
  }
  if (!user || !reg) {
    // The organizer's invitation for one line of their list: booth and shop come from there, and from the address never a word (src/lib/data/invited.ts).
    // An older link has the booth in it: that goes in the field while it is free.
    const sp = await searchParams, code = one(sp.i).slice(0, 16), as = invitedAs(show, code, user?.id), given = as && as !== "used" ? as : { booth: "", name: "" };
    const older = boothIn(plainText(one(sp.booth)).slice(0, 20)), booth = older && !boothHolder(show.id, older) ? older : "";
    const back = given.booth || given.name ? `${here}?i=${code}` : booth ? `${here}?${new URLSearchParams({ booth })}` : here;
    return (
      <div className="page-narrow">
        <p className="text-sm"><Link href={`/shows/${show.slug}`} className={LINK}>{show.name}</Link></p>
        <h1 className="type-display text-2xl md:text-4xl">Your table in three minutes</h1>
        <p className="mt-2 mb-2 md:text-lg">{given.booth ? "Ten" : "Your booth number, then ten"} of your cards. {phase === "live" ? "Visitors here find you" : "Visitors can find you"} after the first one.{!given.booth && " Leave the number out if you do not have it yet."}</p>
        <p className="mb-5 text-muted">Your cards are in an app, a spreadsheet or your notes? You can bring the file in or paste the list after this step.</p>
        {as === "used" && <Notice className="mb-4">Somebody has joined with this link already. Was it you? Then sign in. If not, write to the organizer.</Notice>}
        {/* The organizer gave the line a new link, or took it off the list. Whose it was is nobody's business who only has the old link. */}
        {code && !as && user?.id !== show.organizer_id && <Notice className="mb-4"><b>This invitation is not good any more.</b> The organizer may have sent you a newer message: use the link in that one. Is this the newest you have? Answer it and ask for a new link.</Notice>}
        <StartForm given={given} me={user?.name} booth={booth} invite={given.booth || given.name ? code : ""} labels={getShowMap(show.id)?.booths.map((b) => b.label)} slug={show.slug} signedIn={Boolean(user)} minPassword={MIN_PASSWORD_LENGTH} />
        {!user && <p className="mt-4 text-center">Have an account? <Link href={`${ROUTES.signIn}?next=${encodeURIComponent(back)}`} className={LINK}>Sign in</Link></p>}
      </div>
    );
  }
  if (reg.removed_at) {
    return (
      <div className="page-narrow">
        <h1 className="type-display mb-4 text-2xl md:text-4xl">Your table</h1>
        <Notice tone="error">Your case is not on this show’s pages: {offByOrganizer(reg.removed_at) ? "the organizer took your table off this show" : "the people who run ShowSwap took it down"}. <Link href={`/my-shows/${show.slug}`} className="font-bold underline underline-offset-4">My case</Link></Notice>
      </div>
    );
  }
  const map = getShowMap(show.id), offMap = map !== null && !isNoBooth(reg.booth) && !matchBooths(reg.booth, boothIndex(map.booths.map((b) => b.label))).length;
  const view = quickView(user.id, show, reg), code = one((await searchParams).i).slice(0, 16), invited = code !== "" && joinedBy(show, code, user.id);
  return (
    <>
    {noCards(reg) && <div className="page-narrow pb-0!"><TickNote reg={reg} /></div>}
    <QuickTable
      who={user.id} showId={show.id} slug={show.slug} booth={reg.booth} invited={invited} offMap={offMap} vendorId={reg.id} partial={Boolean(reg.partial) || view.shown === 0} known={{ lines: view.lines, shown: view.shown, looked: view.looked, room: view.room }} buying={view.buying} spare={<SpareLine userId={user.id} email={user.email} boxed />} boxes={myDigBoxes(user.id).length > 0}
      wishes={wishedHere(user.id, show).slice(0, WISHES).map((w) => ({ label: w.label, people: w.people }))}
    />
    </>
  );
}

export default withWordAlong(QuickPage);

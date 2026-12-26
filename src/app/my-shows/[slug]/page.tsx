import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import { cx } from "@/components/cx";
import { tablesOf } from "@/lib/booths";
import { SoldList } from "../_components/SoldList";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Across } from "@/components/across/Across";
import { CalledOff } from "@/components/CalledOff";
import { BoothTag } from "@/components/BoothTag";
import { plural } from "@/components/format";
import { PhasePill } from "@/components/ShowCard";
import { KidsField } from "@/components/kids/KidsField";
import { TableLine } from "@/components/line/TableLine";
import { OfferAlone } from "@/components/offered/OfferAlone";
import { PocketKeeper } from "@/components/pocket/PocketKeeper";
import { Ring } from "@/components/ring/Ask";
import { TableWatch } from "@/components/table/TableWatch";
import { Button, EmptyState, Notice, Panel, SubmitButton } from "@/components/ui";
import { FirstFromForm } from "@/components/FirstFrom";
import { requireUser } from "@/lib/auth";
import { backMarks, buyingOf, myDigBoxes, asidesIn, backTimes, cameFor, tradedFor, lineAsk, nameAsk, NO_AGAIN_DAYS, kidsHuntsPast, beforeDoors, caseDemand, caseLots, casePlaces, ownNotes, shopMarksOf, countMyCards, getCase, inviteFor, isPocketable, listBlocked, listVendors, lotTags, myHelp, offersOpen, caseValues, getRegistration, nameTwins, getShowBySlug, getShowMap, fromOrganizer, lastCase, myAway, myBoxes, tableLine, readMissing, sawMissing, canCover, coveredCards, notMine, isSoldCopy, stillOwned, offByOrganizer, readAgainFor, twiceFor, salesKept, withoutSport } from "@/lib/data";
import { NoNumber } from "../_components/NoNumber";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { formatDateRange, showPhase } from "@/lib/format";
import { offlineEnabled } from "@/lib/pocket/worker";
import { sweepBreaksLater } from "../../_lib/away";
import { MissingNote } from "@/components/missing/MissingNote";
import { sweepMissingLater } from "../../_lib/missing";
import { sweepWorthLater } from "../../_lib/worth";
import { ActionForm } from "../../cards/_components/ActionForm";
import { toId, type RouteProps } from "../../cards/_lib/options";
import { BoothField } from "../_components/BoothField";
import { SameName } from "@/components/SameName";
import { NewName, OldLine } from "@/components/NewName";
import { FromOrganizer, OrganizerNotes } from "../_components/FromOrganizer";
import { MoreTools, NowList, ToolRow } from "../_components/CaseTop";
import { ReadBetter } from "../_components/ReadBetter";
import { TwiceHere } from "../_components/TwiceHere";
import { Invitation } from "../_components/Invitation";
import { JoinForm } from "../_components/JoinForm";
import { caseCount } from "../_lib/caseCount";
import { piecesOf } from "@/lib/several";
import { NO_HOLDS } from "../_lib/holdWords";
import { holdsFor } from "../_lib/holds";
import { leaveShowAction, updateBoothAction } from "../actions";
import { AwayControl } from "./away/AwayControl";
import { LastOne } from "./away/LastOne";
import { packRows } from "@/lib/rows";
import { CaseManager, type CaseItem } from "./CaseManager";
import { JustTaken } from "./JustTaken";
import { LastCase } from "./add/LastCase";
import { ROUTES } from "@/components/routes";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { caseTop } from "./caseTop";
import { Helping } from "../_components/Helping";
import { SendKept } from "@/components/quick/SendKept";
import { AskFor } from "./who/AskFor";
import { saysWords } from "@/lib/dig/boxes";
import { TICK_OFF, noCards } from "@/lib/tables/none";
import { LineField, NONE_GROUP, UNLESS_NONE } from "../_components/LineField";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  return { title: show ? `My case at ${show.name}` : "Show not found" };
}

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/** Vendors here whom this one has blocked. The other way round is never sent to a phone. */
function blockedHere(userId: number, showId: number): number[] {
  const blocked = new Set(listBlocked(userId).map((b) => b.id));
  return blocked.size ? listVendors(showId).filter((v) => blocked.has(v.user_id)).map((v) => v.id) : [];
}

async function MyCasePage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const sp = await searchParams;
  const phase = showPhase(show);
  const readAt = new Date(), early = beforeDoors(show, readAt), dealing = early?.state === "on" && !early.example;
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  const reg = getRegistration(user.id, show.id);

  const hall = hallHelp(show), QUIET = "inline-flex min-h-11 items-center text-muted underline underline-offset-4";
  const several = !!reg && tablesOf(reg.booth).length > 0, none = noCards(reg);
  const heading = (
    <header className="mb-4">
      <p className="text-sm"><Link href="/my-shows" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My table</Link></p>
      <div className="flex flex-wrap items-start gap-4">
        {reg && <BoothTag booth={reg.booth} size="lg" />}
        <div className={cx("flex-1", several ? "min-w-[min(100%,9rem)]" : "min-w-[min(100%,7.5rem)]")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="type-display min-w-0 text-2xl wrap-break-word md:text-4xl">{none ? "Your table" : reg ? "My case" : "Join this show with a table"}</h1>
            {!dealing && <PhasePill phase={phase} off={show.called_off} />}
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
    const invite = inviteFor(user.id, show, readAt), kept = salesKept(user.id, show.id);
    return (
      <div className="page-narrow">
        {heading}
        {first(sp.declined) && <Notice className="mb-4">You said no thanks, and that is that. The organizer can’t invite you again for {NO_AGAIN_DAYS} days.</Notice>}
        {kept > 0 && <Notice className="mb-4">Before you left this show you marked {plural(kept, "card")} sold or traded. That stays so. <SoldList slug={show.slug} past /></Notice>}
        {invite && <Invitation showId={show.id} {...invite} />}
        {show.called_off && phase !== "past" ? (
          <EmptyState title="This show is called off" action={<Button href="/my-shows">See open shows</Button>}>Its organizer said so, and nobody can join it now.</EmptyState>
        ) : phase === "past" ? (
          <EmptyState title="This show is over" action={<Button href="/my-shows">See open shows</Button>}>You were not signed up as a vendor for it.</EmptyState>
        ) : (
          <Panel title={invite ? "Or join with your booth number" : "Your table"} className={NONE_GROUP}>
            <p className={`mb-4 text-muted ${UNLESS_NONE}`}>
              You get a case on the show’s page. Next you bring your collection in and pick what comes along.
            </p>
            <JoinForm showId={show.id} />
            <p className={`mt-4 text-sm ${UNLESS_NONE}`}>No file of your collection? <Link href={`/my-shows/${show.slug}/quick`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Type in some cards</Link></p>
          </Panel>
        )}
      </div>
    );
  }

  const boothLabels = getShowMap(show.id)?.booths.map((b) => b.label);
  const offMap = boothLabels !== undefined && !isNoBooth(reg.booth) && matchBooths(reg.booth, boothIndex(boothLabels)).length === 0;
  const inCase = getCase(reg.id), tables = tablesOf(reg.booth), marks = shopMarksOf(user.id, inCase.map((e) => e.id)), notes = ownNotes(user.id, inCase.map((e) => e.id));
  const holds = holdsFor(user.id, inCase.map((e) => ({ show_card_id: e.show_card_id, card_id: e.id, quantity: e.lent ? 1 : e.quantity, held: e.held, part: e.part, away: e.away })));
  const lots = phase === "past" ? [] : caseLots(reg.id);
  const lotOf = lotTags(lots.length ? inCase.map((e) => e.show_card_id) : []);
  const values = caseValues(reg.id, inCase.map((e) => ({ card_id: e.id })));
  const covered = phase === "past" ? null : coveredCards(reg);
  const others = inCase.some((e) => e.lent) ? notMine(user.id, show.id) : [], whose = new Map(others.map((o) => [o.show_card_id, { owner: o.owner, cert: o.cert }]));
  const went = inCase.filter((e) => e.status === "traded").map((e) => e.id), came = cameFor(user.id, went), got = tradedFor(user.id, went), backs = backMarks(user.id, went);
  const hereToo = new Set(inCase.map((e) => e.id)), rest = stillOwned(user.id, [...new Set(inCase.flatMap((e) => (isSoldCopy(e) && !hereToo.has(e.copy_of!) ? e.copy_of! : [])))]);
  const entries: CaseItem[] = inCase.map((e) => ({
    show_card_id: e.show_card_id, card_id: e.id, name: e.name, category: e.category, set_name: e.set_name, card_number: e.card_number,
    year: e.year, variant: e.variant, condition: e.condition, grader: e.grader, grade: e.grade,
    image_url: e.image_url, intent: e.intent, location: e.location, status: e.status, holds: holds.get(e.show_card_id) ?? NO_HOLDS,
    ...(marks.get(e.id)?.sku && { sku: marks.get(e.id)!.sku }), table: tables.length ? e.at_table ?? "" : undefined, ...(marks.get(e.id)?.place && { place: marks.get(e.id)!.place }), ...(notes.has(e.id) && { note: notes.get(e.id) }),
    of: whose.get(e.show_card_id), ...(backs.has(e.id) && { back: backs.get(e.id) }), came: came.get(e.id), ...(got.has(e.id) && { got: got.get(e.id) }),
    stamp: phase === "live" && e.intent === "pc" && !e.lent, lot: lotOf.get(e.show_card_id), value: values[e.id] ?? null, quantity: e.quantity, copy_of: isSoldCopy(e) ? e.copy_of! : undefined, ...(isSoldCopy(e) && rest.has(e.copy_of!) && { rest: rest.get(e.copy_of!) }),
    cover: covered?.has(e.show_card_id) ? "on" : covered && canCover(e) ? "can" : undefined,
  }));
  // What was sold stays listed, also for a vendor who left and is back. The case is as good as empty then.
  const there = entries.filter((e) => e.status === "available" || e.status === "reserved").length;
  const owned = entries.length ? 0 : countMyCards(user.id), lastOne = !there && (entries.length || owned) && phase !== "past" && !none ? lastCase(user.id, show.id) : null;
  const noSport = phase === "past" ? 0 : withoutSport(reg.id, user.id).length;
  const demand = caseDemand(user.id, show.id);
  // To put something new on this page, add a line to ./caseTop.ts.
  const help = phase === "live" && !reg.removed_at ? myHelp(user.id, show.id, readAt) : null;
  const top = caseTop(user.id, show, reg, { offMap, noTable: tables.length ? entries.filter((e) => !e.table && (e.status === "available" || e.status === "reserved")).length : 0, none }, help, others);
  // A table that lists no cards has people in front of it as well.
  const away = phase === "live" && (entries.length > 0 || !reg.removed_at) ? myAway(user.id, show.id, readAt) : null;
  const line = phase === "live" && !reg.removed_at ? { who: user.id, base: `/shows/${show.slug}`, help: 0, first: tableLine(reg.id, show, readAt) } : null;
  const said = phase !== "past" && !reg.removed_at ? fromOrganizer(reg, show, readAt) : null, twins = said ? nameTwins(show.id, { id: reg.id, name: user.name }) : [], asked = said && nameAsk(show, user.id), oldLine = said && lineAsk(show.id, user.id);
  if (phase === "live") sweepBreaksLater(show.id);
  // The vendor is back from filling the case.
  if (phase !== "past") sweepWorthLater(show.id);
  sweepMissingLater();
  const noticed = first(sp.notice) ? first(sp.notice).split(".").slice(0, 5).flatMap((n) => readMissing(user.id, toId(n) ?? 0) ?? []).filter((n) => n.status === "open" && !inCase.some((e) => e.id === n.holding?.card_id)) : [];
  sawMissing(user.id, noticed.map((n) => n.id));
  const added = toId(first(sp.added)) ?? (first(sp.added) === "0" ? 0 : undefined);
  const skipped = toId(first(sp.skipped)) ?? 0, tickOff = first(sp.tick) === "off" && !none;
  const stay = toId(first(sp.stay)) ?? 0, soldElsewhere = toId(first(sp.sold)) ?? 0;

  /** In one tap, for whoever sells out of boxes: at the count of the cards that are listed, and where there are none yet. */
  const dig = phase === "past" || none ? null : myDigBoxes(user.id), boxLine = dig && (
    <p><Link href={`/my-shows/${show.slug}/boxes#nobody-lists`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4" data-boxes><span className="min-w-0 wrap-anywhere">{dig.length > 1 ? `Your boxes: ${dig.length} on your page` : dig.length ? `Your box: ${saysWords(dig[0].says, 2)}` : "Say what is in your boxes"}</span></Link></p>
  );
  /** Before the first card: the ways in, the booth and the way out, and nothing that needs cards. Not at a table that says what it buys, has boxes, says there is more than is listed, has somebody waiting with a number, or is away. */
  const bare = !entries.length && !none && phase !== "past" && reg.partial !== 1 && !dig?.length && !line?.first && (!away || away.state === "here") && !buyingOf(user.id, show, readAt);
  /** Something can be bought into this case now. */
  const open = offersOpen(show, readAt) && !reg.removed_at, skip = open || phase === "live" ? blockedHere(user.id, show.id) : [];
  /** Somebody waits for an answer: now a phone that rings is worth something. */
  const rings = open && (top.now.some((n) => n.key === "holds") || (line?.first?.waiting ?? 0) > 0);
  return (
    <div className="page">
      {heading}
      {offByOrganizer(reg.removed_at) && <Notice tone="error" className="mb-5">The organizer of {show.name} took your table off this show, so visitors do not see it. Your cards, holds, messages and notes are all still here. Only the organizer can let it back. <Link href={`/inbox/new?organizer=${show.id}`} prefetch={false} className="font-bold underline underline-offset-4">Write to the organizer</Link></Notice>}
      {show.called_off && phase !== "past" && <CalledOff className="mb-5">Your cards, holds and messages are still here. If the organizer puts it back on, your table is as you left it.</CalledOff>}
      {reg.removed_at && !offByOrganizer(reg.removed_at) && <Notice tone="error" className="mb-5">Your case is not on this show’s pages: the people who run ShowSwap took it down. Everything in it is still here, and holds you gave still stand.</Notice>}
      {first(sp.joined) && <Notice tone="success" className="mb-4">{none ? "You are in. People find you by your name, your booth and your line." : "You are in. Now put some cards in your case."}</Notice>}
      {first(sp.doors) && early?.state === "open" && <Notice className="mb-4">The doors are open, so the round before them is over. This is your table as usual.</Notice>}
      {added !== undefined && (
        <Notice tone={added > 0 ? "success" : "info"} className="mb-4">
          {added > 0 ? `${plural(added, "card")} added to your case.${phase === "past" ? "" : ` Visitors find them now${reg.booth ? `, at booth ${reg.booth}` : ""}.`}` : stay ? "" : "No new cards were added."}
          {stay > 0 && ` ${plural(stay, "card")} ${stay === 1 ? "stays" : "stay"} at your other show.`}
          {tickOff && ` ${TICK_OFF}`}
          {skipped > 0 && ` ${plural(skipped, "card")} ${skipped === 1 ? "was" : "were"} already in it and ${skipped === 1 ? "was" : "were"} left alone.`}
          {soldElsewhere > 0 && ` ${plural(soldElsewhere, "card")} ${soldElsewhere === 1 ? "was" : "were"} left out because you already sold or traded ${soldElsewhere === 1 ? "it" : "them"} at another show.`}
          {added > 0 && phase !== "past" && <> <Link href={`/shows/${show.slug}/vendors/${reg.id}`} className="font-bold underline underline-offset-4">See it as they do</Link></>}
        </Notice>
      )}

      {toId(first(sp.moved)) && <Notice tone="success" className="mb-4">{plural(toId(first(sp.moved))!, "card")} at the right table now.</Notice>}
      <TwiceHere found={twiceFor(user.id)} />
      <ReadBetter found={readAgainFor(user.id)} />
      {noSport > 0 && <p className="mb-4 rounded-xl border border-line-strong bg-surface px-3 py-2 md:px-4"><b>{plural(noSport, "card")} {noSport === 1 ? "has" : "have"} no sport.</b> People who look at Baseball, for example, do not find {noSport === 1 ? "it" : "them"}. <Link href={`/my-shows/${show.slug}/sport`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Say what {noSport === 1 ? "it is" : "they are"}</Link></p>}
      <SendKept who={user.id} slug={show.slug} />
      {noticed.map((n) => <MissingNote key={n.id} notice={n} named forCase={show.slug} className="mb-4" />)}

      {top.tables !== null && <TableWatch href={`/shows/${show.slug}/live?of=table`} version={top.tables} everyMs={help?.helpers.length ? 5_000 : 15_000} />}
      {/* A table without cards has its numbers to look after, and nothing that comes before them. Somebody is standing there with a question: that comes first. An empty table only says so above it while it is empty. */}
      {line && away && <LastOne showVendorId={reg.id} slug={show.slug} first={line.first} />}
      {line && <TableLine {...line} always={none} />}
      {said && <FromOrganizer id={reg.id} said={said} />}
      {asked && <NewName ask={asked} name={user.name} />}
      {oldLine && <OldLine why={oldLine} />}
      {twins.length > 0 && <SameName twins={twins} base={`/shows/${show.slug}`} ask={(t) => (show.organizer_id === user.id || t.user_id === show.organizer_id ? 0 : t.id)} className="mb-4 rounded-xl border border-line px-4 py-2" />}
      <div className="mb-6 flex flex-col">
        {(phase === "live" || open) && entries.length > 0 && <AskFor have={phase === "live"} buy={open} />}
        {(entries.length > 0 || top.now.length > 0) && <NowList items={top.now} />}
        {rings && <Ring who={user.id} why="table" className="mb-5" />}
        {away && !bare && <div className={away.state === "here" ? undefined : "order-first"}><AwayControl showVendorId={reg.id} slug={show.slug} view={away} now={readAt.getTime()} line={line ?? { who: user.id, base: `/shows/${show.slug}`, help: 0, first: null }} /></div>}
        {entries.length > 0 && <><ToolRow tools={top.tools} /><MoreTools tools={top.tools.filter((t) => !t.daily)} /></>}
        {phase === "live" && entries.length > 0 && !reg.removed_at && <Helping help={help} showId={show.id} slug={show.slug} />}
      </div>

      {entries.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="type-title text-xl">{caseCount({ there, gone: entries.length - there, pieces: piecesOf(entries.filter((e) => e.status !== "sold" && e.status !== "traded")) })}</h2>
            {demand.cards > 0 && (
              <p className="text-sm leading-snug text-muted">
                {demand.people.toLocaleString("en-US")} people are looking for {demand.cards === 1 ? "one of them" : `${demand.cards.toLocaleString("en-US")} of them`}.
              </p>
            )}
            {boxLine}
          </div>
          <Button href={`/my-shows/${show.slug}/add`} className="shrink-0">Add cards</Button>
        </div>
      )}

      {lastOne && <LastCase showId={show.id} slug={show.slug} last={lastOne} className="mb-4" />}
      {entries.length === 0 && <JustTaken showId={show.id} className="mb-4" />}
      {entries.length === 0 ? !none && (
        <EmptyState
          title="Your case is empty"
          action={
            <>
              <Button href={owned ? `/my-shows/${show.slug}/add` : `/cards/import?show=${show.slug}`}>{owned ? "Add cards" : "Import your collection"}</Button>
              {phase !== "past" ? <Button href={`/my-shows/${show.slug}/quick`} variant={owned ? "secondary" : "primary"}>Type in some cards</Button> : !owned && <Button href="/cards/new" variant="secondary">Add a card by hand</Button>}
              {phase !== "past" && <Link href={`/cards/import?show=${show.slug}&list=1`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Paste a list from your notes</Link>}
            </>
          }
        >
          {owned
            ? `Pick from the ${plural(owned, "card")} in your collection. You say where they will be: on the floor, behind the case or not at the show.`
            : "Your collection is empty too. Bring it over from Collectr, Alt, Card Ladder, Rare Candy or a spreadsheet." + (phase !== "past" ? " No app? Type a few cards." : "")}
          {boxLine}
          {bare && <p className="mt-3"><Link href={`/my-shows/${show.slug}/buy`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Only here to buy? Say what you buy</Link></p>}
        </EmptyState>
      ) : (
        <CaseManager asides={Object.fromEntries(asidesIn(reg.id, show, user.id))} backs={phase === "live" ? backTimes(show) : null} dealing={dealing} tables={tables} entries={packRows(entries)} showId={show.id} showSlug={show.slug} boxes={phase === "past" ? null : { ...myBoxes(user.id), who: user.id }} lots={phase === "past" ? null : lots.map((l) => ({ id: l.id, name: l.name, size: l.size }))} offer={open ? { who: user.id, first: typeof sp.offer === "string" ? sp.offer.slice(0, 120) : null, table: reg.id, skip } : null} room={phase === "live" ? { showVendorId: reg.id, vendorName: user.name, skip } : null} />
      )}

      {open && !entries.length && !none && (!bare || sp.offer !== undefined) && <OfferAlone slug={show.slug} who={user.id} table={reg.id} skip={skip} first={first(sp.offer).slice(0, 120)} />}
      {phase === "live" && !bare && <Across slug={show.slug} />}
      {/* The search says who else has a card, also when the signal goes. */}
      {offlineEnabled() && isPocketable(show) && <PocketKeeper slug={show.slug} who={user.id} />}

      {entries.length === 0 && !bare && <div className={none ? undefined : "mt-8"}><MoreTools tools={top.tools} /></div>}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Panel title={<span id="booth">Booth details</span>}>
          {isNoBooth(reg.booth) && phase !== "past" && show.organizer_id !== user.id && <p className="mb-3 leading-snug"><NoNumber show={show.id} /></p>}
          <ActionForm action={updateBoothAction.bind(null, reg.id)} className="space-y-4">
            <BoothField labels={boothLabels} defaultValue={reg.booth} key={`b-${reg.booth}`} hint="Empty shows as “TBA”." />
            {tables.length > 0 && casePlaces(user.id, reg.id).length > 0 && <Link href={`/my-shows/${show.slug}/tables`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Which table is what on?</Link>}
            {!none && !bare && <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="partial" value="1" defaultChecked={Boolean(reg.partial)} key={`p-${reg.partial}`} className="size-6 shrink-0 accent-primary" />
              <span className="leading-snug">There is more at my table than this case lists</span>
            </label>}
            {(reg.show_copies === 1 || entries.some((e) => e.quantity > 1)) && (
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" name="show_copies" value="1" defaultChecked={reg.show_copies === 1} key={`c-${reg.show_copies}`} className="size-6 shrink-0 accent-primary" />
                <span className="leading-snug">Show how many copies I have <span className="block text-sm text-muted">Without it, visitors read “More than one”.</span></span>
              </label>
            )}
            <LineField line={reg.blurb} none={none} tick={!there} hint="One or two lines people see next to your name." />
            {phase !== "past" && !bare && <KidsField said={reg.kids ?? ""} hunts={kidsHuntsPast(user.id, reg.id)} />}
            <SubmitButton variant="secondary" pendingLabel="Saving…">Save booth details</SubmitButton>
          </ActionForm>
          {line && !none && !bare && <TableLine {...line} only="switch" />}
          {said && <OrganizerNotes id={reg.id} said={said} />}
        </Panel>
        {!bare && <Panel title="Messages">
          <details>
            <summary className="font-bold">Who can write to me first?</summary>
            <div className="mt-3"><FirstFromForm userId={user.id} /></div>
          </details>
        </Panel>}
        <Panel title="Leave this show">
          <details>
            <summary className="font-bold text-danger-text">I have no table at this show any more</summary>
            <ActionForm action={leaveShowAction.bind(null, show.id)} className="mt-3 space-y-3">
              <p>
                {none ? <>Leaving takes your table off {show.name}.</> : <>Leaving takes down your case for {show.name}{entries.length > 0 ? ` (${plural(entries.length, "card")})` : ""} and drops any holds people have on those cards.</>} Your collection and lists are not touched.{entries.some((e) => e.status === "sold" || e.status === "traded") && " What you marked sold or traded stays so."}
              </p>
              <SubmitButton variant="danger" pendingLabel="Leaving…">Yes, leave the show</SubmitButton>
            </ActionForm>
          </details>
        </Panel>
      </div>
      <p className="mt-6 flex flex-wrap gap-x-6 text-sm">
        {hall && <Link href={hall} className={QUIET}>Somebody bothers you?</Link>}
        <Link href={ROUTES.whoSees} className={QUIET}>Who sees what of you and your table</Link>
      </p>
    </div>
  );
}

export default withWordAlong(MyCasePage);

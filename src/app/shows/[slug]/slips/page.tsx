import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ChipRow } from "@/app/shows/_components/Chips";
import { PAPERS, Rail, sheetCss, signOptions, type Paper } from "@/components/signs/Sign";
import { PrintButton } from "@/components/signs/PrintButton";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_ASKERS, getShowBySlug, hallOf, knockKinds } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { isLocalHost, siteOrigin } from "@/lib/origin";
import { kindCards, knockLine } from "@/lib/tables/words";
import { one } from "../../../_lib/form";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Slips for tables at ${show.name}` : "Show not found" };
}

const PER_SHEET = 6, LINES = 4;

/** Slips for the tables that are not on ShowSwap, to hand out. Which tables those are is for the organizer to see in the hall: no list of them exists. */
export default async function SlipsPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, user = await requireUser(`${base}/slips`);
  const phase = showPhase(show), origin = siteOrigin(await headers());
  if (show.organizer_id !== user.id || phase === "past" || show.called_off) {
    const off = phase !== "past" && show.organizer_id === user.id;
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Slips for tables at {show.name}</h1>
        <EmptyState title={off ? "This show is called off" : phase === "past" ? "This show is over" : "Only the organizer can print these"} action={<Button href={base}>Back to the show</Button>}>{off ? "There is no table to invite. When the show takes place after all, the slips are here again." : phase === "past" ? "The slips are for tables that join while it is on." : "Behind a table yourself? Your own case is under My table."}</EmptyState>
      </div>
    );
  }
  const { paper: of } = signOptions(one((await searchParams).paper), ""), paper = PAPERS[of];
  const kinds = knockKinds(show).slice(0, LINES), hall = hallOf(show), url = `${origin}/my-shows/${show.slug}/quick`;
  const today = kinds.every((k) => k.today) && phase === "live";
  const counted = new Intl.DateTimeFormat("en-US", { timeZone: show.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date());
  const slip = (
    <div className="flex h-full flex-col overflow-hidden">
      <Rail>{show.name}</Rail>
      <div className="flex min-h-0 flex-1 items-center gap-[1.5cqw] px-[2.4cqw]">
        <div className="min-w-0 flex-1">
          {kinds.length ? (
            <>
              <p className="type-title text-[2.4cqw] leading-tight">{today ? "Looked for here today" : phase === "live" ? "Looked for at this show" : "Looked for already"}:</p>
              <ul className="mt-[0.7cqw] space-y-[0.5cqw] text-[1.95cqw] leading-tight">
                {kinds.map((k) => <li key={k.kind} className="min-w-0"><b>{(today && k.today) || k.people} people:</b> {kindCards(k.kind)}</li>)}
              </ul>
              <p className="mt-[0.7cqw] text-[1.65cqw] leading-tight">No table on ShowSwap has what they want.</p>
            </>
          ) : <p className="type-title text-[2.4cqw] leading-tight">{knockLine(null, "live")}</p>}
          <p className="mt-[1cqw] text-[2cqw] leading-tight font-bold">Got some? Put ten cards up in three minutes. No import.</p>
        </div>
        <QrCode value={url} label="QR code" className="w-[15cqw] shrink-0" />
      </div>
      <p className="shrink-0 px-[2cqw] pb-[1cqw] text-center text-[1.15cqw] leading-tight wrap-anywhere">{kinds.length > 0 && `Counted ${counted}. `}{url.replace(/^https?:\/\//, "")}</p>
    </div>
  );
  return (
    <div className="page">
      <p className="no-print mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader className="no-print" title="Slips for tables" subtitle="Hand them to tables that are not on ShowSwap yet. The code opens a short way in: booth number and ten cards." />
      {!origin ? <Notice tone="error">This page can’t tell what address the site is on, so the QR code would not work. Open it from the site’s normal address and try again.</Notice> : (
        <>
          <style>{sheetCss(of)}</style>
          <div className="no-print mb-6 space-y-4">
            {isLocalHost(new URL(url).host) && <Notice>This code points to an address that only works on this computer. Print it from the site’s public address.</Notice>}
            <p>
              {hall.tables > hall.joined ? `${hall.joined ? hall.joined.toLocaleString("en-US") : "None"} of about ${hall.tables.toLocaleString("en-US")} tables ${hall.joined > 1 ? "have" : "has"} cards on ShowSwap. ` : ""}
              {kinds.length ? "Each line is a kind of card that people asked for here in vain, and how many people." : `Once ${MIN_ASKERS} people have asked for a kind of card that no table has, it stands here with the number.`}
            </p>
            {!show.table_count && <p><Link href={`${base}/edit`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Say how many tables the hall has</Link></p>}
            <ChipRow label="Paper" current={of} chips={(Object.keys(PAPERS) as Paper[]).map((p) => ({ key: p, label: PAPERS[p].label, href: p === "letter" ? `${base}/slips` : `${base}/slips?paper=${p}` }))} />
            <PrintButton>Print the slips</PrintButton>
            <p className="text-sm text-muted">{PER_SHEET} to a sheet, to cut along the lines. Keep the scale at 100%.</p>
          </div>
          <div className="sheet mx-auto grid w-full max-w-2xl grid-cols-2 grid-rows-3 overflow-hidden border border-line-strong bg-white text-black shadow-case [container-type:inline-size]" style={{ aspectRatio: `${paper.width} / ${paper.height}` }}>
            {Array.from({ length: PER_SHEET }, (_, i) => <div key={i} aria-hidden={i > 0} className="min-h-0 min-w-0 border-r border-b border-dashed border-[#888]">{slip}</div>)}
          </div>
        </>
      )}
    </div>
  );
}
